import PDFDocument from 'pdfkit';
import { shapeArabicText } from 'naqqash';
import { vatService } from './vat.service';
import { AppDataSource } from '../../database/data-source';
import { Company } from '../companies/company.entity';
import { registerInvoicePdfFonts } from '../invoices/invoice-pdf-fonts';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 32;
const W = PAGE_W - M * 2;

const HAS_AR = /[\u0621-\u064A\u0671-\u06D5\u0750-\u077F\u08A0-\u08FF]/;
const AR_DIACRITICS = /[\u064B-\u065F\u0670]/g;
const ar = (text: string): string => {
  const clean = text.replace(AR_DIACRITICS, '');
  return HAS_AR.test(clean) ? shapeArabicText(clean) : clean;
};

const fmt = (n: number) =>
  (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const STATUS_AR: Record<string, string> = {
  draft: 'مسودة',
  ready_to_file: 'جاهز للتقديم',
  filed: 'تم التقديم',
};

export const vatPdfService = {
  async render(companyId: string, year: number, month: number): Promise<Buffer> {
    const company = await AppDataSource.getRepository(Company).findOneOrFail({
      where: { id: companyId },
    });
    const { return: vatReturn, purchases, summary } = await vatService.getReturn(
      companyId,
      year,
      month,
    );

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: M });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      registerInvoicePdfFonts(doc);

      doc.rect(0, 0, PAGE_W, 8).fill('#1E3A8A');

      let y = 26;
      doc.font('Cairo-Bold').fontSize(17).fillColor('#1E3A8A');
      doc.text(ar('إقرار ضريبة القيمة المضافة'), M, y, { width: W, align: 'right' });
      y += 26;

      doc.font('Cairo').fontSize(10).fillColor('#334155');
      doc.text(
        `${ar('الشركة')}: ${ar(company.name)}   |   ${ar('الرقم الضريبي')}: ${company.taxRegistrationNumber ?? '-'}`,
        M,
        y,
        { width: W, align: 'right' },
      );
      y += 18;
      doc.text(
        `${ar('الفترة الضريبية')}: ${String(month).padStart(2, '0')}/${year}   |   ${ar('الحالة')}: ${ar(STATUS_AR[vatReturn.status] ?? vatReturn.status)}`,
        M,
        y,
        { width: W, align: 'right' },
      );
      y += 24;

      // Summary table
      doc.rect(M, y, W, 24).fill('#1E3A8A');
      doc.font('Cairo-Bold').fontSize(10).fillColor('#FFFFFF');
      doc.text(ar('ملخص الإقرار الضريبي'), M + 8, y + 6, { width: W - 16, align: 'right' });
      y += 24;

      const summaryRows: Array<[string, number, boolean]> = [
        ['إجمالي المبيعات الخاضعة والمعفاة (ج.م)', summary.salesTotal, false],
        ['ضريبة القيمة المضافة على المبيعات - مخرجات (ج.م)', summary.outputVat, false],
        ['ضريبة القيمة المضافة على المشتريات - مدخلات (ج.م)', summary.inputVat, false],
        ['رصيد دائن مرحل من الشهر السابق (ج.م)', summary.carriedForwardCredit ?? 0, false],
        ['صافي الضريبة المستحقة للسداد (ج.م)', summary.netVat, true],
        ['رصيد دائن مرحل للشهر التالي (ج.م)', summary.creditBalance ?? 0, false],
      ];

      summaryRows.forEach(([label, val, highlight], idx) => {
        const rh = 22;
        doc
          .rect(M, y, W, rh)
          .fillAndStroke(highlight ? '#DBEAFE' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC', '#CBD5E1');
        doc.font(highlight ? 'Cairo-Bold' : 'Cairo').fontSize(9.5).fillColor('#0F172A');
        doc.text(ar(label), M + 150, y + 5, { width: W - 158, align: 'right' });
        doc.text(fmt(val), M + 10, y + 5, { width: 130, align: 'left' });
        y += rh;
      });

      y += 20;

      // Purchases table
      doc.font('Cairo-Bold').fontSize(11).fillColor('#1E3A8A');
      doc.text(ar('سجل فواتير المشتريات اليدوية'), M, y, { width: W, align: 'right' });
      y += 18;

      const cols = [
        { key: 'status', label: 'الحالة', w: 62, align: 'center' as const },
        { key: 'vat', label: 'ض.ق.م', w: 72, align: 'right' as const },
        { key: 'net', label: 'الصافي', w: 76, align: 'right' as const },
        { key: 'date', label: 'التاريخ', w: 72, align: 'center' as const },
        { key: 'inv', label: 'رقم الفاتورة', w: 80, align: 'center' as const },
        { key: 'sup', label: 'المورد', w: W - 362, align: 'right' as const },
      ];

      doc.rect(M, y, W, 24).fill('#1E3A8A');
      doc.font('Cairo-Bold').fontSize(9).fillColor('#FFFFFF');
      let cx = M;
      for (const c of cols) {
        doc.text(ar(c.label), cx + 4, y + 6, { width: c.w - 8, align: c.align });
        cx += c.w;
      }
      y += 24;

      if (purchases.length === 0) {
        doc.rect(M, y, W, 24).strokeColor('#CBD5E1').stroke();
        doc.font('Cairo').fontSize(9).fillColor('#64748B');
        doc.text(ar('لا توجد مشتريات يدوية مسجلة في هذه الفترة'), M, y + 6, {
          width: W,
          align: 'center',
        });
      } else {
        purchases.slice(0, 40).forEach((p, idx) => {
          if (y > PAGE_H - 60) {
            doc.addPage();
            y = M;
          }
          const rh = 22;
          doc
            .rect(M, y, W, rh)
            .fillAndStroke(
              p.excludedFromVat ? '#FEE2E2' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
              '#CBD5E1',
            );
          const vals: Record<string, string> = {
            sup: ar(p.supplierName || ''),
            inv: p.invoiceNumber ?? '-',
            date: p.invoiceDate ?? '-',
            net: fmt(Number(p.netAmount)),
            vat: fmt(Number(p.vatAmount)),
            status: ar(p.excludedFromVat ? 'مستبعدة' : 'مدرجة'),
          };
          doc.font('Cairo').fontSize(8.5).fillColor('#0F172A');
          let rx = M;
          for (const c of cols) {
            doc.text(vals[c.key], rx + 4, y + 5, {
              width: c.w - 8,
              align: c.align,
              ellipsis: true,
              lineBreak: false,
            });
            rx += c.w;
          }
          y += rh;
        });
      }

      doc.end();
    });
  },
};
