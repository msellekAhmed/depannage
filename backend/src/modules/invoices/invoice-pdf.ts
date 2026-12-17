import PDFDocument from 'pdfkit';

export interface InvoicePdfData {
  title: string;
  number: string;
  issuedAt: Date;
  issuer: { name: string; siret?: string | null; vat?: string | null; address?: string | null };
  recipient: { name: string; address?: string | null };
  reference: string;
  mention?: string;
  lines: Array<{ label: string; quantity: number; unitHtCents: number; vatRateBps: number; totalHtCents: number }>;
  totalHtCents: number;
  vatCents: number;
  totalTtcCents: number;
  paidAt?: Date | null;
}

const eur = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} €`;

export function renderInvoicePdf(d: InvoicePdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${d.title} ${d.number}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).text(d.title, { align: 'right' });
    doc.fontSize(10).text(`N° ${d.number}`, { align: 'right' }).text(`Date : ${d.issuedAt.toLocaleDateString('fr-FR')}`, { align: 'right' }).text(`Intervention : ${d.reference}`, { align: 'right' });
    doc.moveDown();
    doc.fontSize(11).text('Émetteur', { underline: true }).fontSize(10).text(d.issuer.name);
    if (d.issuer.address) doc.text(d.issuer.address);
    if (d.issuer.siret) doc.text(`SIRET : ${d.issuer.siret}`);
    if (d.issuer.vat) doc.text(`TVA intracom. : ${d.issuer.vat}`);
    doc.moveDown().fontSize(11).text('Destinataire', { underline: true }).fontSize(10).text(d.recipient.name);
    if (d.recipient.address) doc.text(d.recipient.address);
    doc.moveDown();

    const top = doc.y + 10;
    const cols = [50, 280, 330, 400, 460];
    doc.font('Helvetica-Bold').text('Désignation', cols[0], top).text('Qté', cols[1], top).text('PU HT', cols[2], top).text('TVA', cols[3], top).text('Total HT', cols[4], top);
    doc.font('Helvetica');
    let y = top + 18;
    for (const l of d.lines) {
      doc.text(l.label, cols[0], y, { width: 220 }).text(String(l.quantity), cols[1], y).text(eur(l.unitHtCents), cols[2], y).text(`${l.vatRateBps / 100} %`, cols[3], y).text(eur(l.totalHtCents), cols[4], y);
      y = Math.max(doc.y, y + 16) + 4;
    }
    doc.moveTo(50, y).lineTo(545, y).stroke();
    y += 10;
    doc.text(`Total HT : ${eur(d.totalHtCents)}`, 350, y, { align: 'right' }).text(`TVA : ${eur(d.vatCents)}`, { align: 'right' }).font('Helvetica-Bold').text(`Total TTC : ${eur(d.totalTtcCents)}`, { align: 'right' }).font('Helvetica');
    doc.moveDown(2);
    if (d.paidAt) doc.text(`Acquittée le ${d.paidAt.toLocaleDateString('fr-FR')} par paiement en ligne.`, 50);
    if (d.mention) doc.moveDown().fontSize(8).text(d.mention, 50);
    doc.fontSize(8).moveDown().text('Pas d’escompte pour paiement anticipé. En cas de retard de paiement (professionnels) : pénalités au taux légal et indemnité forfaitaire de 40 € (art. L441-10 C. com.).', 50);
    doc.end();
  });
}
