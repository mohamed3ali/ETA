import ExcelJS from 'exceljs';
import { AppDataSource } from '../../database/data-source';
import { Invoice, InvoiceStatus } from './invoice.entity';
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
      { header: 'رقم الفاتورة', key: 'invoiceNumber', width: 22 },
      { header: 'تاريخ الإصدار', key: 'issueDate', width: 12 },
      { header: 'تاريخ الاستحقاق', key: 'dueDate', width: 12 },
      { header: 'العميل', key: 'customer', width: 28 },
      { header: 'الرقم الضريبي', key: 'taxReg', width: 18 },
      { header: 'الفرع', key: 'branch', width: 18 },
      { header: 'الحالة', key: 'status', width: 14 },
      { header: 'المجموع الفرعي', key: 'subtotal', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'الخصم', key: 'discount', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'ضريبة القيمة المضافة', key: 'vat', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'الإجمالي', key: 'total', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'العملة', key: 'currency', width: 10 },
      { header: 'UUID المصلحة', key: 'etaUuid', width: 40 },
    ];
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFEFF6FF' },
    };

    invoices.forEach((inv) => {
      const sign = inv.type === 'c' ? -1 : 1;
      sheet.addRow({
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
    });

    // Totals row
    const lastRow = sheet.rowCount + 1;
    sheet.getCell(`G${lastRow}`).value = 'الإجمالي';
    sheet.getCell(`G${lastRow}`).font = { bold: true };
    ['H', 'I', 'J', 'K'].forEach((col) => {
      sheet.getCell(`${col}${lastRow}`).value = {
        formula: `SUM(${col}2:${col}${lastRow - 1})`,
      } as any;
      sheet.getCell(`${col}${lastRow}`).font = { bold: true };
      sheet.getCell(`${col}${lastRow}`).numFmt = '#,##0.00';
    });

    // Second sheet: line-item details per invoice
    const itemsSheet = wb.addWorksheet('تفاصيل الأصناف', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    });
    itemsSheet.columns = [
      { header: 'رقم الفاتورة', key: 'invoiceNumber', width: 22 },
      { header: 'تاريخ الإصدار', key: 'issueDate', width: 12 },
      { header: 'العميل', key: 'customer', width: 26 },
      { header: 'وصف الصنف / الخدمة', key: 'description', width: 32 },
      { header: 'كود الصنف', key: 'etaItemCode', width: 20 },
      { header: 'النوع', key: 'etaCodeType', width: 8 },
      { header: 'الوحدة', key: 'unitType', width: 10 },
      { header: 'الكمية', key: 'quantity', width: 12, style: { numFmt: '#,##0.##' } },
      { header: 'سعر الوحدة', key: 'unitPrice', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'الخصم', key: 'discount', width: 12, style: { numFmt: '#,##0.00' } },
      { header: 'الضريبة %', key: 'taxRate', width: 10 },
      { header: 'قيمة الضريبة', key: 'taxAmount', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'إجمالي البند', key: 'lineTotal', width: 14, style: { numFmt: '#,##0.00' } },
    ];
    itemsSheet.getRow(1).font = { bold: true };
    itemsSheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFEFF6FF' },
    };

    for (const inv of invoices) {
      const items = inv.items ?? [];
      if (items.length === 0) {
        itemsSheet.addRow({
          invoiceNumber: inv.invoiceNumber,
          issueDate: inv.issueDate,
          customer: inv.customer?.name ?? '',
          description: `إجمالي بنود الفاتورة ${inv.invoiceNumber} (اضغط مزامنة ذكية لسحب الأصناف)`,
          etaItemCode: '',
          etaCodeType: 'GS1',
          unitType: 'EA',
          quantity: 1,
          unitPrice: Number(inv.subtotal),
          discount: Number(inv.totalDiscount),
          taxRate: 14,
          taxAmount: Number(inv.totalTax),
          lineTotal: Number(inv.total),
        });
        continue;
      }
      for (const item of items) {
        itemsSheet.addRow({
          invoiceNumber: inv.invoiceNumber,
          issueDate: inv.issueDate,
          customer: inv.customer?.name ?? '',
          description: item.description,
          etaItemCode: item.etaItemCode ?? '',
          etaCodeType: item.etaCodeType ?? 'GS1',
          unitType: item.unitType ?? 'EA',
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
          discount: Number(item.discount ?? 0),
          taxRate: Number(item.taxRate ?? 14),
          taxAmount: Number(item.taxAmount ?? 0),
          lineTotal: Number(item.lineTotal ?? 0),
        });
      }
    }

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  },
};
