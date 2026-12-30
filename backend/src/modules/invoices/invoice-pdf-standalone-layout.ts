import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { shapeArabicText } from 'naqqash';
import { Invoice, InvoiceStatus, InvoiceType } from './invoice.entity';
import { Company } from '../companies/company.entity';
import { registerInvoicePdfFonts } from './invoice-pdf-fonts';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 32;
const W = PAGE_W - M * 2;

const C = {
  primary: '#1E3A8A',
  accent: '#2563EB',
  text: '#0F172A',
  muted: '#64748B',
  surface: '#F8FAFC',
  border: '#E2E8F0',
  emerald: '#059669',
  emeraldBg: '#ECFDF5',
  white: '#FFFFFF',
} as const;

const HAS_ARABIC = /[\u0621-\u064A\u0671-\u06D5\u0750-\u077F\u08A0-\u08FF]/;
const AR_DIACRITICS = /[\u064B-\u065F\u0670]/g;

/**
 * Strips Arabic diacritics (which can trigger a fontkit GPOS null-anchor crash
 * in Amiri-Regular.ttf) and shapes Arabic letters into Presentation Forms-B.
 */
const ar = (text: string): string => {
  const clean = text.replace(AR_DIACRITICS, '');
  return HAS_ARABIC.test(clean) ? shapeArabicText(clean) : clean;
};

