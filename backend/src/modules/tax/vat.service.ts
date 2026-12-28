import dayjs from 'dayjs';
import { AppDataSource } from '../../database/data-source';
import { HttpError } from '../../common/errors/HttpError';
import { Invoice, InvoiceStatus } from '../invoices/invoice.entity';
import { Company } from '../companies/company.entity';
import { EtaPortalDocument } from '../eta/eta-portal-document.entity';
import { VatReturn } from './vat-return.entity';
import { VatPurchaseManual } from './vat-purchase-manual.entity';
import { TaxFilingStatus } from './tax.utils';

const vatRepo = () => AppDataSource.getRepository(VatReturn);
const purchaseRepo = () => AppDataSource.getRepository(VatPurchaseManual);

async function syncSalesTotals(companyId: string, year: number, month: number) {
  const start = dayjs(`${year}-${month}-01`).startOf('month').format('YYYY-MM-DD');
  const end = dayjs(`${year}-${month}-01`).endOf('month').format('YYYY-MM-DD');

  const company = await AppDataSource.getRepository(Company).findOne({
    where: { id: companyId },
    select: ['id', 'operatingMode'],
  });
  const isEtaMode = (company?.operatingMode ?? 'eta') === 'eta';

  const invQb = AppDataSource.getRepository(Invoice)
    .createQueryBuilder('i')
    .select(
      "COALESCE(SUM(CASE WHEN i.type = 'c' THEN -COALESCE((SELECT SUM(it.taxAmount) FROM invoice_items it WHERE it.invoiceId = i.id AND it.taxType <> 'T4' AND it.deleted_at IS NULL), 0) ELSE COALESCE((SELECT SUM(it.taxAmount) FROM invoice_items it WHERE it.invoiceId = i.id AND it.taxType <> 'T4' AND it.deleted_at IS NULL), 0) END), 0)",
      'outputVat',
    )
    .addSelect(
      "COALESCE(SUM(CASE WHEN i.type = 'c' THEN -i.total ELSE i.total END), 0)",
      'salesTotal',
    )
    .where('i.companyId = :companyId', { companyId })
    .andWhere('i.issueDate BETWEEN :start AND :end', { start, end })
    .andWhere('i.status IN (:...statuses)', {
      statuses: isEtaMode
        ? [InvoiceStatus.ACCEPTED, InvoiceStatus.PAID]
        : [InvoiceStatus.ACCEPTED, InvoiceStatus.PAID, InvoiceStatus.SUBMITTED],
    });

  // In ETA mode, exclude local Standalone invoices that were never submitted to ETA.
  if (isEtaMode) {
    invQb.andWhere('i.etaUuid IS NOT NULL');
  }

  const [agg, portalAgg] = await Promise.all([
    invQb.getRawOne<{ outputVat: string; salesTotal: string }>(),
    AppDataSource.getRepository(EtaPortalDocument)
      .createQueryBuilder('p')
      .select(
        "COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.typeName, '')) = 'c' THEN -GREATEST(p.total - p.netAmount, 0) ELSE GREATEST(p.total - p.netAmount, 0) END), 0)",
        'outputVat',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.typeName, '')) = 'c' THEN -p.total ELSE p.total END), 0)",
        'salesTotal',
      )
      .where('p.companyId = :companyId', { companyId })
      .andWhere("p.direction = 'Sent'")
      .andWhere("p.status = 'Valid'")
      .andWhere('DATE(p.dateTimeIssued) BETWEEN :start AND :end', { start, end })
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM invoices inv WHERE inv.companyId = p.companyId AND inv.etaUuid = p.uuid AND inv.deleted_at IS NULL)',
      )
      .getRawOne<{ outputVat: string; salesTotal: string }>(),
  ]);

  return {
    outputVat: Number(agg?.outputVat ?? 0) + Number(portalAgg?.outputVat ?? 0),
    salesTotal: Number(agg?.salesTotal ?? 0) + Number(portalAgg?.salesTotal ?? 0),
  };
}

