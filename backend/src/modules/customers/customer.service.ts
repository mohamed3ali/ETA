import { Brackets } from 'typeorm';
import ExcelJS from 'exceljs';
import dayjs from 'dayjs';
import { AppDataSource } from '../../database/data-source';
import { Customer } from './customer.entity';
import { CreateCustomerInput, UpdateCustomerInput } from './customer.dto';
import { HttpError } from '../../common/errors/HttpError';
import { buildPage, PaginationQuery } from '../../common/utils/pagination';
import { Invoice, InvoiceStatus, InvoiceType } from '../invoices/invoice.entity';
import { Payment } from '../payments/payment.entity';
import { auditService } from '../audit/audit.service';

const repo = () => AppDataSource.getRepository(Customer);

export interface StatementEntry {
  id: string;
  date: string;
  kind: 'invoice' | 'credit_note' | 'debit_note' | 'payment';
  kindLabel: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export const customerService = {
  async list(companyId: string, q: PaginationQuery) {
    const qb = repo()
      .createQueryBuilder('c')
      .where('c.companyId = :companyId', { companyId });

    if (q.search) {
      qb.andWhere(
        new Brackets((b) => {
          b.where('c.name LIKE :s', { s: `%${q.search}%` })
            .orWhere('c.email LIKE :s', { s: `%${q.search}%` })
            .orWhere('c.phone LIKE :s', { s: `%${q.search}%` })
            .orWhere('c.taxRegistrationNumber LIKE :s', { s: `%${q.search}%` });
        }),
      );
    }

    const allowed = ['createdAt', 'name', 'email'];
    const sortBy = allowed.includes(q.sortBy ?? '') ? q.sortBy! : 'createdAt';
    qb.orderBy(`c.${sortBy}`, q.sortDir);

    const [items, total] = await qb
      .skip((q.page - 1) * q.limit)
      .take(q.limit)
      .getManyAndCount();

    return buildPage(items, total, q);
  },

  async getById(companyId: string, id: string) {
    const customer = await repo().findOne({ where: { id, companyId } });
    if (!customer) throw HttpError.notFound('Customer not found');
    return customer;
  },

  async create(companyId: string, input: CreateCustomerInput, userId?: string) {
    const entity = repo().create({ ...input, companyId });
    const saved = await repo().save(entity);
    void auditService.record({
      companyId,
      userId,
      action: 'customer.created',
      resource: 'customer',
      resourceId: saved.id,
      meta: { name: saved.name, taxRegistrationNumber: saved.taxRegistrationNumber },
    });
    return saved;
  },

  async update(companyId: string, id: string, input: UpdateCustomerInput, userId?: string) {
    const customer = await this.getById(companyId, id);
    Object.assign(customer, input);
    const saved = await repo().save(customer);
    void auditService.record({
      companyId,
      userId,
      action: 'customer.updated',
      resource: 'customer',
      resourceId: saved.id,
      meta: { name: saved.name },
    });
    return saved;
  },

  async remove(companyId: string, id: string, userId?: string) {
    const customer = await this.getById(companyId, id);
    await repo().softRemove(customer);
    void auditService.record({
      companyId,
      userId,
      action: 'customer.deleted',
      resource: 'customer',
      resourceId: id,
      meta: { name: customer.name },
    });
    return { id };
  },

  async getStatement(
    companyId: string,
    customerId: string,
    opts: { from?: string; to?: string } = {},
  ) {
    const customer = await this.getById(companyId, customerId);
    const activeStatuses = [
      InvoiceStatus.ACCEPTED,
      InvoiceStatus.PAID,
      InvoiceStatus.SUBMITTED,
      InvoiceStatus.OVERDUE,
    ];

    const invoices = await AppDataSource.getRepository(Invoice)
      .createQueryBuilder('i')
      .where('i.companyId = :companyId', { companyId })
      .andWhere('i.customerId = :customerId', { customerId })
      .andWhere('i.status IN (:...statuses)', { statuses: activeStatuses })
      .orderBy('i.issueDate', 'ASC')
      .addOrderBy('i.createdAt', 'ASC')
      .getMany();

    const invoiceIds = invoices.map((i) => i.id);
    const payments =
      invoiceIds.length > 0
        ? await AppDataSource.getRepository(Payment)
            .createQueryBuilder('p')
            .where('p.companyId = :companyId', { companyId })
            .andWhere('p.invoiceId IN (:...invoiceIds)', { invoiceIds })
            .orderBy('p.paidAt', 'ASC')
            .getMany()
        : [];

    const invMap = new Map(invoices.map((i) => [i.id, i]));

    type RawTx = {
      id: string;
      date: string;
      kind: StatementEntry['kind'];
      kindLabel: string;
      reference: string;
      description: string;
      debit: number;
      credit: number;
    };

    const allTx: RawTx[] = [];

    for (const inv of invoices) {
      const amount = Number(inv.total);
      const isCredit = inv.type === InvoiceType.CREDIT_NOTE;
      const isDebit = inv.type === InvoiceType.DEBIT_NOTE;
      allTx.push({
        id: `inv-${inv.id}`,
        date: inv.issueDate,
        kind: isCredit ? 'credit_note' : isDebit ? 'debit_note' : 'invoice',
        kindLabel: isCredit ? 'إشعار دائن' : isDebit ? 'إشعار مدين' : 'فاتورة',
        reference: inv.invoiceNumber,
        description: inv.notes || (isCredit ? 'إشعار دائن' : isDebit ? 'إشعار مدين' : 'فاتورة مبيعات'),
        debit: isCredit ? 0 : amount,
        credit: isCredit ? amount : 0,
      });
    }

    for (const pay of payments) {
      const inv = invMap.get(pay.invoiceId);
      const dateStr = dayjs(pay.paidAt).format('YYYY-MM-DD');
      allTx.push({
        id: `pay-${pay.id}`,
        date: dateStr,
        kind: 'payment',
        kindLabel: 'سداد / تحصيل',
        reference: pay.reference || inv?.invoiceNumber || '-',
        description: `تحصيل (${pay.method}) ${inv ? `عن فاتورة ${inv.invoiceNumber}` : ''}`.trim(),
        debit: 0,
        credit: Number(pay.amount),
      });
    }

    allTx.sort((a, b) => a.date.localeCompare(b.date));

    let openingBalance = 0;
    const filteredTx: RawTx[] = [];

    for (const tx of allTx) {
      if (opts.from && tx.date < opts.from) {
        openingBalance += tx.debit - tx.credit;
        continue;
      }
      if (opts.to && tx.date > opts.to) {
        continue;
      }
      filteredTx.push(tx);
    }

    openingBalance = Math.round(openingBalance * 100) / 100;
    let running = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;

    const entries: StatementEntry[] = filteredTx.map((tx) => {
      running = Math.round((running + tx.debit - tx.credit) * 100) / 100;
      totalDebit = Math.round((totalDebit + tx.debit) * 100) / 100;
      totalCredit = Math.round((totalCredit + tx.credit) * 100) / 100;
      return { ...tx, balance: running };
    });

    return {
      customer,
      from: opts.from ?? null,
      to: opts.to ?? null,
      openingBalance,
      totalDebit,
      totalCredit,
      closingBalance: running,
      entries,
    };
  },

  async exportStatementExcel(
    companyId: string,
    customerId: string,
    opts: { from?: string; to?: string } = {},
  ): Promise<Buffer> {
    const st = await this.getStatement(companyId, customerId, opts);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Fawtarak';
    wb.created = new Date();

    const sheet = wb.addWorksheet('كشف حساب العميل', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 4 }],
    });

    sheet.mergeCells('A1:G1');
    sheet.getCell('A1').value = `كشف حساب العميل: ${st.customer.name}${
      st.customer.taxRegistrationNumber ? ` (رقم ضريبي: ${st.customer.taxRegistrationNumber})` : ''
    }`;
    sheet.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF1E3A8A' } };
    sheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(1).height = 26;

    sheet.mergeCells('A2:G2');
    sheet.getCell('A2').value = `الفترة: ${st.from || 'من البداية'} إلى ${st.to || 'حتى الآن'}   |   رصيد أول المدة: ${st.openingBalance.toFixed(2)}   |   الرصيد الختامي: ${st.closingBalance.toFixed(2)}`;
    sheet.getCell('A2').font = { name: 'Arial', size: 10, bold: true };
    sheet.getCell('A2').alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(2).height = 20;

    const headerRow = sheet.getRow(4);
    headerRow.values = ['التاريخ', 'نوع الحركة', 'المرجع', 'البيان', 'مدين (علينا)', 'دائن (لنا)', 'الرصيد'];
    headerRow.height = 26;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    sheet.columns = [
      { key: 'date', width: 15 },
      { key: 'kindLabel', width: 16 },
      { key: 'reference', width: 20 },
      { key: 'description', width: 34 },
      { key: 'debit', width: 16, style: { numFmt: '#,##0.00' } },
      { key: 'credit', width: 16, style: { numFmt: '#,##0.00' } },
      { key: 'balance', width: 18, style: { numFmt: '#,##0.00' } },
    ];

    const border: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
    };

    st.entries.forEach((e, idx) => {
      const r = sheet.addRow([
        e.date,
        e.kindLabel,
        e.reference,
        e.description,
        e.debit,
        e.credit,
        e.balance,
      ]);
      r.eachCell((c, colNo) => {
        c.font = { name: 'Arial', size: 10 };
        c.border = border;
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
        };
        c.alignment = {
          vertical: 'middle',
          horizontal: colNo >= 5 ? 'right' : 'center',
          wrapText: colNo === 4,
        };
      });
    });

    const totalRow = sheet.addRow([
      '',
      '',
      '',
      'الإجمالي والرصيد الختامي',
      st.totalDebit,
      st.totalCredit,
      st.closingBalance,
    ]);
    totalRow.height = 24;
    totalRow.eachCell((c, colNo) => {
      c.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF1E3A8A' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
      c.border = border;
      c.alignment = { vertical: 'middle', horizontal: colNo >= 5 ? 'right' : 'center' };
    });

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  },
};
