import { Injectable, Logger } from '@nestjs/common';
import { InvoiceKind, Prisma } from '@prisma/client';
import { AppConfig } from '../../config/app-config';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { FilesService } from '../../common/files/files.service';
import { Errors } from '../../common/http/errors';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { vatOf } from '../../common/money';
import { renderInvoicePdf } from './invoice-pdf';

type Line = { label: string; quantity: number; unitHtCents: number; vatRateBps: number; totalHtCents: number };

/**
 * Facturation (CLI-009, §25) — numérotation chronologique continue sans trou par série annuelle.
 *  - Facture de prestation : émise par la plateforme au nom et pour le compte du professionnel (mandat de facturation).
 *  - Facture des frais de service : émise par la plateforme au client.
 *  - Facture de commission : émise par la plateforme au professionnel.
 *  - Avoir en cas de remboursement.
 * Modèle à faire valider par l'expert-comptable (franchise en base de TVA des micro-entrepreneurs notamment).
 */
@Injectable()
export class InvoicesService {
  private readonly logger = new Logger('Invoices');
  constructor(private prisma: PrismaService, private files: FilesService, private cfg: AppConfig) {}

  private async nextNumber(tx: Tx, prefix: string): Promise<string> {
    const year = new Date().getFullYear();
    const key = `${prefix}-${year}`;
    const rows = await tx.$queryRaw<Array<{ lastNumber: number }>>`
      INSERT INTO invoice_sequences (key, "lastNumber") VALUES (${key}, 1)
      ON CONFLICT (key) DO UPDATE SET "lastNumber" = invoice_sequences."lastNumber" + 1
      RETURNING "lastNumber"`;
    return `${key}-${String(rows[0].lastNumber).padStart(6, '0')}`;
  }

  private totals(lines: Line[]) {
    const ht = lines.reduce((s, l) => s + l.totalHtCents, 0);
    const vat = lines.reduce((s, l) => s + vatOf(l.totalHtCents, l.vatRateBps), 0);
    return { ht, vat, ttc: ht + vat };
  }

