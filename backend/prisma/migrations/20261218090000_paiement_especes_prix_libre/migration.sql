-- Passage au règlement en espèces sur place, sans frais de plateforme ni commission.
-- Reprise des données existantes avant la modification des types énumérés.
UPDATE "service_requests" SET "status" = 'COMPLETED' WHERE "status" IN ('PAYMENT_PENDING', 'PAID');
UPDATE "intervention_events" SET "fromStatus" = 'COMPLETED' WHERE "fromStatus" IN ('PAYMENT_PENDING', 'PAID');
UPDATE "intervention_events" SET "toStatus" = 'COMPLETED' WHERE "toStatus" IN ('PAYMENT_PENDING', 'PAID');
DELETE FROM "quote_items" WHERE "kind" = 'SERVICE_FEE';
DELETE FROM "files" WHERE "purpose" = 'INVOICE';

-- AlterEnum
BEGIN;
CREATE TYPE "FilePurpose_new" AS ENUM ('REQUEST_PHOTO', 'PROVIDER_DOCUMENT', 'AVATAR', 'TICKET_ATTACHMENT', 'DELIVERY_PROOF');
ALTER TABLE "files" ALTER COLUMN "purpose" TYPE "FilePurpose_new" USING ("purpose"::text::"FilePurpose_new");
ALTER TYPE "FilePurpose" RENAME TO "FilePurpose_old";
ALTER TYPE "FilePurpose_new" RENAME TO "FilePurpose";
DROP TYPE "FilePurpose_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "QuoteItemKind_new" AS ENUM ('TRAVEL', 'SERVICE', 'DISTANCE', 'NIGHT_SURCHARGE', 'WEEKEND_SURCHARGE', 'EXTRA', 'PARTS');
ALTER TABLE "quote_items" ALTER COLUMN "kind" TYPE "QuoteItemKind_new" USING ("kind"::text::"QuoteItemKind_new");
ALTER TYPE "QuoteItemKind" RENAME TO "QuoteItemKind_old";
ALTER TYPE "QuoteItemKind_new" RENAME TO "QuoteItemKind";
DROP TYPE "QuoteItemKind_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "RequestStatus_new" AS ENUM ('DRAFT', 'PENDING', 'SEARCHING', 'OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED', 'DISPUTED');
ALTER TABLE "service_requests" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "service_requests" ALTER COLUMN "status" TYPE "RequestStatus_new" USING ("status"::text::"RequestStatus_new");
ALTER TABLE "intervention_events" ALTER COLUMN "fromStatus" TYPE "RequestStatus_new" USING ("fromStatus"::text::"RequestStatus_new");
ALTER TABLE "intervention_events" ALTER COLUMN "toStatus" TYPE "RequestStatus_new" USING ("toStatus"::text::"RequestStatus_new");
ALTER TYPE "RequestStatus" RENAME TO "RequestStatus_old";
ALTER TYPE "RequestStatus_new" RENAME TO "RequestStatus";
DROP TYPE "RequestStatus_old";
ALTER TABLE "service_requests" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;

-- DropForeignKey
ALTER TABLE "commission_rules" DROP CONSTRAINT "commission_rules_companyId_fkey";

-- DropForeignKey
ALTER TABLE "commission_rules" DROP CONSTRAINT "commission_rules_providerId_fkey";

-- DropForeignKey
ALTER TABLE "commission_rules" DROP CONSTRAINT "commission_rules_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_paymentId_fkey";

-- DropForeignKey
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_providerId_fkey";

-- DropForeignKey
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_requestId_fkey";

-- DropForeignKey
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_requestId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_quoteId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_requestId_fkey";

-- DropForeignKey
ALTER TABLE "payouts" DROP CONSTRAINT "payouts_companyId_fkey";

-- DropForeignKey
ALTER TABLE "payouts" DROP CONSTRAINT "payouts_paymentId_fkey";

-- DropForeignKey
ALTER TABLE "payouts" DROP CONSTRAINT "payouts_providerId_fkey";

-- DropForeignKey
ALTER TABLE "provider_tariffs" DROP CONSTRAINT "provider_tariffs_companyId_fkey";

-- DropForeignKey
ALTER TABLE "provider_tariffs" DROP CONSTRAINT "provider_tariffs_providerId_fkey";

-- DropForeignKey
ALTER TABLE "provider_tariffs" DROP CONSTRAINT "provider_tariffs_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "refunds" DROP CONSTRAINT "refunds_paymentId_fkey";

-- DropIndex
DROP INDEX "companies_stripeAccountId_key";

-- DropIndex
DROP INDEX "provider_profiles_stripeAccountId_key";

-- AlterTable
ALTER TABLE "companies" DROP COLUMN "ibanEncrypted",
DROP COLUMN "ibanLast4",
DROP COLUMN "stripeAccountId";

-- AlterTable
ALTER TABLE "interventions" ADD COLUMN     "finalPriceCents" INTEGER;

-- Montant final des interventions déjà réglées (historique conservé sur l'intervention)
UPDATE "interventions" i SET "finalPriceCents" = p."amountCents" - p."refundedCents"
FROM "payments" p WHERE p."requestId" = i."requestId" AND p."status" IN ('SUCCEEDED', 'PARTIALLY_REFUNDED');

-- AlterTable
ALTER TABLE "mission_offers" DROP COLUMN "estimatedPayoutCents",
DROP COLUMN "estimatedTotalCents",
ADD COLUMN     "recommendedPriceCents" INTEGER;

-- AlterTable
ALTER TABLE "pricing_rules" DROP COLUMN "serviceFeeCents";

-- AlterTable
ALTER TABLE "provider_profiles" DROP COLUMN "ibanEncrypted",
DROP COLUMN "ibanLast4",
DROP COLUMN "stripeAccountId";

-- AlterTable
ALTER TABLE "quote_items" DROP COLUMN "platformFee";

-- AlterTable
ALTER TABLE "service_requests" DROP COLUMN "cancellationFeeCents",
ADD COLUMN     "estimateMaxCents" INTEGER,
ADD COLUMN     "estimateMinCents" INTEGER,
ADD COLUMN     "recommendedPriceCents" INTEGER;

-- DropTable
DROP TABLE "commission_rules";

-- DropTable
DROP TABLE "commissions";

-- DropTable
DROP TABLE "invoice_sequences";

-- DropTable
DROP TABLE "invoices";

-- DropTable
DROP TABLE "payment_webhook_events";

-- DropTable
DROP TABLE "payments";

-- DropTable
DROP TABLE "payouts";

-- DropTable
DROP TABLE "provider_tariffs";

-- DropTable
DROP TABLE "refunds";

-- DropEnum
DROP TYPE "CommissionScope";

-- DropEnum
DROP TYPE "CommissionStatus";

-- DropEnum
DROP TYPE "InvoiceKind";

-- DropEnum
DROP TYPE "PaymentStatus";

-- DropEnum
DROP TYPE "PayoutStatus";

-- DropEnum
DROP TYPE "RefundStatus";

