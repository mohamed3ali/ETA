import { AppDataSource } from '../../database/data-source';
import { Invoice, InvoiceStatus } from '../invoices/invoice.entity';
import { EtaPortalDocument } from '../eta/eta-portal-document.entity';
import { Company } from '../companies/company.entity';
import { CompanyMembership } from '../companies/company-membership.entity';
import { VatReturn } from '../tax/vat-return.entity';
import { Form41Return } from '../tax/form41-return.entity';
import { TaxFilingStatus } from '../tax/tax.utils';
import dayjs from 'dayjs';

const REVENUE_STATUSES = [
  InvoiceStatus.ACCEPTED,
  InvoiceStatus.PAID,
  InvoiceStatus.SUBMITTED,
];

const INV_REVENUE_EXPR = "COALESCE(SUM(CASE WHEN i.type = 'c' THEN -i.total ELSE i.total END), 0)";
const INV_VAT_EXPR = "COALESCE(SUM(CASE WHEN i.type = 'c' THEN -i.totalTax ELSE i.totalTax END), 0)";
const PORTAL_REVENUE_EXPR =
  "COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.typeName, '')) = 'c' THEN -p.total ELSE p.total END), 0)";
const PORTAL_VAT_EXPR =
  "COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.typeName, '')) = 'c' THEN -GREATEST(p.total - p.netAmount, 0) ELSE GREATEST(p.total - p.netAmount, 0) END), 0)";