async function syncInputVat(vatReturnId: string, companyId: string, year: number, month: number) {
  const start = dayjs(`${year}-${month}-01`).startOf('month').format('YYYY-MM-DD');
  const end = dayjs(`${year}-${month}-01`).endOf('month').format('YYYY-MM-DD');
  const [agg, portalAgg] = await Promise.all([
    purchaseRepo()
      .createQueryBuilder('p')
      .select('COALESCE(SUM(p.vatAmount), 0)', 'inputVat')
      .where('p.companyId = :companyId', { companyId })
      .andWhere('p.vatReturnId = :vatReturnId', { vatReturnId })
      .andWhere('p.excludedFromVat = :excluded', { excluded: false })
      .getRawOne<{ inputVat: string }>(),
    AppDataSource.getRepository(EtaPortalDocument)
      .createQueryBuilder('p')
      .select(
        "COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.typeName, '')) = 'c' THEN -GREATEST(p.total - p.netAmount, 0) ELSE GREATEST(p.total - p.netAmount, 0) END), 0)",
        'inputVat',
      )
      .where('p.companyId = :companyId', { companyId })
      .andWhere("p.direction = 'Received'")
      .andWhere("p.status = 'Valid'")
      .andWhere('p.excludedFromVat = :excluded', { excluded: false })
      .andWhere('DATE(p.dateTimeIssued) BETWEEN :start AND :end', { start, end })
      .getRawOne<{ inputVat: string }>(),
  ]);
  return Number(agg?.inputVat ?? 0) + Number(portalAgg?.inputVat ?? 0);
}

async function getOrCreateReturn(companyId: string, year: number, month: number) {
  let row = await vatRepo().findOne({ where: { companyId, year, month } });
  if (!row) {
    row = await vatRepo().save(vatRepo().create({ companyId, year, month }));
  }

  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevReturn = await vatRepo().findOne({
    where: { companyId, year: prevYear, month: prevMonth },
    select: ['id', 'creditBalance'],
  });
  const carriedForward = Number(prevReturn?.creditBalance ?? 0);

  const sales = await syncSalesTotals(companyId, year, month);
  row.outputVat = sales.outputVat;
  row.salesTotal = sales.salesTotal;
  row.inputVat = await syncInputVat(row.id, companyId, year, month);
  row.carriedForwardCredit = carriedForward;

  const balance = row.outputVat - row.inputVat - carriedForward;
  if (balance >= 0) {
    row.netVat = balance;
    row.creditBalance = 0;
  } else {
    row.netVat = 0;
    row.creditBalance = Math.abs(balance);
  }
  await vatRepo().save(row);
  return row;
}

