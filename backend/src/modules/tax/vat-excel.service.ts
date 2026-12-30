import ExcelJS from 'exceljs';
import { vatService } from './vat.service';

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

export const vatExcelService = {
  async exportReturn(companyId: string, year: number, month: number): Promise<Buffer> {
    const { return: vatReturn, purchases } = await vatService.getReturn(companyId, year, month);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Fawtarak';
    wb.created = new Date();

    const sheet = wb.addWorksheet('إقرار ض.ق.م', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'اسم المورد', key: 'supplierName', width: 32 },
      { header: 'الرقم الضريبي', key: 'supplierTaxId', width: 18 },
      { header: 'رقم الفاتورة', key: 'invoiceNumber', width: 18 },
      { header: 'تاريخ الفاتورة', key: 'invoiceDate', width: 16 },
      { header: 'الحالة بالإقرار', key: 'included', width: 16 },
      { header: 'صافي المبلغ', key: 'netAmount', width: 16, style: { numFmt: '#,##0.00' } },
      { header: 'ض.ق.م المشتريات', key: 'vatAmount', width: 18, style: { numFmt: '#,##0.00' } },
      { header: 'الإجمالي', key: 'grossAmount', width: 16, style: { numFmt: '#,##0.00' } },
    ];
    styleHeader(sheet.getRow(1));
    sheet.autoFilter = 'A1:H1';

    purchases.forEach((p, idx) => {
      const row = sheet.addRow({
        supplierName: p.supplierName,
        supplierTaxId: p.supplierTaxId ?? '',
        invoiceNumber: p.invoiceNumber ?? '',
        invoiceDate: p.invoiceDate ?? '',
        included: p.excludedFromVat ? 'مستبعدة' : 'مُدرجة',
        netAmount: Number(p.netAmount),
        vatAmount: Number(p.vatAmount),
        grossAmount: Number(p.grossAmount),
      });
      const fill: ExcelJS.Fill = p.excludedFromVat
        ? { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } }
        : {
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
          horizontal: colNumber >= 6 ? 'right' : 'center',
          wrapText: colNumber === 1,
        };
      });
    });

    const lastRow = sheet.rowCount + 1;
    const totalRow = sheet.getRow(lastRow);
    totalRow.height = 24;
    sheet.getCell(`E${lastRow}`).value = 'الإجمالي (المُدرج)';
    ['F', 'G', 'H'].forEach((col) => {
      sheet.getCell(`${col}${lastRow}`).value = {
        formula: `SUMIFS(${col}2:${col}${lastRow - 1},$E$2:$E$${lastRow - 1},"مُدرجة")`,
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
        horizontal: colNumber >= 6 ? 'right' : 'center',
      };
    });
    autoFit(sheet, 40);

    const summary = wb.addWorksheet('ملخص', {
      views: [{ rightToLeft: true }],
    });
    summary.columns = [
      { header: 'البيان الضريبي', key: 'label', width: 32 },
      { header: 'القيمة', key: 'value', width: 22 },
    ];
    styleHeader(summary.getRow(1));

    const summaryRows: Array<[string, string | number, boolean]> = [
      ['الفترة الضريبية', `${String(month).padStart(2, '0')} / ${year}`, false],
      ['إجمالي المبيعات', Number(vatReturn.salesTotal), true],
      ['ض.ق.م المبيعات (مخرجات)', Number(vatReturn.outputVat), true],
      ['ض.ق.م المشتريات (مدخلات)', Number(vatReturn.inputVat), true],
      ['رصيد دائن مرحّل من الشهر السابق', Number(vatReturn.carriedForwardCredit ?? 0), true],
      ['صافي الضريبة المستحقة للسداد', Number(vatReturn.netVat), true],
      ['رصيد دائن مرحّل للشهر التالي', Number(vatReturn.creditBalance ?? 0), true],
    ];
    summaryRows.forEach(([label, val, isNum], idx) => {
      const r = summary.addRow({ label, value: val });
      r.height = 22;
      r.getCell(1).font = { name: 'Arial', size: 10, bold: idx >= 5 };
      r.getCell(2).font = { name: 'Arial', size: 10, bold: idx >= 5 };
      if (isNum) r.getCell(2).numFmt = '#,##0.00';
      r.eachCell((c, colNo) => {
        c.border = CELL_BORDER;
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: idx === 5 ? 'FFDBEAFE' : idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
        };
        c.alignment = { vertical: 'middle', horizontal: colNo === 2 && isNum ? 'right' : 'center' };
      });
    });

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  },
};