export const dashboardService = {
  async getMetrics(companyId: string) {
    const repo = AppDataSource.getRepository(Invoice);
    const portalRepo = AppDataSource.getRepository(EtaPortalDocument);

    const startOfMonth = dayjs().startOf('month').format('YYYY-MM-DD');
    const endOfMonth = dayjs().endOf('month').format('YYYY-MM-DD');

    const [
      totalInvoices,
      acceptedCount,
      rejectedCount,
      paidCount,
      overdueCount,
      monthAgg,
      ytdAgg,
      portalTotal,
      portalValid,
      portalRejected,
      portalMonthAgg,
      portalYtdAgg,
    ] = await Promise.all([
      repo.count({ where: { companyId } }),
      repo.count({ where: { companyId, status: InvoiceStatus.ACCEPTED } }),
      repo.count({ where: { companyId, status: InvoiceStatus.REJECTED } }),
      repo.count({ where: { companyId, status: InvoiceStatus.PAID } }),
      repo.count({ where: { companyId, status: InvoiceStatus.OVERDUE } }),
      repo
        .createQueryBuilder('i')
        .select(INV_REVENUE_EXPR, 'revenue')
        .addSelect(INV_VAT_EXPR, 'vat')
        .where('i.companyId = :companyId', { companyId })
        .andWhere('i.issueDate BETWEEN :s AND :e', { s: startOfMonth, e: endOfMonth })
        .andWhere('i.status IN (:...statuses)', { statuses: REVENUE_STATUSES })
        .getRawOne<{ revenue: string | null; vat: string | null }>(),
      repo
        .createQueryBuilder('i')
        .select(INV_REVENUE_EXPR, 'revenue')
        .addSelect(INV_VAT_EXPR, 'vat')
        .where('i.companyId = :companyId', { companyId })
        .andWhere('YEAR(i.issueDate) = YEAR(CURRENT_DATE())')
        .andWhere('i.status IN (:...statuses)', { statuses: REVENUE_STATUSES })
        .getRawOne<{ revenue: string | null; vat: string | null }>(),
      portalRepo
        .createQueryBuilder('p')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .getCount(),
      portalRepo
        .createQueryBuilder('p')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere("p.status = 'Valid'")
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .getCount(),
      portalRepo
        .createQueryBuilder('p')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere("p.status = 'Rejected'")
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .getCount(),
      portalRepo
        .createQueryBuilder('p')
        .select(PORTAL_REVENUE_EXPR, 'revenue')
        .addSelect(PORTAL_VAT_EXPR, 'vat')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere("p.status = 'Valid'")
        .andWhere('DATE(p.dateTimeIssued) BETWEEN :s AND :e', { s: startOfMonth, e: endOfMonth })
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .getRawOne<{ revenue: string | null; vat: string | null }>(),
      portalRepo
        .createQueryBuilder('p')
        .select(PORTAL_REVENUE_EXPR, 'revenue')
        .addSelect(PORTAL_VAT_EXPR, 'vat')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere("p.status = 'Valid'")
        .andWhere('YEAR(p.dateTimeIssued) = YEAR(CURRENT_DATE())')
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .getRawOne<{ revenue: string | null; vat: string | null }>(),
    ]);

    return {
      counts: {
        total: totalInvoices + portalTotal,
        accepted: acceptedCount + portalValid,
        rejected: rejectedCount + portalRejected,
        paid: paidCount,
        overdue: overdueCount,
      },
      thisMonth: {
        revenue: Number(monthAgg?.revenue ?? 0) + Number(portalMonthAgg?.revenue ?? 0),
        vat: Number(monthAgg?.vat ?? 0) + Number(portalMonthAgg?.vat ?? 0),
      },
      yearToDate: {
        revenue: Number(ytdAgg?.revenue ?? 0) + Number(portalYtdAgg?.revenue ?? 0),
        vat: Number(ytdAgg?.vat ?? 0) + Number(portalYtdAgg?.vat ?? 0),
      },
    };
  },

  async getRevenueByMonth(companyId: string, months = 12) {
    const since = dayjs().subtract(months - 1, 'month').startOf('month').format('YYYY-MM-DD');
    const [rows, portalRows] = await Promise.all([
      AppDataSource.getRepository(Invoice)
        .createQueryBuilder('i')
        .select("DATE_FORMAT(i.issueDate, '%Y-%m')", 'month')
        .addSelect(INV_REVENUE_EXPR, 'revenue')
        .addSelect(INV_VAT_EXPR, 'vat')
        .addSelect('COUNT(*)', 'count')
        .where('i.companyId = :companyId', { companyId })
        .andWhere('i.issueDate >= :since', { since })
        .andWhere('i.status IN (:...statuses)', { statuses: REVENUE_STATUSES })
        .groupBy("DATE_FORMAT(i.issueDate, '%Y-%m')")
        .getRawMany<{ month: string; revenue: string; vat: string; count: string }>(),
      AppDataSource.getRepository(EtaPortalDocument)
        .createQueryBuilder('p')
        .select("DATE_FORMAT(p.dateTimeIssued, '%Y-%m')", 'month')
        .addSelect(PORTAL_REVENUE_EXPR, 'revenue')
        .addSelect(PORTAL_VAT_EXPR, 'vat')
        .addSelect('COUNT(*)', 'count')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere("p.status = 'Valid'")
        .andWhere('DATE(p.dateTimeIssued) >= :since', { since })
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .groupBy("DATE_FORMAT(p.dateTimeIssued, '%Y-%m')")
        .getRawMany<{ month: string; revenue: string; vat: string; count: string }>(),
    ]);

    const merged = new Map<string, { month: string; revenue: number; vat: number; count: number }>();
    for (const r of [...rows, ...portalRows]) {
      const cur = merged.get(r.month) ?? { month: r.month, revenue: 0, vat: 0, count: 0 };
      cur.revenue += Number(r.revenue);
      cur.vat += Number(r.vat);
      cur.count += Number(r.count);
      merged.set(r.month, cur);
    }

    return Array.from(merged.values()).sort((a, b) => a.month.localeCompare(b.month));
  },

  async getTopCustomers(companyId: string, limit = 5) {
    const [rows, portalRows] = await Promise.all([
      AppDataSource.getRepository(Invoice)
        .createQueryBuilder('i')
        .leftJoin('i.customer', 'customer')
        .select('customer.id', 'customerId')
        .addSelect('customer.name', 'customerName')
        .addSelect(INV_REVENUE_EXPR, 'revenue')
        .addSelect('COUNT(*)', 'invoices')
        .where('i.companyId = :companyId', { companyId })
        .andWhere('i.status IN (:...statuses)', { statuses: REVENUE_STATUSES })
        .groupBy('customer.id')
        .addGroupBy('customer.name')
        .getRawMany<{ customerId: string; customerName: string; revenue: string; invoices: string }>(),
      AppDataSource.getRepository(EtaPortalDocument)
        .createQueryBuilder('p')
        .select("COALESCE(p.receiverId, p.receiverName, 'portal')", 'customerId')
        .addSelect("COALESCE(p.receiverName, 'عميل بوابة الضرائب')", 'customerName')
        .addSelect(PORTAL_REVENUE_EXPR, 'revenue')
        .addSelect('COUNT(*)', 'invoices')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere("p.status = 'Valid'")
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .groupBy('p.receiverId')
        .addGroupBy('p.receiverName')
        .getRawMany<{ customerId: string; customerName: string; revenue: string; invoices: string }>(),
    ]);

    const merged = new Map<string, { customerId: string; customerName: string; revenue: number; invoices: number }>();
    for (const r of [...rows, ...portalRows]) {
      const key = (r.customerName || 'Unknown').trim();
      const cur = merged.get(key) ?? {
        customerId: r.customerId || key,
        customerName: key,
        revenue: 0,
        invoices: 0,
      };
      cur.revenue += Number(r.revenue);
      cur.invoices += Number(r.invoices);
      merged.set(key, cur);
    }

    return Array.from(merged.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, limit);
  },

  async getRecentInvoices(companyId: string, limit = 10) {
    const [local, portal] = await Promise.all([
      AppDataSource.getRepository(Invoice).find({
        where: { companyId },
        relations: ['customer'],
        order: { issueDate: 'DESC', createdAt: 'DESC' },
        take: limit,
      }),
      AppDataSource.getRepository(EtaPortalDocument)
        .createQueryBuilder('p')
        .where('p.companyId = :companyId', { companyId })
        .andWhere("p.direction = 'Sent'")
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
        )
        .orderBy('p.dateTimeIssued', 'DESC')
        .take(limit)
        .getMany(),
    ]);

    const mappedPortal = portal.map((p) => ({
      id: p.id,
      invoiceNumber: p.internalId || p.uuid.slice(0, 12),
      issueDate: dayjs(p.dateTimeIssued).format('YYYY-MM-DD'),
      status:
        p.status === 'Valid'
          ? InvoiceStatus.ACCEPTED
          : p.status === 'Rejected' || p.status === 'Invalid'
            ? InvoiceStatus.REJECTED
            : p.status === 'Cancelled'
              ? InvoiceStatus.CANCELLED
              : InvoiceStatus.SUBMITTED,
      total: Number(p.total),
      currency: 'EGP',
      customer: { id: p.receiverId || p.id, name: p.receiverName || 'عميل بوابة الضرائب' },
      isPortal: true,
    }));

    return [...local, ...mappedPortal]
      .sort((a, b) => String(b.issueDate).localeCompare(String(a.issueDate)))
      .slice(0, limit);
  },

  /**
   * Firm-wide rollup across every company the user has access to. Intended
   * for accounting offices managing multiple clients — surfaces per-company
   * KPIs in a single roll so the operator doesn't need to swap tenants.
   *
   * Returns one row per accessible company with:
   *   - revenue / VAT for the current month (issued, non-rejected)
   *   - counts of overdue invoices and pending submissions
   *   - latest VAT-return and Form-41 status for the current period
   *   - role the user holds in that company
   *
   * Heavy joins are avoided — we issue parallel scoped queries per company.
   * Memberships are capped at 200 (more than any realistic firm) to keep
   * latency predictable.
   */
  async getFirmOverview(userId: string) {
    const memberships = await AppDataSource.getRepository(CompanyMembership).find({
      where: { userId },
      relations: ['company'],
      take: 200,
    });
    if (memberships.length === 0) {
      return { companies: [], totals: emptyTotals() };
    }

    const startOfMonth = dayjs().startOf('month').format('YYYY-MM-DD');
    const endOfMonth = dayjs().endOf('month').format('YYYY-MM-DD');
    const today = dayjs().format('YYYY-MM-DD');

    const invRepo = AppDataSource.getRepository(Invoice);
    const vatRepo = AppDataSource.getRepository(VatReturn);
    const form41Repo = AppDataSource.getRepository(Form41Return);

    const year = dayjs().year();
    const month = dayjs().month() + 1;
    const quarter = `Q${Math.floor((month - 1) / 3) + 1}`;

    const rows = await Promise.all(
      memberships.map(async (m) => {
        const company = m.company as Company;
        const companyId = company.id;

        const [
          monthAgg,
          overdueCount,
          submittedCount,
          rejectedCount,
          vatRet,
          form41,
        ] = await Promise.all([
          invRepo
            .createQueryBuilder('i')
            .select('SUM(i.total)', 'revenue')
            .addSelect('SUM(i.totalTax)', 'vat')
            .addSelect('COUNT(*)', 'count')
            .where('i.companyId = :companyId', { companyId })
            .andWhere('i.issueDate BETWEEN :s AND :e', {
              s: startOfMonth,
              e: endOfMonth,
            })
            .andWhere('i.status IN (:...statuses)', {
              statuses: [
                InvoiceStatus.ACCEPTED,
                InvoiceStatus.PAID,
                InvoiceStatus.SUBMITTED,
              ],
            })
            .getRawOne<{ revenue: string | null; vat: string | null; count: string }>(),
          invRepo.count({
            where: [
              { companyId, status: InvoiceStatus.OVERDUE },
              // Treat unpaid past dueDate as overdue even if status not flipped.
              // We approximate here with a raw query below.
            ],
          }),
          invRepo.count({ where: { companyId, status: InvoiceStatus.SUBMITTED } }),
          invRepo.count({ where: { companyId, status: InvoiceStatus.REJECTED } }),
          vatRepo.findOne({ where: { companyId, year, month } }),
          form41Repo.findOne({ where: { companyId, year, quarter } }),
        ]);

        // Approximate "past-due but unpaid" — covers cases where the worker
        // hasn't yet flipped statuses to OVERDUE.
        const pastDueExtra = await invRepo
          .createQueryBuilder('i')
          .where('i.companyId = :companyId', { companyId })
          .andWhere('i.dueDate IS NOT NULL')
          .andWhere('i.dueDate < :today', { today })
          .andWhere('i.amountPaid < i.total')
          .andWhere('i.status NOT IN (:...closed)', {
            closed: [
              InvoiceStatus.CANCELLED,
              InvoiceStatus.DRAFT,
              InvoiceStatus.OVERDUE,
            ],
          })
          .getCount();

        return {
          companyId,
          companyName: company.name,
          taxRegistrationNumber: company.taxRegistrationNumber,
          status: company.status,
          role: m.role,
          monthRevenue: Number(monthAgg?.revenue ?? 0),
          monthVat: Number(monthAgg?.vat ?? 0),
          monthInvoices: Number(monthAgg?.count ?? 0),
          overdueCount: Number(overdueCount) + Number(pastDueExtra),
          submittedCount: Number(submittedCount),
          rejectedCount: Number(rejectedCount),
          vatStatus: vatRet?.status ?? TaxFilingStatus.DRAFT,
          vatNet: Number(vatRet?.netVat ?? 0),
          form41Status: form41?.status ?? TaxFilingStatus.DRAFT,
        };
      }),
    );

    const totals = rows.reduce<ReturnType<typeof emptyTotals>>(
      (acc, r) => {
        acc.monthRevenue += r.monthRevenue;
        acc.monthVat += r.monthVat;
        acc.monthInvoices += r.monthInvoices;
        acc.overdueCount += r.overdueCount;
        acc.submittedCount += r.submittedCount;
        acc.rejectedCount += r.rejectedCount;
        if (r.vatStatus !== TaxFilingStatus.FILED) acc.vatNotFiled += 1;
        if (r.form41Status !== TaxFilingStatus.FILED) acc.form41NotFiled += 1;
        return acc;
      },
      emptyTotals(),
    );
    totals.companies = rows.length;

    return {
      period: { year, month, quarter, from: startOfMonth, to: endOfMonth },
      companies: rows.sort((a, b) => b.monthRevenue - a.monthRevenue),
      totals,
    };
  },
};

function emptyTotals() {
  return {
    companies: 0,
    monthRevenue: 0,
    monthVat: 0,
    monthInvoices: 0,
    overdueCount: 0,
    submittedCount: 0,
    rejectedCount: 0,
    vatNotFiled: 0,
    form41NotFiled: 0,
  };
}
