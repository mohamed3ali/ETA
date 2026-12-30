import ExcelJS from 'exceljs';
import { AppDataSource } from '../../database/data-source';
import { Invoice, InvoiceStatus, InvoiceType } from './invoice.entity';
import { ListInvoiceQuery } from './invoice.dto';
import { Brackets } from 'typeorm';

const STATUS_AR: Record<InvoiceStatus, string> = {
  [InvoiceStatus.DRAFT]: 'مسودة',
  [InvoiceStatus.SUBMITTED]: 'مُرسلة',
  [InvoiceStatus.ACCEPTED]: 'مقبولة',
  [InvoiceStatus.REJECTED]: 'مرفوضة',
  [InvoiceStatus.PAID]: 'مدفوعة',
  [InvoiceStatus.OVERDUE]: 'متأخرة',
  [InvoiceStatus.CANCELLED]: 'ملغاة',
};

const TYPE_AR: Record<InvoiceType, string> = {
  [InvoiceType.INVOICE]: 'فاتورة',
  [InvoiceType.CREDIT_NOTE]: 'إشعار دائن',
  [InvoiceType.DEBIT_NOTE]: 'إشعار مدين',
  [InvoiceType.RECEIPT]: 'إيصال',
};

const CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E3A8A' },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = CELL_BORDER;
  });
}

function rowFillFor(inv: Invoice, rowIndex: number): ExcelJS.Fill {
  if (inv.status === InvoiceStatus.CANCELLED || inv.status === InvoiceStatus.REJECTED) {
    return { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
  }
  if (inv.type === InvoiceType.CREDIT_NOTE) {
    return { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
  }
  if (inv.status === InvoiceStatus.ACCEPTED || inv.status === InvoiceStatus.PAID) {
    return {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: rowIndex % 2 === 0 ? 'FFF0FDF4' : 'FFDCFCE7' },
    };
  }
  return {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: rowIndex % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
  };
}

function autoFitColumns(sheet: ExcelJS.Worksheet, maxWidth = 44) {
  sheet.columns.forEach((col) => {
    let best = typeof col.header === 'string' ? col.header.length + 6 : 12;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const val = cell.value;
      const text =
        val && typeof val === 'object' && 'formula' in val
          ? '999,999.00'
          : String(val ?? '');
      const longestLine = text.split('\n').reduce((m, l) => Math.max(m, l.length), 0);
      best = Math.max(best, longestLine + 4);
    });
    col.width = Math.min(Math.max(best, 12), maxWidth);
  });
}

