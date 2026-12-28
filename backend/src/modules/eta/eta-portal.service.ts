import { Brackets, DeepPartial } from 'typeorm';
import dayjs from 'dayjs';
import { AppDataSource } from '../../database/data-source';
import { Company } from '../companies/company.entity';
import { Customer, CustomerType } from '../customers/customer.entity';
import { Supplier } from '../suppliers/supplier.entity';
import { Invoice, InvoiceStatus, InvoiceType } from '../invoices/invoice.entity';
import { InvoiceItem } from '../invoices/invoice-item.entity';
import { EtaPortalDocument, EtaPortalDirection } from './eta-portal-document.entity';
import { etaTokenService } from './eta-token.service';
import { EtaSyncLog, EtaSyncDirection, EtaSyncStatus } from './eta-sync-log.entity';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { HttpError } from '../../common/errors/HttpError';
import {
  EtaDocumentSummary,
  EtaSearchDocumentsResponse,
} from './eta-portal.types';
import { buildPage, PaginationQuery } from '../../common/utils/pagination';

const apiBaseUrl = (envName: 'preprod' | 'production') =>
  envName === 'production'
    ? 'https://api.invoicing.eta.gov.eg'
    : env.ETA_BASE_URL;

const repo = () => AppDataSource.getRepository(EtaPortalDocument);
const companyRepo = () => AppDataSource.getRepository(Company);
const syncLogRepo = () => AppDataSource.getRepository(EtaSyncLog);

export interface SyncOptions {
  direction: EtaPortalDirection;
  issueDateFrom: string; // YYYY-MM-DD
  issueDateTo: string; // YYYY-MM-DD
  /** Stop after this many pages (safety). */
  maxPages?: number;
  pageSize?: number;
}

export interface SyncResult {
  fetched: number;
  upserted: number;
  pages: number;
  mock: boolean;
  message?: string;
}

export interface ListQuery extends PaginationQuery {
  direction?: EtaPortalDirection;
  status?: string;
  from?: string;
  to?: string;
}

const mapToEntity = (
  d: EtaDocumentSummary,
  companyId: string,
  direction: EtaPortalDirection,
): DeepPartial<EtaPortalDocument> => ({
  companyId,
  uuid: d.uuid,
  direction,
  submissionUUID: d.submissionUUID,
  longId: d.longId,
  publicUrl: d.publicUrl,
  internalId: d.internalId,
  typeName: d.typeName,
  typeVersionName: d.typeVersionName,
  issuerId: d.issuerId,
  issuerName: d.issuerName,
  issuerType: d.issuerType,
  receiverId: d.receiverId,
  receiverName: d.receiverName,
  receiverType: d.receiverType,
  dateTimeIssued: new Date(d.dateTimeIssued),
  dateTimeReceived: d.dateTimeReceived ? new Date(d.dateTimeReceived) : undefined,
  totalSales: String(d.totalSales ?? 0),
  totalDiscount: String(d.totalDiscount ?? 0),
  netAmount: String(d.netAmount ?? 0),
  total: String(d.total ?? 0),
  status: d.status,
  documentStatusReason: d.documentStatusReason,
  rawPayload: d as unknown as Record<string, unknown>,
});

