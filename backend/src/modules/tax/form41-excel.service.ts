import ExcelJS from 'exceljs';
import { form41Service } from './form41.service';
import { WITHHOLDING_RATES } from './tax.utils';

const CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};

function styleHeader(row: ExcelJS.Row) {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = CELL_BORDER;
  });
}

function autoFit(sheet: ExcelJS.Worksheet, maxWidth = 42) {
  sheet.columns.forEach((col) => {
    let best = typeof col.header === 'string' ? col.header.length + 6 : 14;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const val = cell.value;
      const text =
        val && typeof val === 'object' && 'formula' in val
          ? '999,999.00'
          : String(val ?? '');
      best = Math.max(best, text.length + 4);
    });
    col.width = Math.min(Math.max(best, 13), maxWidth);
  });
}

export const form41ExcelService = {
  async exportForm(companyId: string, year: number, quarter: string): Promise<Buffer> {
    const { form41, entries, summary } = await form41Service.getForm(companyId, year, quarter);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Fawtarak';
    wb.created = new Date();

    const sheet = wb.addWorksheet('نموذج 41', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'اسم المستفيد', key: 'payeeName', width: 30 },
      { header: 'الرقم القومي / الضريبي', key: 'payeeId', width: 22 },
      { header: 'نوع الدفعة', key: 'paymentType', width: 26 },
      { header: 'تاريخ الدفع', key: 'paymentDate', width: 16 },
      { header: 'المبلغ الإجمالي', key: 'grossAmount', width: 18, style: { numFmt: '#,##0.00' } },
      { header: 'نسبة الخصم', key: 'withholdingRate', width: 14, style: { numFmt: '0.00%' } },
      { header: 'المبلغ المخصوم', key: 'withheldAmount', width: 18, style: { numFmt: '#,##0.00' } },
    ];
    styleHeader(sheet.getRow(1));
    sheet.autoFilter = 'A1:G1';

    entries.forEach((e, idx) => {
      const row = sheet.addRow({
        payeeName: e.payeeName,
        payeeId: e.payeeId ?? '',
        paymentType: WITHHOLDING_RATES[e.paymentType]?.labelAr ?? e.paymentType,
        paymentDate: e.paymentDate ?? '',
        grossAmount: Number(e.grossAmount),
        withholdingRate: Number(e.withholdingRate),
        withheldAmount: Number(e.withheldAmount),
      });
      const fill: ExcelJS.Fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
      };
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { name: 'Arial', size: 10 };
        cell.fill = fill;
        cell.border = CELL_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber >= 5 ? 'right' : 'center',
          wrapText: colNumber === 1,
        };
      });
    });

    const lastRow = sheet.rowCount + 1;
    const totalRow = sheet.getRow(lastRow);
    totalRow.height = 24;
    sheet.getCell(`D${lastRow}`).value = 'الإجمالي';
    ['E', 'G'].forEach((col) => {
      sheet.getCell(`${col}${lastRow}`).value = {
        formula: `SUM(${col}2:${col}${lastRow - 1})`,
      } as ExcelJS.CellFormulaValue;
      sheet.getCell(`${col}${lastRow}`).numFmt = '#,##0.00';
    });
    totalRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF1E3A8A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF1E3A8A' } },
        bottom: { style: 'double', color: { argb: 'FF1E3A8A' } },
        left: { style: 'thin', color: { argb: 'FF93C5FD' } },
        right: { style: 'thin', color: { argb: 'FF93C5FD' } },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber >= 5 ? 'right' : 'center',
      };
    });
    autoFit(sheet, 40);

    const summarySheet = wb.addWorksheet('ملخص', {
      views: [{ rightToLeft: true }],
    });
    summarySheet.columns = [
      { header: 'البيان', key: 'label', width: 28 },
      { header: 'القيمة', key: 'value', width: 22 },
    ];
    styleHeader(summarySheet.getRow(1));

    const summaryRows: Array<[string, string | number, boolean]> = [
      ['الفترة الربع سنوية', `${quarter} / ${year}`, false],
      ['إجمالي التعاملات', summary.totalGross, true],
      ['إجمالي المبلغ المخصوم (تحت حساب الضريبة)', summary.totalWithheld, true],
      ['عدد البنود', summary.entriesCount, false],
      ['الحالة', form41.status === 'filed' ? 'تم التقديم' : form41.status === 'ready_to_file' ? 'جاهز للتقديم' : 'مسودة', false],
    ];
    summaryRows.forEach(([label, val, isNum], idx) => {
      const r = summarySheet.addRow({ label, value: val });
      r.height = 22;
      r.getCell(1).font = { name: 'Arial', size: 10, bold: idx === 2 };
      r.getCell(2).font = { name: 'Arial', size: 10, bold: idx === 2 };
      if (isNum) r.getCell(2).numFmt = '#,##0.00';
      r.eachCell((c, colNo) => {
        c.border = CELL_BORDER;
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: idx === 2 ? 'FFDBEAFE' : idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
        };
        c.alignment = { vertical: 'middle', horizontal: colNo === 2 && isNum ? 'right' : 'center' };
      });
    });

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  },
};