  async generateForPayment(paymentId: string) {
    const p = await this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { quote: { include: { items: true } }, request: { include: { customer: true, service: true } }, commission: true },
    });
    if (await this.prisma.invoice.findFirst({ where: { requestId: p.requestId, kind: 'CUSTOMER_SERVICE', lines: { path: ['paymentId'], equals: paymentId } } })) return;
    const provider = p.request.assignedProviderId
      ? await this.prisma.providerProfile.findUnique({ where: { id: p.request.assignedProviderId }, include: { user: true, company: true } })
      : null;
    const proName = provider?.company?.legalName ?? (provider ? `${provider.user.firstName} ${provider.user.lastName}` : this.cfg.platform.legalName);
    const proSiret = provider?.company?.siret ?? provider?.siret ?? null;
    const proAddress = provider?.company?.headOfficeAddress ?? provider?.address ?? null;
    const customerName = `${p.request.customer.firstName} ${p.request.customer.lastName}`.trim();
    const docs: Array<{ kind: InvoiceKind; prefix: string; title: string; issuer: { name: string; siret: string | null; vat?: string | null; address: string | null }; recipient: string; recipientAddress?: string | null; lines: Line[]; mention?: string }> = [];

    const items = p.quote?.items ?? [];
    const proLines: Line[] = items.filter((i) => !i.platformFee).map((i) => ({ label: i.label, quantity: i.quantity, unitHtCents: i.unitPriceCents, vatRateBps: i.vatRateBps, totalHtCents: i.totalHtCents }));
    const feeLines: Line[] = items.filter((i) => i.platformFee).map((i) => ({ label: i.label, quantity: i.quantity, unitHtCents: i.unitPriceCents, vatRateBps: i.vatRateBps, totalHtCents: i.totalHtCents }));
    if (!p.quote) {
      // Frais d'annulation
      const ht = Math.round((p.amountCents * 10_000) / 12_000);
      proLines.push({ label: 'Frais d’annulation', quantity: 1, unitHtCents: ht, vatRateBps: 2000, totalHtCents: ht });
    }
    if (proLines.length) {
      docs.push({
        kind: 'CUSTOMER_SERVICE', prefix: 'F', title: 'Facture', issuer: { name: proName, siret: proSiret, address: proAddress }, recipient: customerName, lines: proLines,
        mention: `Facture émise par ${this.cfg.platform.legalName} au nom et pour le compte de ${proName}, en vertu d’un mandat de facturation.`,
      });
    }
    if (feeLines.length) {
      docs.push({ kind: 'CUSTOMER_SERVICE', prefix: 'F', title: 'Facture — frais de service', issuer: { name: this.cfg.platform.legalName, siret: this.cfg.platform.siret, vat: this.cfg.platform.vatNumber, address: this.cfg.platform.address }, recipient: customerName, lines: feeLines });
    }
    if (p.commission && p.commission.amountCents > 0) {
      docs.push({
        kind: 'COMMISSION', prefix: 'C', title: 'Facture de commission', issuer: { name: this.cfg.platform.legalName, siret: this.cfg.platform.siret, vat: this.cfg.platform.vatNumber, address: this.cfg.platform.address },
        recipient: proName, recipientAddress: proAddress,
        lines: [{ label: `Commission plateforme ${p.commission.rateBps / 100} % — intervention ${p.request.reference}`, quantity: 1, unitHtCents: p.commission.amountCents, vatRateBps: 2000, totalHtCents: p.commission.amountCents }],
      });
    }
    for (const d of docs) {
      const t = this.totals(d.lines);
      const inv = await this.prisma.$transaction(async (tx) =>
        tx.invoice.create({
          data: {
            number: await this.nextNumber(tx, d.prefix), kind: d.kind, requestId: p.requestId, issuerName: d.issuer.name, issuerSiret: d.issuer.siret, recipientName: d.recipient,
            totalHtCents: t.ht, vatCents: t.vat, totalTtcCents: t.ttc, lines: { paymentId, items: d.lines } as unknown as Prisma.InputJsonValue,
          },
        }),
      );
      const pdf = await renderInvoicePdf({
        title: d.title, number: inv.number, issuedAt: inv.issuedAt, issuer: d.issuer, recipient: { name: d.recipient, address: d.recipientAddress }, reference: p.request.reference,
        mention: d.mention, lines: d.lines, totalHtCents: t.ht, vatCents: t.vat, totalTtcCents: t.ttc, paidAt: p.paidAt,
      });
      const key = `invoices/${inv.issuedAt.getFullYear()}/${inv.number}.pdf`;
      await this.files.writeRaw(key, pdf);
      await this.prisma.invoice.update({ where: { id: inv.id }, data: { storageKey: key } });
    }
  }

  async creditNote(paymentId: string, amountCents: number, reason: string) {
    const p = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { request: { include: { customer: true } } } });
    const ht = Math.round((amountCents * 10_000) / 12_000);
    const lines: Line[] = [{ label: `Remboursement — ${reason}`, quantity: 1, unitHtCents: -ht, vatRateBps: 2000, totalHtCents: -ht }];
    const vat = amountCents - ht;
    const inv = await this.prisma.$transaction(async (tx) =>
      tx.invoice.create({
        data: {
          number: await this.nextNumber(tx, 'AV'), kind: 'CREDIT_NOTE', requestId: p.requestId, issuerName: this.cfg.platform.legalName, issuerSiret: this.cfg.platform.siret,
          recipientName: `${p.request.customer.firstName} ${p.request.customer.lastName}`, totalHtCents: -ht, vatCents: -vat, totalTtcCents: -amountCents,
          lines: { paymentId, items: lines } as unknown as Prisma.InputJsonValue,
        },
      }),
    );
    const pdf = await renderInvoicePdf({
      title: 'Avoir', number: inv.number, issuedAt: inv.issuedAt, issuer: { name: this.cfg.platform.legalName, siret: this.cfg.platform.siret, vat: this.cfg.platform.vatNumber, address: this.cfg.platform.address },
      recipient: { name: inv.recipientName }, reference: p.request.reference, lines, totalHtCents: -ht, vatCents: -vat, totalTtcCents: -amountCents,
    });
    const key = `invoices/${inv.issuedAt.getFullYear()}/${inv.number}.pdf`;
    await this.files.writeRaw(key, pdf);
    await this.prisma.invoice.update({ where: { id: inv.id }, data: { storageKey: key } });
  }

  async list(u: AuthUser, requestId?: string) {
    const where: Prisma.InvoiceWhereInput = isStaff(u)
      ? requestId ? { requestId } : {}
      : {
          ...(requestId ? { requestId } : {}),
          OR: [
            { request: { customerId: u.id }, kind: { in: ['CUSTOMER_SERVICE', 'CREDIT_NOTE'] } },
            ...(u.providerId ? [{ request: { assignedProviderId: u.providerId } }] : []),
            ...(u.companyId && u.companyRole !== 'TECHNICIAN' ? [{ request: { intervention: { companyId: u.companyId } } }] : []),
          ],
        };
    return this.prisma.invoice.findMany({ where, orderBy: { issuedAt: 'desc' }, take: 200, select: { id: true, number: true, kind: true, requestId: true, issuerName: true, recipientName: true, totalHtCents: true, vatCents: true, totalTtcCents: true, issuedAt: true } });
  }

  async pdf(u: AuthUser, id: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { request: { include: { intervention: true } } } });
    if (!inv?.storageKey) throw Errors.notFound('Facture');
    const isCustomer = inv.request.customerId === u.id && inv.kind !== 'COMMISSION';
    const isPro = !!u.providerId && inv.request.assignedProviderId === u.providerId;
    const isCompany = !!u.companyId && inv.request.intervention?.companyId === u.companyId && u.companyRole !== 'TECHNICIAN';
    if (!isCustomer && !isPro && !isCompany && !isStaff(u)) throw Errors.notFound('Facture');
    return { name: `${inv.number}.pdf`, data: await this.files.read(inv.storageKey) };
  }
}