const buildMockBatch = (
  companyTaxId: string,
  direction: EtaPortalDirection,
  from: string,
  to: string,
  count: number,
): EtaDocumentSummary[] => {
  const start = dayjs(from);
  const end = dayjs(to);
  const totalDays = Math.max(1, end.diff(start, 'day'));
  const docs: EtaDocumentSummary[] = [];
  for (let i = 0; i < count; i += 1) {
    const dayOffset = Math.floor((i / count) * totalDays);
    const issued = start.add(dayOffset, 'day').hour(10 + (i % 8));
    const isSent = direction === 'Sent';
    const net = Math.round((500 + i * 137.5) * 100) / 100;
    const vat = Math.round(net * 0.14 * 100) / 100;
    const total = Math.round((net + vat) * 100) / 100;
    docs.push({
      uuid: `MOCK-${direction.toUpperCase()}-${i.toString().padStart(4, '0')}-${Date.now().toString(36)}`,
      submissionUUID: `MOCK-SUB-${i}`,
      longId: `MOCK-LONG-${i}`,
      internalId: `INV-${i.toString().padStart(5, '0')}`,
      typeName: 'I',
      typeVersionName: '1.0',
      issuerId: isSent ? companyTaxId : `EX${String(100000 + i).slice(-9)}`,
      issuerName: isSent ? 'My Company' : `Supplier ${i + 1}`,
      issuerType: 'B',
      receiverId: isSent ? `EX${String(200000 + i).slice(-9)}` : companyTaxId,
      receiverName: isSent ? `Customer ${i + 1}` : 'My Company',
      receiverType: 'B',
      dateTimeIssued: issued.toISOString(),
      dateTimeReceived: issued.add(5, 'minute').toISOString(),
      totalSales: net,
      totalDiscount: 0,
      netAmount: net,
      total,
      status: i % 11 === 0 ? 'Cancelled' : i % 7 === 0 ? 'Rejected' : 'Valid',
    });
  }
  return docs;
};

