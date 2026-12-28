import ExcelJS from 'exceljs';
import dayjs from 'dayjs';
import { AppDataSource } from '../../database/data-source';
import { Company } from '../companies/company.entity';
import { EtaPortalDocument } from './eta-portal-document.entity';
import { fetchFullEtaDocument } from './eta-portal.service';

export interface EtaPortalExportOptions {
  reportType: 'all' | 'sales' | 'purchases';
  from?: string;
  to?: string;
  negativeCreditNotes: boolean;
  ignoreInvalid: boolean;
  sortDir: 'ASC' | 'DESC';
  includeItemsSheet: boolean;
}

const FILL_VALID: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFC6EFCE' },
};
const FILL_CREDIT: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFD9E1F2' },
};
const FILL_INVALID: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFC7CE' },
};
const FILL_HEADER: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E3A8A' },
};

function formatEtaAddress(addr: any): string {
  if (!addr || typeof addr !== 'object') return '';
  return [
    addr.buildingNumber,
    addr.street,
    addr.regionCity,
    addr.governate,
    addr.country,
  ]
    .filter((v) => v && String(v).trim() && String(v) !== 'N/A')
    .join(' ');
}

function docTypeLabel(typeName?: string | null): { label: string; isCredit: boolean } {
  const t = (typeName ?? 'i').toLowerCase();
  if (t === 'c' || t === 'credit') return { label: 'اشعار دائن', isCredit: true };
  if (t === 'd' || t === 'debit') return { label: 'اشعار مدين', isCredit: false };
  if (t === 'r' || t === 'receipt') return { label: 'إيصال', isCredit: false };
  return { label: 'فاتورة', isCredit: false };
}

function formatCairoDate(d?: Date | string | null): string {
  if (!d) return '';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}

function resolveDisplayStatus(doc: EtaPortalDocument, innerDoc: Record<string, any>): string {
  if (doc.status === 'Valid') {
    if (innerDoc.cancelRequestDate && !innerDoc.declineCancelRequestDate) {
      return 'Cancellation Requested';
    }
    if (innerDoc.rejectRequestDate && !innerDoc.declineRejectRequestDate) {
      return 'Rejection Requested';
    }
  }
  return doc.status;
}

function pickRowFill(displayStatus: string, isCredit: boolean): ExcelJS.Fill {
  if (
    displayStatus === 'Rejected' ||
    displayStatus === 'Invalid' ||
    displayStatus === 'Cancelled' ||
    displayStatus === 'Cancellation Requested' ||
    displayStatus === 'Rejection Requested'
  ) {
    return FILL_INVALID;
  }
  if (isCredit) return FILL_CREDIT;
  return FILL_VALID;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function styleRowCells(row: ExcelJS.Row, colCount: number, fill: ExcelJS.Fill) {
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.fill = fill;
    cell.border = THIN_BORDER;
  }
}

function parseInnerDoc(rawPayload: unknown): Record<string, any> {
  if (!rawPayload || typeof rawPayload !== 'object') return {};
  const raw = rawPayload as Record<string, any>;
  if (typeof raw.document === 'string') {
    try {
      return JSON.parse(raw.document);
    } catch {
      return raw;
    }
  }
  if (raw.document && typeof raw.document === 'object') {
    return raw.document as Record<string, any>;
  }
  return raw;
}

function hasFullEtaDetails(doc: EtaPortalDocument): boolean {
  const inner = parseInnerDoc(doc.rawPayload);
  return Array.isArray(inner.invoiceLines) && Boolean(inner.taxpayerActivityCode || inner.issuer?.address);
}