export const vatService = {
  async getReturn(companyId: string, year: number, month: number) {
    const vatReturn = await getOrCreateReturn(companyId, year, month);
    const purchases = await purchaseRepo().find({
      where: { companyId, vatReturnId: vatReturn.id },
      order: { invoiceDate: 'DESC', createdAt: 'DESC' },
    });
    return {
      return: vatReturn,
      purchases,
      summary: {
        outputVat: Number(vatReturn.outputVat),
        inputVat: Number(vatReturn.inputVat),
        carriedForwardCredit: Number(vatReturn.carriedForwardCredit ?? 0),
        creditBalance: Number(vatReturn.creditBalance ?? 0),
        netVat: Number(vatReturn.netVat),
        salesTotal: Number(vatReturn.salesTotal),
        purchasesCount: purchases.length,
      },
    };
  },

  async toggleExcludePurchase(companyId: string, id: string) {
    const row = await purchaseRepo().findOne({ where: { id, companyId } });
    if (!row) throw HttpError.notFound('سجل المشتريات غير موجود');
    row.excludedFromVat = !row.excludedFromVat;
    await purchaseRepo().save(row);
    const vatReturn = await vatRepo().findOne({ where: { id: row.vatReturnId, companyId } });
    if (vatReturn) {
      await getOrCreateReturn(companyId, vatReturn.year, vatReturn.month);
    }
    return row;
  },

  async toggleExcludePortalPurchase(companyId: string, portalDocId: string) {
    const repo = AppDataSource.getRepository(EtaPortalDocument);
    const doc = await repo.findOne({ where: { id: portalDocId, companyId } });
    if (!doc) throw HttpError.notFound('مستند بوابة الضرائب غير موجود');
    doc.excludedFromVat = !doc.excludedFromVat;
    await repo.save(doc);
    return doc;
  },

  async createPurchase(
    companyId: string,
    body: {
      year: number;
      month: number;
      supplierName: string;
      supplierTaxId?: string;
      invoiceNumber?: string;
      invoiceDate?: string;
      netAmount: number;
      vatAmount: number;
      grossAmount?: number;
      notes?: string;
    },
  ) {
    const vatReturn = await getOrCreateReturn(companyId, body.year, body.month);
    if (vatReturn.status === TaxFilingStatus.FILED) {
      throw HttpError.badRequest('لا يمكن تعديل إقرار تم تقديمه');
    }
    const gross =
      body.grossAmount ?? Math.round((body.netAmount + body.vatAmount) * 100) / 100;
    const purchase = await purchaseRepo().save(
      purchaseRepo().create({
        companyId,
        vatReturnId: vatReturn.id,
        supplierName: body.supplierName,
        supplierTaxId: body.supplierTaxId ?? null,
        invoiceNumber: body.invoiceNumber ?? null,
        invoiceDate: body.invoiceDate ?? null,
        netAmount: body.netAmount,
        vatAmount: body.vatAmount,
        grossAmount: gross,
        notes: body.notes ?? null,
      }),
    );
    await getOrCreateReturn(companyId, body.year, body.month);
    return purchase;
  },

  async updatePurchase(
    companyId: string,
    id: string,
    body: Partial<{
      supplierName: string;
      supplierTaxId?: string;
      invoiceNumber?: string;
      invoiceDate?: string;
      netAmount: number;
      vatAmount: number;
      grossAmount?: number;
      notes?: string;
    }>,
  ) {
    const purchase = await purchaseRepo().findOne({ where: { id, companyId } });
    if (!purchase) throw HttpError.notFound('سجل المشتريات غير موجود');
    const vatReturn = await vatRepo().findOne({
      where: { id: purchase.vatReturnId, companyId },
    });
    if (!vatReturn) throw HttpError.notFound('إقرار ضريبة القيمة المضافة غير موجود');
    if (vatReturn.status === TaxFilingStatus.FILED) {
      throw HttpError.badRequest('لا يمكن تعديل إقرار تم تقديمه');
    }
    Object.assign(purchase, body);
    if (body.netAmount != null || body.vatAmount != null) {
      purchase.grossAmount =
        body.grossAmount ??
        Math.round((Number(purchase.netAmount) + Number(purchase.vatAmount)) * 100) / 100;
    }
    await purchaseRepo().save(purchase);
    await getOrCreateReturn(companyId, vatReturn.year, vatReturn.month);
    return purchase;
  },

  async deletePurchase(companyId: string, id: string) {
    const purchase = await purchaseRepo().findOne({ where: { id, companyId } });
    if (!purchase) throw HttpError.notFound('سجل المشتريات غير موجود');
    const vatReturn = await vatRepo().findOne({
      where: { id: purchase.vatReturnId, companyId },
    });
    if (vatReturn?.status === TaxFilingStatus.FILED) {
      throw HttpError.badRequest('لا يمكن تعديل إقرار تم تقديمه');
    }
    await purchaseRepo().softRemove(purchase);
    if (vatReturn) await getOrCreateReturn(companyId, vatReturn.year, vatReturn.month);
    return { ok: true };
  },

  async updateStatus(
    companyId: string,
    year: number,
    month: number,
    status: TaxFilingStatus,
  ) {
    const row = await getOrCreateReturn(companyId, year, month);
    row.status = status;
    if (status === TaxFilingStatus.FILED) row.filedAt = new Date();
    return vatRepo().save(row);
  },

  async markFiled(companyId: string, year: number, month: number) {
    return this.updateStatus(companyId, year, month, TaxFilingStatus.FILED);
  },
};