export const etaPortalService = {
  /**
   * Pull documents from the ETA portal for a given direction and date range
   * and upsert them into our local cache. If ETA credentials are missing we
   * fall back to a deterministic mock so the full flow is testable end-to-end.
   */
  async sync(companyId: string, opts: SyncOptions): Promise<SyncResult> {
    const company = await companyRepo().findOneOrFail({ where: { id: companyId } });
    const useMock = !company.etaClientId || !company.etaClientSecret;
    if (useMock && env.NODE_ENV === 'production') {
      throw HttpError.badRequest(
        'يرجى إدخال بيانات الربط مع مصلحة الضرائب (Client ID و Client Secret) في الإعدادات أولاً',
      );
    }
    const maxPages = opts.maxPages ?? 20;
    const pageSize = Math.min(100, Math.max(10, opts.pageSize ?? 50));

    const syncLog = syncLogRepo().create({
      companyId,
      direction: EtaSyncDirection.INBOUND,
      action: `portal:${opts.direction.toLowerCase()}`,
      status: EtaSyncStatus.PENDING,
      request: { ...opts },
    });
    await syncLogRepo().save(syncLog);

    let pagesFetched = 0;
    let totalFetched = 0;
    let totalUpserted = 0;
    let continuationToken: string | undefined;

    try {
      if (useMock) {
        logger.warn({ companyId }, 'ETA portal sync running in MOCK mode');
        const batch = buildMockBatch(
          company.taxRegistrationNumber,
          opts.direction,
          opts.issueDateFrom,
          opts.issueDateTo,
          25,
        );
        totalFetched = batch.length;
        totalUpserted = await upsertBatch(batch, companyId, opts.direction);
        pagesFetched = 1;
      } else {
        const token = await etaTokenService.getToken(companyId, {
          clientId: company.etaClientId!,
          clientSecret: company.etaClientSecret!,
          environment: company.etaEnvironment,
        });

        while (pagesFetched < maxPages) {
          const url = new URL(`${apiBaseUrl(company.etaEnvironment)}/api/v1.0/documents/search`);
          url.searchParams.set('pageSize', String(pageSize));
          url.searchParams.set('submissionDateFrom', `${opts.issueDateFrom}T00:00:00Z`);
          url.searchParams.set('submissionDateTo', `${opts.issueDateTo}T23:59:59Z`);
          url.searchParams.set('direction', opts.direction);
          if (continuationToken) {
            url.searchParams.set('continuationToken', continuationToken);
          }

          const res = await fetch(url.toString(), {
            headers: { Authorization: `Bearer ${token}` },
          });

          if (!res.ok) {
            throw new Error(`ETA search failed: ${res.status} ${await res.text()}`);
          }
          const json = (await res.json()) as EtaSearchDocumentsResponse;
          const batch = json.result ?? [];
          totalFetched += batch.length;
          totalUpserted += await upsertBatch(batch, companyId, opts.direction);
          pagesFetched += 1;

          continuationToken = json.metadata?.continuationToken;
          if (
            !continuationToken ||
            continuationToken.trim().toLowerCase() === 'endofresultset' ||
            batch.length === 0
          ) {
            break;
          }
        }
      }

      syncLog.status = EtaSyncStatus.SUCCESS;
      syncLog.response = {
        fetched: totalFetched,
        upserted: totalUpserted,
        pages: pagesFetched,
        mock: useMock,
      };
      await syncLogRepo().save(syncLog);

      return {
        fetched: totalFetched,
        upserted: totalUpserted,
        pages: pagesFetched,
        mock: useMock,
        message: useMock ? 'Synced from mock data — set ETA credentials to pull live.' : undefined,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ err, companyId }, 'ETA portal sync failed');
      syncLog.status = EtaSyncStatus.FAILED;
      syncLog.errorMessage = msg;
      await syncLogRepo().save(syncLog);
      throw HttpError.badRequest(`ETA sync failed: ${msg}`);
    }
  },

  async list(companyId: string, q: ListQuery) {
    const qb = repo()
      .createQueryBuilder('d')
      .where('d.companyId = :companyId', { companyId });

    if (q.direction) qb.andWhere('d.direction = :direction', { direction: q.direction });
    if (q.status) qb.andWhere('d.status = :status', { status: q.status });
    if (q.from) qb.andWhere('d.dateTimeIssued >= :from', { from: `${q.from} 00:00:00` });
    if (q.to) qb.andWhere('d.dateTimeIssued <= :to', { to: `${q.to} 23:59:59` });

    if (q.search) {
      qb.andWhere(
        new Brackets((b) => {
          b.where('d.internalId LIKE :s', { s: `%${q.search}%` })
            .orWhere('d.uuid LIKE :s', { s: `%${q.search}%` })
            .orWhere('d.issuerName LIKE :s', { s: `%${q.search}%` })
            .orWhere('d.receiverName LIKE :s', { s: `%${q.search}%` });
        }),
      );
    }

    const allowed = ['dateTimeIssued', 'total', 'createdAt', 'internalId', 'status'];
    const sortBy = allowed.includes(q.sortBy ?? '') ? q.sortBy! : 'dateTimeIssued';
    qb.orderBy(`d.${sortBy}`, q.sortDir);

    const [items, total] = await qb
      .skip((q.page - 1) * q.limit)
      .take(q.limit)
      .getManyAndCount();

    return buildPage(items, total, q);
  },

  async getOne(companyId: string, uuid: string) {
    const doc = await repo().findOne({ where: { companyId, uuid } });
    if (!doc) throw HttpError.notFound('Document not found');
    return doc;
  },

  async summary(companyId: string, from: string, to: string) {
    const rows = await repo()
      .createQueryBuilder('d')
      .select('d.direction', 'direction')
      .addSelect('d.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(d.total), 0)', 'totalAmount')
      .where('d.companyId = :companyId', { companyId })
      .andWhere('d.dateTimeIssued BETWEEN :from AND :to', {
        from: `${from} 00:00:00`,
        to: `${to} 23:59:59`,
      })
      .groupBy('d.direction')
      .addGroupBy('d.status')
      .getRawMany<{ direction: string; status: string; count: string; totalAmount: string }>();

    return rows.map((r) => ({
      direction: r.direction,
      status: r.status,
      count: Number(r.count),
      totalAmount: Number(r.totalAmount),
    }));
  },

  /**
   * Smart incremental sync: finds the latest synced invoice date (with a 2-day
   * overlap to catch status updates) or defaults to the last 30 days, and syncs
   * both Sent and Received documents up to today.
   */
  async smartSync(companyId: string) {
    const latest = await repo().findOne({
      where: { companyId },
      order: { dateTimeIssued: 'DESC' },
    });

    const today = dayjs().format('YYYY-MM-DD');
    const fromDate = latest
      ? dayjs(latest.dateTimeIssued).subtract(2, 'day').format('YYYY-MM-DD')
      : dayjs().subtract(30, 'day').format('YYYY-MM-DD');

    const [sent, received] = await Promise.all([
      this.sync(companyId, {
        direction: 'Sent',
        issueDateFrom: fromDate,
        issueDateTo: today,
      }),
      this.sync(companyId, {
        direction: 'Received',
        issueDateFrom: fromDate,
        issueDateTo: today,
      }),
    ]);

    return {
      fromDate,
      toDate: today,
      sentFetched: sent.fetched,
      receivedFetched: received.fetched,
      totalUpserted: sent.upserted + received.upserted,
      mock: sent.mock || received.mock,
    };
  },

  /**
   * Background smart sync for all companies that have ETA credentials configured.
   */
  async smartSyncAllCompanies() {
    const companies = await companyRepo()
      .createQueryBuilder('c')
      .where('c.etaClientId IS NOT NULL')
      .andWhere("c.etaClientId != ''")
      .andWhere('c.etaClientSecret IS NOT NULL')
      .andWhere("c.etaClientSecret != ''")
      .getMany();

    let syncedCompanies = 0;
    for (const c of companies) {
      try {
        await this.smartSync(c.id);
        syncedCompanies += 1;
      } catch (err) {
        logger.warn({ companyId: c.id, err }, 'Background smartSync failed for company');
      }
    }
    return { totalCompanies: companies.length, syncedCompanies };
  },
};