export const etaPortalExcelService = {
  async generateWorkbook(companyId: string, opts: EtaPortalExportOptions): Promise<Buffer> {
    const qb = AppDataSource.getRepository(EtaPortalDocument)
      .createQueryBuilder('d')
      .where('d.companyId = :companyId', { companyId });

    if (opts.reportType === 'sales') {
      qb.andWhere("d.direction = 'Sent'");
    } else if (opts.reportType === 'purchases') {
      qb.andWhere("d.direction = 'Received'");
    }

    if (opts.ignoreInvalid) {
      qb.andWhere("d.status IN ('Valid', 'Submitted')");
    }
    if (opts.from) {
      qb.andWhere('DATE(d.dateTimeIssued) >= :from', { from: opts.from });
    }
    if (opts.to) {
      qb.andWhere('DATE(d.dateTimeIssued) <= :to', { to: opts.to });
    }

    qb.orderBy('d.dateTimeIssued', opts.sortDir === 'ASC' ? 'ASC' : 'DESC');

    const docs = await qb.getMany();

    // Enrich any cached portal documents that lack full ETA details (addresses, activity code, lines, T4)
    const missing = docs.filter((d) => !hasFullEtaDetails(d));
    if (missing.length > 0) {
      const company = await AppDataSource.getRepository(Company).findOne({
        where: { id: companyId },
      });
      if (company?.etaClientId && company?.etaClientSecret) {
        for (let i = 0; i < missing.length; i += 5) {
          const chunk = missing.slice(i, i + 5);
          await Promise.all(
            chunk.map(async (d) => {
              const full = await fetchFullEtaDocument(company, d.uuid);
              if (full) {
                d.rawPayload = { document: full };
              }
            }),
          );
        }
      }
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Fawtarak';
    wb.created = new Date();

    const summarySheet = wb.addWorksheet('جميع الفواتير', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    });

    summarySheet.columns = [
      { header: 'مسلسل', key: 'serial', width: 8 },
      { header: 'تفاصيل', key: 'details', width: 10 },
      { header: 'نوع المستند', key: 'docType', width: 14 },
      { header: 'الحالة', key: 'status', width: 14 },
      { header: 'تاريخ الإصدار', key: 'issueDate', width: 14 },
      { header: 'تاريخ التقديم', key: 'receivedDate', width: 14 },
      { header: 'عملة الفاتورة', key: 'currency', width: 12 },
      { header: 'إجمالى المبيعات', key: 'totalSales', width: 16 },
      { header: 'قيمة الفاتورة', key: 'netAmount', width: 16 },
      { header: 'ضريبة القيمة المضافة', key: 'vatAmount', width: 18 },
      { header: 'T1%', key: 't1Rate', width: 8 },
      { header: 'الخصم تحت حساب الضريبة', key: 'whtAmount', width: 20 },
      { header: 'T4%', key: 't4Rate', width: 8 },
      { header: 'إجمالى الفاتورة', key: 'total', width: 16 },
      { header: 'الرقم الداخلى', key: 'internalId', width: 22 },
      { header: 'الرقم الإلكترونى', key: 'uuid', width: 30 },
      { header: 'الرقم الضريبى للبائع', key: 'issuerId', width: 18 },
      { header: 'إسم البائع', key: 'issuerName', width: 28 },
      { header: 'عنوان البائع', key: 'issuerAddress', width: 34 },
      { header: 'كود النشاط', key: 'activityCode', width: 12 },
      { header: 'الرقم الضريبى للمشترى', key: 'receiverId', width: 18 },
      { header: 'إسم المشترى', key: 'receiverName', width: 28 },
      { header: 'عنوان المشترى', key: 'receiverAddress', width: 34 },
    ];

    summarySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    summarySheet.getRow(1).fill = FILL_HEADER;
    summarySheet.autoFilter = { from: 'A1', to: 'W1' };

    let itemsSheet: ExcelJS.Worksheet | null = null;
    if (opts.includeItemsSheet) {
      itemsSheet = wb.addWorksheet('بيانات الفواتير', {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
      });
      itemsSheet.columns = [
        { header: 'نوع المستند', key: 'docType', width: 14 },
        { header: 'الحالة', key: 'status', width: 14 },
        { header: 'رقم الفاتورة', key: 'internalId', width: 22 },
        { header: 'تاريخ الإصدار', key: 'issueDate', width: 14 },
        { header: 'تاريخ التقديم', key: 'receivedDate', width: 14 },
        { header: 'كود الصنف', key: 'itemCode', width: 22 },
        { header: 'الكود الداخلى', key: 'itemInternalCode', width: 16 },
        { header: 'إسم الكود', key: 'itemName', width: 24 },
        { header: 'الوصف', key: 'description', width: 32 },
        { header: 'كود الوحدة', key: 'unitType', width: 12 },
        { header: 'إسم الوحدة', key: 'unitName', width: 18 },
        { header: 'السعر', key: 'unitPrice', width: 14 },
        { header: 'الكمية', key: 'quantity', width: 12 },
        { header: 'المبيعات', key: 'salesTotal', width: 16 },
        { header: 'القيمة', key: 'netTotal', width: 16 },
        { header: 'ضريبة القيمة المضافة', key: 'vatAmount', width: 18 },
        { header: 'T1%', key: 't1Rate', width: 8 },
        { header: 'الخصم تحت حساب الضريبة', key: 'whtAmount', width: 20 },
        { header: 'T4%', key: 't4Rate', width: 8 },
        { header: 'الإجمالى', key: 'total', width: 16 },
        { header: 'الرقم الضريبى للبائع', key: 'issuerId', width: 18 },
        { header: 'إسم البائع', key: 'issuerName', width: 28 },
        { header: 'عنوان البائع', key: 'issuerAddress', width: 34 },
        { header: 'كود النشاط', key: 'activityCode', width: 12 },
        { header: 'الرقم الضريبى للمشترى', key: 'receiverId', width: 18 },
        { header: 'إسم المشترى', key: 'receiverName', width: 28 },
        { header: 'عنوان المشترى', key: 'receiverAddress', width: 34 },
        { header: 'الرقم الإلكترونى', key: 'uuid', width: 30 },
      ];
      itemsSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      itemsSheet.getRow(1).fill = FILL_HEADER;
      itemsSheet.autoFilter = { from: 'A1', to: 'AB1' };
    }

    docs.forEach((doc, idx) => {
      const raw: any = doc.rawPayload ?? {};
      const innerDoc: any = parseInnerDoc(raw);
      const { label: typeLabel, isCredit } = docTypeLabel(doc.typeName);
      const sign = isCredit && opts.negativeCreditNotes ? -1 : 1;
      const displayStatus = resolveDisplayStatus(doc, innerDoc);
      const fill = pickRowFill(displayStatus, isCredit);

      const issueDate = formatCairoDate(doc.dateTimeIssued);
      const receivedDate = formatCairoDate(doc.dateTimeReceived ?? doc.dateTimeIssued);

      const totalSales = Number(doc.totalSales ?? 0) * sign;
      const netAmount = Number(doc.netAmount ?? 0) * sign;
      const total = Number(doc.total ?? 0) * sign;

      const taxTotals: any[] = Array.isArray(innerDoc.taxTotals) ? innerDoc.taxTotals : [];
      const t1Entry = taxTotals.find((t) => t.taxType === 'T1');
      const t4Entry = taxTotals.find((t) => t.taxType === 'T4');
      const vatAmount = t1Entry
        ? Number(t1Entry.amount ?? 0) * sign
        : Math.max(0, Number(doc.total ?? 0) - Number(doc.netAmount ?? 0)) * sign;
      const whtAmount = t4Entry ? -Math.abs(Number(t4Entry.amount ?? 0)) * sign : null;

      const issuerAddress = formatEtaAddress(innerDoc.issuer?.address);
      const receiverAddress = formatEtaAddress(innerDoc.receiver?.address);
      const activityCode = innerDoc.taxpayerActivityCode ?? '';
      const currency =
        innerDoc.invoiceLines?.[0]?.unitValue?.currencySold ??
        raw.currency ??
        'EGP';

      let firstItemRowNumber: number | null = null;

      if (itemsSheet) {
        const lines: any[] = Array.isArray(innerDoc.invoiceLines) ? innerDoc.invoiceLines : [];
        if (lines.length > 0) {
          lines.forEach((line, lIdx) => {
            const lineTaxables: any[] = Array.isArray(line.taxableItems) ? line.taxableItems : [];
            const lt1 = lineTaxables.find((t) => t.taxType === 'T1');
            const lt4 = lineTaxables.find((t) => t.taxType === 'T4');

            const added = itemsSheet!.addRow({
              docType: typeLabel,
              status: displayStatus,
              internalId: doc.internalId ?? '',
              issueDate,
              receivedDate,
              itemCode: line.itemCode ?? '',
              itemInternalCode: line.internalCode ?? '',
              itemName: line.itemPrimaryName ?? line.itemSecondaryName ?? line.itemCodeName ?? line.description ?? '',
              description: line.description ?? '',
              unitType: line.unitType ?? '',
              unitName: line.unitTypeName ?? line.unitType ?? '',
              unitPrice: Number(line.unitValue?.amountEGP ?? line.unitValue?.amountSold ?? 0),
              quantity: Number(line.quantity ?? 0) * sign,
              salesTotal: Number(line.salesTotal ?? 0) * sign,
              netTotal: Number(line.netTotal ?? 0) * sign,
              vatAmount: lt1 ? Number(lt1.amount ?? 0) * sign : 0,
              t1Rate: lt1 ? Number(lt1.rate ?? 0) : '',
              whtAmount: lt4 ? -Math.abs(Number(lt4.amount ?? 0)) * sign : null,
              t4Rate: lt4 ? Number(lt4.rate ?? 0) : '',
              total: Number(line.total ?? 0) * sign,
              issuerId: doc.issuerId,
              issuerName: doc.issuerName,
              issuerAddress,
              activityCode,
              receiverId: doc.receiverId ?? '',
              receiverName: doc.receiverName ?? '',
              receiverAddress,
              uuid: doc.uuid,
            });
            styleRowCells(added, 28, fill);
            if (lIdx === 0) firstItemRowNumber = added.number;
          });
        } else {
          const added = itemsSheet.addRow({
            docType: typeLabel,
            status: displayStatus,
            internalId: doc.internalId ?? '',
            issueDate,
            receivedDate,
            itemCode: '',
            itemInternalCode: '',
            itemName: '',
            description: 'إجمالي المستند (اضغط مزامنة ذكية لسحب الأصناف)',
            unitType: '',
            unitName: '',
            unitPrice: netAmount,
            quantity: 1 * sign,
            salesTotal: totalSales,
            netTotal: netAmount,
            vatAmount,
            t1Rate: vatAmount !== 0 ? 14 : 0,
            whtAmount,
            t4Rate: t4Entry && netAmount !== 0 ? Math.round((Math.abs(Number(t4Entry.amount ?? 0)) / Math.abs(Number(doc.netAmount ?? 1))) * 100) : '',
            total,
            issuerId: doc.issuerId,
            issuerName: doc.issuerName,
            issuerAddress,
            activityCode,
            receiverId: doc.receiverId ?? '',
            receiverName: doc.receiverName ?? '',
            receiverAddress,
            uuid: doc.uuid,
          });
          styleRowCells(added, 28, fill);
          firstItemRowNumber = added.number;
        }
      }

      const sumRow = summarySheet.addRow({
        serial: idx + 1,
        details: firstItemRowNumber ? 'عرض' : '—',
        docType: typeLabel,
        status: displayStatus,
        issueDate,
        receivedDate,
        currency,
        totalSales,
        netAmount,
        vatAmount,
        t1Rate: vatAmount !== 0 ? 14 : 0,
        whtAmount,
        t4Rate: t4Entry && Number(doc.netAmount ?? 0) !== 0 ? Math.round((Math.abs(Number(t4Entry.amount ?? 0)) / Math.abs(Number(doc.netAmount ?? 1))) * 100) : '',
        total,
        internalId: doc.internalId ?? '',
        uuid: doc.uuid,
        issuerId: doc.issuerId,
        issuerName: doc.issuerName,
        issuerAddress,
        activityCode,
        receiverId: doc.receiverId ?? '',
        receiverName: doc.receiverName ?? '',
        receiverAddress,
      });
      styleRowCells(sumRow, 23, fill);

      if (firstItemRowNumber) {
        const cell = sumRow.getCell(2);
        cell.value = {
          text: 'عرض',
          hyperlink: `#'بيانات الفواتير'!A${firstItemRowNumber}`,
        };
        cell.font = { color: { argb: 'FF1D4ED8' }, underline: true, bold: true };
      }
    });

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  },
};