export const invoiceExcelService = {
  async exportFiltered(companyId: string, q: ListInvoiceQuery): Promise<Buffer> {
    const qb = AppDataSource.getRepository(Invoice)
      .createQueryBuilder('i')
      .leftJoinAndSelect('i.customer', 'customer')
      .leftJoinAndSelect('i.branch', 'branch')
      .leftJoinAndSelect('i.items', 'items')
      .where('i.companyId = :companyId', { companyId });

    if (q.status) qb.andWhere('i.status = :status', { status: q.status });
    if (q.type) qb.andWhere('i.type = :type', { type: q.type });
    if (q.customerId) qb.andWhere('i.customerId = :customerId', { customerId: q.customerId });
    if (q.branchId) qb.andWhere('i.branchId = :branchId', { branchId: q.branchId });
    if (q.from) qb.andWhere('i.issueDate >= :from', { from: q.from });
    if (q.to) qb.andWhere('i.issueDate <= :to', { to: q.to });
    if (q.search) {
      qb.andWhere(
        new Brackets((b) => {
          b.where('i.invoiceNumber LIKE :s', { s: `%${q.search}%` })
            .orWhere('i.etaUuid LIKE :s', { s: `%${q.search}%` })
            .orWhere('customer.name LIKE :s', { s: `%${q.search}%` });
        }),
      );
    }
    qb.orderBy('i.issueDate', 'DESC').limit(10000);

    const invoices = await qb.getMany();

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Fawtarak';
    wb.created = new Date();

    const sheet = wb.addWorksheet('الفواتير', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    });
    sheet.columns = [
      { header: 'نوع المستند', key: 'docType', width: 14 },
      { header: 'رقم الفاتورة', key: 'invoiceNumber', width: 22 },
      { header: 'تاريخ الإصدار', key: 'issueDate', width: 15 },
      { header: 'تاريخ الاستحقاق', key: 'dueDate', width: 16 },
      { header: 'العميل', key: 'customer', width: 34 },
      { header: 'الرقم الضريبي', key: 'taxReg', width: 18 },
      { header: 'الفرع', key: 'branch', width: 18 },
      { header: 'الحالة', key: 'status', width: 13 },
      { header: 'المجموع الفرعي', key: 'subtotal', width: 17, style: { numFmt: '#,##0.00' } },
      { header: 'الخصم', key: 'discount', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'ضريبة القيمة المضافة', key: 'vat', width: 21, style: { numFmt: '#,##0.00' } },
      { header: 'الإجمالي', key: 'total', width: 17, style: { numFmt: '#,##0.00' } },
      { header: 'العملة', key: 'currency', width: 10 },
      { header: 'UUID المصلحة', key: 'etaUuid', width: 34 },
    ];
    styleHeaderRow(sheet.getRow(1));
    sheet.autoFilter = 'A1:N1';

    invoices.forEach((inv, idx) => {
      const sign = inv.type === InvoiceType.CREDIT_NOTE ? -1 : 1;
      const row = sheet.addRow({
        docType: TYPE_AR[inv.type] ?? inv.type,
        invoiceNumber: inv.invoiceNumber,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate ?? '',
        customer: inv.customer?.name ?? '',
        taxReg: inv.customer?.taxRegistrationNumber ?? '',
        branch: inv.branch?.name ?? '',
        status: STATUS_AR[inv.status] ?? inv.status,
        subtotal: Number(inv.subtotal) * sign,
        discount: Number(inv.totalDiscount) * sign,
        vat: Number(inv.totalTax) * sign,
        total: Number(inv.total) * sign,
        currency: inv.currency,
        etaUuid: inv.etaUuid ?? '',
      });
      const fill = rowFillFor(inv, idx);
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { name: 'Arial', size: 10 };
        cell.fill = fill;
        cell.border = CELL_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber >= 9 && colNumber <= 12 ? 'right' : 'center',
          wrapText: colNumber === 5,
        };
      });
    });

    // Totals row on sheet 1 (excludes cancelled and rejected invoices)
    const lastRow = sheet.rowCount + 1;
    const totalRow = sheet.getRow(lastRow);
    totalRow.height = 24;
    sheet.getCell(`H${lastRow}`).value = 'الإجمالي (السارية)';
    ['I', 'J', 'K', 'L'].forEach((col) => {
      sheet.getCell(`${col}${lastRow}`).value = {
        formula: `SUMIFS(${col}2:${col}${lastRow - 1},$H$2:$H$${lastRow - 1},"<>ملغاة",$H$2:$H$${lastRow - 1},"<>مرفوضة")`,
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
        horizontal: colNumber >= 9 && colNumber <= 12 ? 'right' : 'center',
      };
    });
    autoFitColumns(sheet, 44);

    // Second sheet: line-item details per invoice
    const itemsSheet = wb.addWorksheet('تفاصيل الأصناف', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    });
    itemsSheet.columns = [
      { header: 'رقم الفاتورة', key: 'invoiceNumber', width: 20 },
      { header: 'تاريخ الإصدار', key: 'issueDate', width: 15 },
      { header: 'العميل', key: 'customer', width: 32 },
      { header: 'وصف الصنف / الخدمة', key: 'description', width: 36 },
      { header: 'كود الصنف', key: 'etaItemCode', width: 22 },
      { header: 'النوع', key: 'etaCodeType', width: 9 },
      { header: 'الوحدة', key: 'unitType', width: 10 },
      { header: 'الكمية', key: 'quantity', width: 11, style: { numFmt: '#,##0.##' } },
      { header: 'سعر الوحدة', key: 'unitPrice', width: 15, style: { numFmt: '#,##0.00' } },
      { header: 'الخصم', key: 'discount', width: 13, style: { numFmt: '#,##0.00' } },
      { header: 'الضريبة %', key: 'taxRate', width: 12 },
      { header: 'قيمة الضريبة', key: 'taxAmount', width: 16, style: { numFmt: '#,##0.00' } },
      { header: 'إجمالي البند', key: 'lineTotal', width: 16, style: { numFmt: '#,##0.00' } },
    ];
    styleHeaderRow(itemsSheet.getRow(1));
    itemsSheet.autoFilter = 'A1:M1';

    let itemRowIdx = 0;
    for (const inv of invoices) {
      const sign = inv.type === InvoiceType.CREDIT_NOTE ? -1 : 1;
      const items = inv.items ?? [];
      if (items.length === 0) {
        const r = itemsSheet.addRow({
          invoiceNumber: inv.invoiceNumber,
          issueDate: inv.issueDate,
          customer: inv.customer?.name ?? '',
          description: `إجمالي بنود الفاتورة ${inv.invoiceNumber}`,
          etaItemCode: '',
          etaCodeType: 'GS1',
          unitType: 'EA',
          quantity: 1,
          unitPrice: Number(inv.subtotal) * sign,
          discount: Number(inv.totalDiscount) * sign,
          taxRate: 14,
          taxAmount: Number(inv.totalTax) * sign,
          lineTotal: Number(inv.total) * sign,
        });
        const fill = rowFillFor(inv, itemRowIdx++);
        r.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = { name: 'Arial', size: 10 };
          cell.fill = fill;
          cell.border = CELL_BORDER;
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber >= 8 ? 'right' : 'center',
            wrapText: colNumber === 3 || colNumber === 4,
          };
        });
        continue;
      }
      for (const item of items) {
        const qty = Number(item.quantity);
        const price = Number(item.unitPrice);
        const disc = Number(item.discount ?? 0);
        const net = qty * price - disc;
        const lineTotal = Number(item.lineTotal ?? 0);
        const rawTax = Number(item.taxAmount ?? 0);
        const computedTax =
          rawTax === 0 && lineTotal > net && Number(item.taxRate ?? 0) > 0
            ? Math.round((lineTotal - net) * 100) / 100
            : rawTax;

        const r = itemsSheet.addRow({
          invoiceNumber: inv.invoiceNumber,
          issueDate: inv.issueDate,
          customer: inv.customer?.name ?? '',
          description: String(item.description || '').trim(),
          etaItemCode: item.etaItemCode ?? '',
          etaCodeType: item.etaCodeType ?? 'GS1',
          unitType: item.unitType ?? 'EA',
          quantity: qty,
          unitPrice: price * sign,
          discount: disc * sign,
          taxRate: Number(item.taxRate ?? 14),
          taxAmount: computedTax * sign,
          lineTotal: lineTotal * sign,
        });
        const fill = rowFillFor(inv, itemRowIdx++);
        r.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = { name: 'Arial', size: 10 };
          cell.fill = fill;
          cell.border = CELL_BORDER;
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber >= 8 ? 'right' : 'center',
            wrapText: colNumber === 3 || colNumber === 4,
          };
        });
      }
    }

    const itemsLastRow = itemsSheet.rowCount + 1;
    const itemsTotalRow = itemsSheet.getRow(itemsLastRow);
    itemsTotalRow.height = 24;
    itemsSheet.getCell(`K${itemsLastRow}`).value = 'الإجمالي';
    ['L', 'M'].forEach((col) => {
      itemsSheet.getCell(`${col}${itemsLastRow}`).value = {
        formula: `SUM(${col}2:${col}${itemsLastRow - 1})`,
      } as ExcelJS.CellFormulaValue;
      itemsSheet.getCell(`${col}${itemsLastRow}`).numFmt = '#,##0.00';
    });
    itemsTotalRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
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
        horizontal: colNumber >= 8 ? 'right' : 'center',
      };
    });
    autoFitColumns(itemsSheet, 42);

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  },
};