async function upsertBatch(
  batch: EtaDocumentSummary[],
  companyId: string,
  direction: EtaPortalDirection,
): Promise<number> {
  if (batch.length === 0) return 0;
  const rows = batch.map((d) => mapToEntity(d, companyId, direction));
  // ON DUPLICATE KEY UPDATE on (companyId, uuid).
  // Cast to `any` because TypeORM's QueryDeepPartialEntity insists relations
  // be referenced as IDs or nested partials, while we only ever set the FK
  // column (`companyId`) — never the `company` relation object.
  const result = await repo()
    .createQueryBuilder()
    .insert()
    .into(EtaPortalDocument)
    .values(rows as any)
    .orUpdate(
      [
        'status',
        'documentStatusReason',
        'totalSales',
        'totalDiscount',
        'netAmount',
        'total',
        'rawPayload',
        'dateTimeReceived',
        'longId',
        'publicUrl',
      ],
      ['companyId', 'uuid'],
    )
    .execute();

  await syncToLocalLedgers(batch, companyId, direction).catch((err) =>
    logger.warn({ companyId, err }, 'Failed to mirror ETA portal batch to local ledgers'),
  );

  return result.identifiers.length || batch.length;
}

const mapEtaPortalStatus = (s: EtaDocumentSummary['status']): InvoiceStatus => {
  if (s === 'Valid') return InvoiceStatus.ACCEPTED;
  if (s === 'Rejected' || s === 'Invalid') return InvoiceStatus.REJECTED;
  if (s === 'Cancelled') return InvoiceStatus.CANCELLED;
  return InvoiceStatus.SUBMITTED;
};

const mapEtaPortalType = (t?: string): InvoiceType => {
  const low = (t || '').toLowerCase();
  if (low === 'r' || low === 'receipt') return InvoiceType.RECEIPT;
  if (low === 'c' || low === 'credit') return InvoiceType.CREDIT_NOTE;
  if (low === 'd' || low === 'debit') return InvoiceType.DEBIT_NOTE;
  return InvoiceType.INVOICE;
};