const fmtNum = (n: number | string): string =>
  (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const STATUS_AR: Record<InvoiceStatus, string> = {
  [InvoiceStatus.DRAFT]: 'مسودة',
  [InvoiceStatus.SUBMITTED]: 'مُرسلة',
  [InvoiceStatus.ACCEPTED]: 'معتمدة',
  [InvoiceStatus.REJECTED]: 'مرفوضة',
  [InvoiceStatus.PAID]: 'مدفوعة',
  [InvoiceStatus.OVERDUE]: 'متأخرة',
  [InvoiceStatus.CANCELLED]: 'ملغاة',
};

const TYPE_AR: Record<InvoiceType, string> = {
  [InvoiceType.INVOICE]: 'فاتورة مبيعات',
  [InvoiceType.CREDIT_NOTE]: 'إشعار دائن',
  [InvoiceType.DEBIT_NOTE]: 'إشعار مدين',
  [InvoiceType.RECEIPT]: 'إيصال استلام',
};

export async function renderStandaloneInvoicePdf(
  invoice: Invoice,
  company: Company,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: M,
    info: {
      Title: `${invoice.invoiceNumber} - ${company.name}`,
      Author: company.name,
      Creator: 'Fawtarak',
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) =>
    doc.on('end', () => resolve(Buffer.concat(chunks))),
  );

  registerInvoicePdfFonts(doc);
  const fonts = { regular: 'Cairo', bold: 'Cairo-Bold' };

  // Top accent bar
  doc.rect(0, 0, PAGE_W, 8).fill(C.primary);

  let y = 28;

  // Header: Right = Document Title & Meta (RTL), Left = Company Info
  doc.font(fonts.bold).fontSize(20).fillColor(C.primary);
  doc.text(ar(TYPE_AR[invoice.type] ?? 'فاتورة مبيعات'), M, y, {
    width: W / 2,
    align: 'right',
  });

  doc.font(fonts.bold).fontSize(14).fillColor(C.text);
  doc.text(ar(company.name), M, y, { width: W / 2, align: 'left' });

  y += 26;

  // Invoice meta (right) & Company details (left)
  doc.font(fonts.regular).fontSize(9.5).fillColor(C.muted);
  const metaRight = [
    `${ar('رقم الفاتورة')}: ${invoice.invoiceNumber}`,
    `${ar('تاريخ الإصدار')}: ${invoice.issueDate}`,
    invoice.dueDate ? `${ar('تاريخ الاستحقاق')}: ${invoice.dueDate}` : null,
    `${ar('الحالة')}: ${ar(STATUS_AR[invoice.status] ?? invoice.status)}`,
  ]
    .filter(Boolean)
    .join('\n');

  doc.text(metaRight, M + W / 2, y, { width: W / 2, align: 'right', lineGap: 3 });

  const companyLines = [
    company.phone ? `${ar('هاتف')}: ${company.phone}` : null,
    company.email ? `${ar('بريد')}: ${company.email}` : null,
    company.address ? ar(company.address) : null,
    company.taxRegistrationNumber
      ? `${ar('سجل / ضريبي')}: ${company.taxRegistrationNumber}`
      : null,
  ]
    .filter(Boolean)
    .join('\n');

  doc.text(companyLines, M, y, { width: W / 2 - 12, align: 'left', lineGap: 3 });

  y += 74;

  // Divider
  doc.moveTo(M, y).lineTo(M + W, y).strokeColor(C.border).lineWidth(1).stroke();
  y += 14;

  // Customer Card + QR Code
  const cardH = 76;
  doc.roundedRect(M, y, W, cardH, 6).fillAndStroke(C.surface, C.border);

  // QR code on left side of card
  const qrPayload = JSON.stringify({
    seller: company.name,
    invoice: invoice.invoiceNumber,
    date: invoice.issueDate,
    total: Number(invoice.total),
    currency: invoice.currency || 'EGP',
  });
  try {
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 64,
      color: { dark: '#1E3A8A', light: '#F8FAFC' },
    });
    doc.image(qrDataUrl, M + 10, y + 6, { width: 64, height: 64 });
  } catch {
    // ignore QR failure
  }

  // Bill To on right side of card
  doc.font(fonts.bold).fontSize(10).fillColor(C.primary);
  doc.text(ar('بيانات العميل'), M + 84, y + 10, { width: W - 96, align: 'right' });

  doc.font(fonts.bold).fontSize(11).fillColor(C.text);
  doc.text(ar(invoice.customer?.name ?? 'عميل نقدي'), M + 84, y + 26, {
    width: W - 96,
    align: 'right',
  });

  doc.font(fonts.regular).fontSize(9).fillColor(C.muted);
  const custMeta = [
    invoice.customer?.phone,
    invoice.customer?.email,
    invoice.customer?.address ? ar(invoice.customer.address) : null,
  ]
    .filter(Boolean)
    .join('  |  ');
  if (custMeta) {
    doc.text(custMeta, M + 84, y + 44, { width: W - 96, align: 'right' });
  }

  y += cardH + 18;

  // Items Table (RTL columns: total | tax | discount | unitPrice | qty | description | #)
  const cols = [
    { key: 'total', label: 'الإجمالي', w: 78, align: 'right' as const },
    { key: 'tax', label: 'الضريبة', w: 68, align: 'right' as const },
    { key: 'disc', label: 'الخصم', w: 56, align: 'right' as const },
    { key: 'price', label: 'السعر', w: 70, align: 'right' as const },
    { key: 'qty', label: 'الكمية', w: 48, align: 'center' as const },
    { key: 'desc', label: 'الصنف / الخدمة', w: W - 348, align: 'right' as const },
    { key: 'idx', label: '#', w: 28, align: 'center' as const },
  ];

  // Table header
  const headerH = 26;
  doc.rect(M, y, W, headerH).fill(C.primary);
  doc.font(fonts.bold).fontSize(9.5).fillColor(C.white);
  let cx = M;
  for (const col of cols) {
    doc.text(ar(col.label), cx + 4, y + 7, {
      width: col.w - 8,
      align: col.align,
    });
    cx += col.w;
  }
  y += headerH;

  // Table rows
  const items = invoice.items ?? [];
  let totalWithholding = 0;

  items.forEach((item, idx) => {
    const rowH = 26;
    if (y + rowH > PAGE_H - 160) {
      doc.addPage();
      y = M;
    }

    if (idx % 2 === 1) {
      doc.rect(M, y, W, rowH).fill(C.surface);
    }
    doc
      .rect(M, y, W, rowH)
      .strokeColor(C.border)
      .lineWidth(0.5)
      .stroke();

    totalWithholding += Number(item.withholdingAmount ?? 0);

    const vals: Record<string, string> = {
      idx: String(idx + 1),
      desc: ar(item.description || ''),
      qty: String(Number(item.quantity)),
      price: fmtNum(item.unitPrice),
      disc: fmtNum(item.discount ?? 0),
      tax: `${fmtNum(item.taxAmount ?? 0)}`,
      total: fmtNum(item.lineTotal ?? 0),
    };

    doc.font(fonts.regular).fontSize(9).fillColor(C.text);
    let rx = M;
    for (const col of cols) {
      doc.text(vals[col.key], rx + 4, y + 7, {
        width: col.w - 8,
        align: col.align,
        ellipsis: true,
        lineBreak: false,
      });
      rx += col.w;
    }
    y += rowH;
  });

  y += 18;

  // Totals Summary Box (left-aligned for clean RTL balance)
  const boxW = 240;
  const currency = invoice.currency || 'EGP';
  const summaryRows: Array<{ label: string; value: string; bold?: boolean; highlight?: boolean }> = [
    { label: 'المجموع الفرعي', value: `${fmtNum(invoice.subtotal)} ${currency}` },
  ];
  if (Number(invoice.totalDiscount) > 0) {
    summaryRows.push({
      label: 'خصم الأصناف',
      value: `-${fmtNum(invoice.totalDiscount)} ${currency}`,
    });
  }
  summaryRows.push({
    label: 'الضريبة',
    value: `${fmtNum(invoice.totalTax)} ${currency}`,
  });
  if (totalWithholding > 0) {
    summaryRows.push({
      label: 'خصم من المنبع (T4)',
      value: `-${fmtNum(totalWithholding)} ${currency}`,
    });
  }
  if (Number(invoice.extraDiscount ?? 0) > 0) {
    summaryRows.push({
      label: 'الخصم الإجمالي',
      value: `-${fmtNum(invoice.extraDiscount)} ${currency}`,
    });
  }
  summaryRows.push({
    label: 'الإجمالي المستحق',
    value: `${fmtNum(invoice.total)} ${currency}`,
    bold: true,
    highlight: true,
  });

  summaryRows.forEach((r) => {
    const rh = r.highlight ? 28 : 22;
    if (r.highlight) {
      doc.rect(M, y, boxW, rh).fill(C.primary);
      doc.font(fonts.bold).fontSize(10.5).fillColor(C.white);
    } else {
      doc.rect(M, y, boxW, rh).fillAndStroke(C.white, C.border);
      doc.font(fonts.regular).fontSize(9.5).fillColor(C.text);
    }
    doc.text(ar(r.label), M + 120, y + (r.highlight ? 7 : 5), {
      width: 112,
      align: 'right',
    });
    doc.text(r.value, M + 8, y + (r.highlight ? 7 : 5), {
      width: 110,
      align: 'left',
    });
    y += rh;
  });

  // Notes (if any)
  if (invoice.notes) {
    y += 16;
    doc.font(fonts.bold).fontSize(9.5).fillColor(C.primary);
    doc.text(ar('ملاحظات:'), M, y, { width: W, align: 'right' });
    y += 14;
    doc.font(fonts.regular).fontSize(9).fillColor(C.muted);
    doc.text(ar(invoice.notes), M, y, { width: W, align: 'right' });
  }

  // Clean Commercial Footer (stay above bottom margin M=32 so no blank page 2)
  doc.font(fonts.regular).fontSize(8.5).fillColor(C.muted);
  doc.text(
    ar('شكرا لتعاملكم معنا - تم إصدار هذه الفاتورة عبر منصة فوترك (Fawtarak)'),
    M,
    PAGE_H - 48,
    { width: W, align: 'center', lineBreak: false },
  );

  doc.end();
  return done;
}
