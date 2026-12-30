import PDFDocument from 'pdfkit';
import { shapeArabicText } from 'naqqash';
import { form41Service } from './form41.service';
import { WITHHOLDING_RATES } from './tax.utils';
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

const pct = (rate: number) => `${(rate * 100).toFixed(2)}%`;

const STATUS_AR: Record<string, string> = {
  draft: 'مسودة',
  ready_to_file: 'جاهز للتقديم',
  filed: 'تم التقديم',
};

export const form41PdfService = {
  async render(companyId: string, year: number, quarter: string): Promise<Buffer> {
    const company = await AppDataSource.getRepository(Company).findOneOrFail({
      where: { id: companyId },
    });
    const { form41, entries, summary } = await form41Service.getForm(
      companyId,
      year,
      quarter,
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
      doc.text(ar('نموذج 41 - خصم وتحصيل تحت حساب الضريبة'), M, y, {
        width: W,
        align: 'right',
      });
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
        `${ar('الفترة الربع سنوية')}: ${quarter} / ${year}   |   ${ar('الحالة')}: ${ar(STATUS_AR[form41.status] ?? form41.status)}`,
        M,
        y,
        { width: W, align: 'right' },
      );
      y += 24;

      // Summary box
      doc.rect(M, y, W, 24).fill('#DBEAFE');
      doc.font('Cairo-Bold').fontSize(10).fillColor('#1E3A8A');
      doc.text(
        `${ar('إجمالي التعاملات')}: ${fmt(summary.totalGross)} EGP   |   ${ar('إجمالي المخصوم')}: ${fmt(summary.totalWithheld)} EGP   |   ${ar('عدد البنود')}: ${summary.entriesCount}`,
        M + 8,
        y + 6,
        { width: W - 16, align: 'center' },
      );
      y += 34;

      const cols = [
        { key: 'withheld', label: 'المبلغ المخصوم', w: 78, align: 'right' as const },
        { key: 'rate', label: 'النسبة', w: 50, align: 'center' as const },
        { key: 'gross', label: 'المبلغ الإجمالي', w: 78, align: 'right' as const },
        { key: 'type', label: 'نوع الدفعة', w: 98, align: 'center' as const },
        { key: 'pid', label: 'الرقم الضريبي / القومي', w: 86, align: 'center' as const },
        { key: 'payee', label: 'اسم المستفيد', w: W - 416, align: 'right' as const },
        { key: 'idx', label: '#', w: 26, align: 'center' as const },
      ];

      doc.rect(M, y, W, 24).fill('#1E3A8A');
      doc.font('Cairo-Bold').fontSize(8.5).fillColor('#FFFFFF');
      let cx = M;
      for (const c of cols) {
        doc.text(ar(c.label), cx + 3, y + 6, { width: c.w - 6, align: c.align });
        cx += c.w;
      }
      y += 24;

      if (entries.length === 0) {
        doc.rect(M, y, W, 24).strokeColor('#CBD5E1').stroke();
        doc.font('Cairo').fontSize(9).fillColor('#64748B');
        doc.text(ar('لا توجد بنود خصم وتحصيل مسجلة في هذه الفترة'), M, y + 6, {
          width: W,
          align: 'center',
        });
      } else {
        entries.forEach((e, i) => {
          if (y > PAGE_H - 60) {
            doc.addPage();
            y = M;
          }
          const rh = 22;
          doc
            .rect(M, y, W, rh)
            .fillAndStroke(i % 2 === 0 ? '#FFFFFF' : '#F8FAFC', '#CBD5E1');
          const typeLabel = WITHHOLDING_RATES[e.paymentType]?.labelAr ?? e.paymentType;
          const vals: Record<string, string> = {
            idx: String(i + 1),
            payee: ar(e.payeeName || ''),
            pid: e.payeeId ?? '-',
            type: ar(typeLabel),
            gross: fmt(Number(e.grossAmount)),
            rate: pct(Number(e.withholdingRate)),
            withheld: fmt(Number(e.withheldAmount)),
          };
          doc.font('Cairo').fontSize(8.5).fillColor('#0F172A');
          let rx = M;
          for (const c of cols) {
            doc.text(vals[c.key], rx + 3, y + 5, {
              width: c.w - 6,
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
