-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "destinationAccount" TEXT,
ADD COLUMN     "settlementSnapshot" JSONB;