export async function fetchFullEtaDocument(
  company: Company,
  uuid: string,
): Promise<Record<string, unknown> | null> {
  if (!company.etaClientId || !company.etaClientSecret) return null;
  try {
    const token = await etaTokenService.getToken(company.id, {
      clientId: company.etaClientId,
      clientSecret: company.etaClientSecret,
      environment: company.etaEnvironment,
    });
    const base = apiBaseUrl(company.etaEnvironment);

    let parsedDoc: Record<string, unknown> | null = null;

    // 1. Try /details first (includes itemPrimaryName, unitTypeName, issuer/receiver addresses, activity code)
    const detailsRes = await fetch(`${base}/api/v1.0/documents/${uuid}/details`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (detailsRes.ok) {
      const detailsJson = (await detailsRes.json()) as Record<string, unknown>;
      const rawDoc = detailsJson.document ?? detailsJson;
      const docObj =
        typeof rawDoc === 'string' ? JSON.parse(rawDoc) : (rawDoc as Record<string, unknown>);
      if (docObj && (Array.isArray((docObj as any).invoiceLines) || (docObj as any).issuer)) {
        parsedDoc = { ...detailsJson, ...docObj };
      }
    }

    // 2. Fallback to /raw if /details did not return invoiceLines
    if (!parsedDoc || !Array.isArray((parsedDoc as any).invoiceLines)) {
      const rawRes = await fetch(`${base}/api/v1.0/documents/${uuid}/raw`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (rawRes.ok) {
        const rawJson = (await rawRes.json()) as Record<string, unknown>;
        const rawDoc = rawJson.document ?? rawJson;
        const docObj =
          typeof rawDoc === 'string' ? JSON.parse(rawDoc) : (rawDoc as Record<string, unknown>);
        parsedDoc = { ...(parsedDoc ?? {}), ...rawJson, ...docObj };
      }
    }

    if (parsedDoc) {
      await AppDataSource.getRepository(EtaPortalDocument)
        .createQueryBuilder()
        .update(EtaPortalDocument)
        .set({ rawPayload: { document: parsedDoc } as any })
        .where('companyId = :companyId AND uuid = :uuid', {
          companyId: company.id,
          uuid,
        })
        .execute();
    }

    return parsedDoc;
  } catch {
    return null;
  }
}

async function fetchEtaRawLines(company: Company, uuid: string): Promise<any[]> {
  const doc = await fetchFullEtaDocument(company, uuid);
  return Array.isArray((doc as any)?.invoiceLines) ? (doc as any).invoiceLines : [];
}

async function syncToLocalLedgers(
  batch: EtaDocumentSummary[],
  companyId: string,
  direction: EtaPortalDirection,
) {
  const customerRepo = AppDataSource.getRepository(Customer);
  const supplierRepo = AppDataSource.getRepository(Supplier);
  const invoiceRepo = AppDataSource.getRepository(Invoice);
  const itemRepo = AppDataSource.getRepository(InvoiceItem);
  const company = await companyRepo().findOne({ where: { id: companyId } });

  for (const d of batch) {
    if (direction === 'Received') {
      const supName = (d.issuerName || '').trim();
      if (!supName) continue;
      let sup: Supplier | null = null;
      if (d.issuerId) {
        sup = await supplierRepo.findOne({
          where: { companyId, taxRegistrationNumber: d.issuerId },
        });
      }
      if (!sup) {
        sup = await supplierRepo.findOne({ where: { companyId, name: supName } });
      }
      if (!sup) {
        await supplierRepo.save(
          supplierRepo.create({
            companyId,
            name: supName,
            taxRegistrationNumber: d.issuerId || null,
            country: 'EG',
            category: 'ETA Portal',
          }),
        );
      }
      if (company) {
        await fetchFullEtaDocument(company, d.uuid);
      }
      continue;
    }

    // Sent -> Customer + Invoice/Receipt
    const custName = (d.receiverName || 'عميل بوابة الضرائب').trim();
    let customer: Customer | null = null;
    if (d.receiverId) {
      customer = await customerRepo.findOne({
        where: { companyId, taxRegistrationNumber: d.receiverId },
      });
    }
    if (!customer) {
      customer = await customerRepo.findOne({ where: { companyId, name: custName } });
    }
    if (!customer) {
      const rType =
        d.receiverType === 'B'
          ? CustomerType.BUSINESS
          : d.receiverType === 'F'
            ? CustomerType.FOREIGNER
            : CustomerType.PERSON;
      customer = await customerRepo.save(
        customerRepo.create({
          companyId,
          name: custName,
          type: rType,
          taxRegistrationNumber: d.receiverId || undefined,
          country: 'EG',
        }),
      );
    }

    const existingInv = await invoiceRepo.findOne({
      where: { companyId, etaUuid: d.uuid },
    });
    const status = mapEtaPortalStatus(d.status);
    const totalTax = Math.max(0, Math.round((Number(d.total) - Number(d.netAmount)) * 100) / 100);

    let savedInv: Invoice;
    if (existingInv) {
      existingInv.status = status;
      existingInv.etaLongId = d.longId || existingInv.etaLongId;
      existingInv.etaSubmissionId = d.submissionUUID || existingInv.etaSubmissionId;
      savedInv = await invoiceRepo.save(existingInv);
    } else {
      const baseNum = (d.internalId || `ETA-${d.uuid.slice(0, 8)}`).slice(0, 50);
      const numConflict = await invoiceRepo.findOne({
        where: { companyId, invoiceNumber: baseNum },
      });
      const invoiceNumber = numConflict
        ? `${baseNum}-${d.uuid.slice(0, 6)}`.slice(0, 60)
        : baseNum;

      savedInv = await invoiceRepo.save(
        invoiceRepo.create({
          companyId,
          customerId: customer.id,
          invoiceNumber,
          type: mapEtaPortalType(d.typeName),
          status,
          issueDate: dayjs(d.dateTimeIssued).format('YYYY-MM-DD'),
          currency: 'EGP',
          subtotal: Number(d.netAmount ?? 0),
          totalDiscount: Number(d.totalDiscount ?? 0),
          totalTax,
          total: Number(d.total ?? 0),
          etaUuid: d.uuid,
          etaLongId: d.longId,
          etaSubmissionId: d.submissionUUID,
          etaInternalId: d.internalId,
          etaSubmittedAt: d.dateTimeReceived ? new Date(d.dateTimeReceived) : new Date(d.dateTimeIssued),
        }),
      );
    }

    const existingItemCount = await itemRepo.count({ where: { invoiceId: savedInv.id } });
    if (existingItemCount === 0 && company) {
      const rawLines = await fetchEtaRawLines(company, d.uuid);
      if (rawLines.length > 0) {
        const itemsToSave = rawLines.map((ln: any) => {
          const vatItem = Array.isArray(ln.taxableItems)
            ? ln.taxableItems.find((t: any) => t.taxType === 'T1') ?? ln.taxableItems[0]
            : null;
          return itemRepo.create({
            invoiceId: savedInv.id,
            description: String(ln.description || 'بند فاتورة').slice(0, 255),
            etaItemCode: ln.itemCode ? String(ln.itemCode).slice(0, 100) : undefined,
            etaCodeType: ln.itemType === 'EGS' ? 'EGS' : 'GS1',
            unitType: String(ln.unitType || 'EA').slice(0, 20),
            quantity: Number(ln.quantity ?? 1),
            unitPrice: Number(ln.unitValue?.amountEGP ?? ln.unitValue?.amountSold ?? 0),
            discount: Number(ln.discount?.amount ?? 0),
            taxRate: Number(vatItem?.rate ?? 14),
            taxAmount: Number(vatItem?.amount ?? 0),
            lineTotal: Number(ln.total ?? 0),
          });
        });
        await itemRepo.save(itemsToSave);
      } else {
        await itemRepo.save(
          itemRepo.create({
            invoiceId: savedInv.id,
            description: `إجمالي بنود الفاتورة ${savedInv.invoiceNumber}`,
            etaCodeType: 'GS1',
            unitType: 'EA',
            quantity: 1,
            unitPrice: Number(savedInv.subtotal ?? 0),
            discount: Number(savedInv.totalDiscount ?? 0),
            taxRate: 14,
            taxAmount: Number(savedInv.totalTax ?? 0),
            lineTotal: Number(savedInv.total ?? 0),
          }),
        );
      }
    }
  }
}
