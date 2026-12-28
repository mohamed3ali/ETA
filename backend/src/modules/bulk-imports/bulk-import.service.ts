import { Readable } from 'stream';
import ExcelJS from 'exceljs';
import dayjs from 'dayjs';
import { AppDataSource } from '../../database/data-source';
import { HttpError } from '../../common/errors/HttpError';
import { Customer, CustomerType } from '../customers/customer.entity';
import { InvoiceType } from '../invoices/invoice.entity';
import { invoiceService } from '../invoices/invoice.service';
import { getInvoiceQueue } from '../../queues/invoice.queue';
import {
  BulkImportBatch,
  ImportBatchStatus,
  ImportPlatform,
} from './bulk-import-batch.entity';
import {
  BulkImportRow,
  ImportRowStatus,
  NormalizedImportRow,
} from './bulk-import-row.entity';
import { UpdateImportRowInput, UploadImportInput } from './bulk-import.dto';

const batchRepo = () => AppDataSource.getRepository(BulkImportBatch);
const rowRepo = () => AppDataSource.getRepository(BulkImportRow);
const customerRepo = () => AppDataSource.getRepository(Customer);

const pick = (obj: Record<string, unknown>, keys: string[]): string => {
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    lowerMap.set(k.trim().toLowerCase(), v);
  }
  for (const key of keys) {
    const val = lowerMap.get(key.toLowerCase());
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
};

const toNum = (val: string, fallback = 0): number => {
  if (!val) return fallback;
  const cleaned = val.replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
};

const normalizeDate = (raw: string): string => {
  if (!raw) return dayjs().format('YYYY-MM-DD');
  const d = dayjs(raw);
  return d.isValid() ? d.format('YYYY-MM-DD') : raw;
};

const normalizeByPlatform = (
  raw: Record<string, unknown>,
  platform: ImportPlatform,
): NormalizedImportRow => {
  const today = dayjs().format('YYYY-MM-DD');

  if (platform === ImportPlatform.SHOPIFY) {
    return {
      externalRef: pick(raw, ['Name', 'Order ID', 'Id']),
      customerName:
        pick(raw, ['Billing Name', 'Shipping Name', 'Customer Name', 'Email']) || 'عميل شوبيفاي',
      customerPhone: pick(raw, ['Billing Phone', 'Shipping Phone', 'Phone']),
      issueDate: normalizeDate(pick(raw, ['Created at', 'Paid at', 'Date']) || today),
      description: pick(raw, ['Lineitem name', 'Product', 'Item']) || 'منتج متجر إلكتروني',
      etaItemCode: pick(raw, ['Lineitem sku', 'SKU']),
      quantity: toNum(pick(raw, ['Lineitem quantity', 'Quantity', 'Qty']), 1),
      unitPrice: toNum(pick(raw, ['Lineitem price', 'Price', 'Total']), 0),
      discount: toNum(pick(raw, ['Discount Amount', 'Discount']), 0),
      taxRate: 14,
      currency: pick(raw, ['Currency']) || 'EGP',
    };
  }

  if (platform === ImportPlatform.AMAZON) {
    return {
      externalRef: pick(raw, ['amazon-order-id', 'order-id', 'Order ID']),
      customerName: pick(raw, ['buyer-name', 'recipient-name', 'Customer Name']) || 'عميل أمازون',
      customerPhone: pick(raw, ['buyer-phone-number', 'ship-phone-number']),
      issueDate: normalizeDate(pick(raw, ['purchase-date', 'payments-date', 'Date']) || today),
      description: pick(raw, ['product-name', 'title', 'sku', 'Item']) || 'طلب أمازون',
      etaItemCode: pick(raw, ['sku', 'asin']),
      quantity: toNum(pick(raw, ['quantity-purchased', 'quantity', 'Qty']), 1),
      unitPrice: toNum(pick(raw, ['item-price', 'price', 'Total']), 0),
      discount: toNum(pick(raw, ['item-promotion-discount', 'discount']), 0),
      taxRate: 14,
      currency: pick(raw, ['currency']) || 'EGP',
    };
  }

  if (platform === ImportPlatform.NOON) {
    return {
      externalRef: pick(raw, ['Order Nr', 'order_nr', 'Order ID', 'Item Nr']),
      customerName: pick(raw, ['Customer Name', 'Receiver Name', 'customer']) || 'عميل نون',
      customerPhone: pick(raw, ['Customer Phone', 'Phone']),
      issueDate: normalizeDate(pick(raw, ['Order Date', 'Created At', 'Date']) || today),
      description: pick(raw, ['Product Name', 'Title', 'SKU Name', 'Item']) || 'طلب نون',
      etaItemCode: pick(raw, ['Partner SKU', 'SKU', 'Noon SKU']),
      quantity: toNum(pick(raw, ['Quantity', 'Qty']), 1),
      unitPrice: toNum(pick(raw, ['Price', 'Total Price', 'Unit Price']), 0),
      discount: toNum(pick(raw, ['Discount']), 0),
      taxRate: 14,
      currency: pick(raw, ['Currency']) || 'EGP',
    };
  }

  if (platform === ImportPlatform.EASYORDERS) {
    return {
      externalRef: pick(raw, ['Order ID', 'id', 'رقم الطلب']),
      customerName: pick(raw, ['Full Name', 'Customer Name', 'الاسم', 'اسم العميل']) || 'عميل إيزي أوردر',
      customerPhone: pick(raw, ['Phone', 'رقم الهاتف', 'الموبايل']),
      issueDate: normalizeDate(pick(raw, ['Created At', 'Date', 'التاريخ']) || today),
      description: pick(raw, ['Product Name', 'Products', 'المنتج', 'الصنف']) || 'طلب إيزي أوردر',
      etaItemCode: pick(raw, ['SKU', 'كود الصنف']),
      quantity: toNum(pick(raw, ['Quantity', 'الكمية']), 1),
      unitPrice: toNum(pick(raw, ['Price', 'Total', 'السعر', 'الإجمالي']), 0),
      discount: toNum(pick(raw, ['Discount', 'الخصم']), 0),
      taxRate: 14,
      currency: 'EGP',
    };
  }

  if (platform === ImportPlatform.CLINIC) {
    return {
      externalRef: pick(raw, ['Visit ID', 'رقم الكشف', 'رقم الزيارة', 'Ref']),
      customerName: pick(raw, ['Patient Name', 'اسم المريض', 'المريض', 'Customer']),
      customerPhone: pick(raw, ['Phone', 'الموبايل', 'رقم الهاتف']),
      issueDate: normalizeDate(pick(raw, ['Visit Date', 'Date', 'تاريخ الكشف', 'التاريخ']) || today),
      description: pick(raw, ['Service', 'الخدمة', 'نوع الكشف', 'Description']) || 'كشف طبي',
      etaItemCode: pick(raw, ['Code', 'كود الخدمة']),
      quantity: toNum(pick(raw, ['Quantity', 'العدد', 'الكمية']), 1),
      unitPrice: toNum(pick(raw, ['Fee', 'Price', 'القيمة', 'السعر']), 0),
      discount: toNum(pick(raw, ['Discount', 'الخصم']), 0),
      taxRate: toNum(pick(raw, ['Tax Rate', 'الضريبة']), 0),
      currency: 'EGP',
    };
  }

  if (platform === ImportPlatform.SCHOOL) {
    return {
      externalRef: pick(raw, ['Receipt Ref', 'Student ID', 'رقم الطالب', 'المرجع']),
      customerName: pick(raw, ['Student Name', 'Parent Name', 'اسم الطالب', 'ولي الأمر']),
      customerPhone: pick(raw, ['Phone', 'هاتف ولي الأمر', 'الموبايل']),
      issueDate: normalizeDate(pick(raw, ['Payment Date', 'Date', 'تاريخ التحصيل', 'التاريخ']) || today),
      description: pick(raw, ['Fee Type', 'Course', 'البند', 'المصروفات', 'Description']) || 'مصروفات دراسية',
      etaItemCode: pick(raw, ['Code', 'كود البند']),
      quantity: toNum(pick(raw, ['Quantity', 'الكمية']), 1),
      unitPrice: toNum(pick(raw, ['Amount', 'Price', 'المبلغ', 'السعر']), 0),
      discount: toNum(pick(raw, ['Discount', 'الخصم']), 0),
      taxRate: toNum(pick(raw, ['Tax Rate', 'الضريبة']), 0),
      currency: 'EGP',
    };
  }

  // Generic (Arabic or English)
  return {
    externalRef: pick(raw, ['Ref', 'Order ID', 'المرجع', 'رقم الطلب']),
    customerName: pick(raw, ['Customer Name', 'Customer', 'اسم العميل', 'العميل']),
    customerTaxId: pick(raw, ['Tax ID', 'Tax Registration', 'الرقم الضريبي']),
    customerPhone: pick(raw, ['Phone', 'رقم الهاتف', 'الموبايل']),
    issueDate: normalizeDate(pick(raw, ['Issue Date', 'Date', 'التاريخ', 'تاريخ الإصدار']) || today),
    description: pick(raw, ['Description', 'Item', 'Product', 'الصنف', 'البيان', 'الوصف']),
    etaItemCode: pick(raw, ['ETA Code', 'GS1', 'EGS', 'كود الصنف']),
    quantity: toNum(pick(raw, ['Quantity', 'Qty', 'الكمية']), 1),
    unitPrice: toNum(pick(raw, ['Unit Price', 'Price', 'السعر', 'سعر الوحدة']), 0),
    discount: toNum(pick(raw, ['Discount', 'الخصم']), 0),
    taxRate: toNum(pick(raw, ['Tax Rate', 'VAT', 'الضريبة', 'نسبة الضريبة']), 14),
    currency: pick(raw, ['Currency', 'العملة']) || 'EGP',
  };
};

export const validateNormalizedRow = (
  data: NormalizedImportRow,
  documentType: 'i' | 'r',
): string[] => {
  const errors: string[] = [];
  if (!data.customerName || data.customerName.trim().length < 2) {
    errors.push('اسم العميل مطلوب');
  }
  if (documentType === 'i') {
    const taxId = (data.customerTaxId ?? '').replace(/\s+/g, '');
    if (!/^\d{9}$/.test(taxId)) {
      errors.push('الفاتورة الإلكترونية (B2B) تتطلب رقمًا ضريبيًا مكونًا من 9 أرقام');
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.issueDate)) {
    errors.push('صيغة التاريخ غير صحيحة (المطلوب YYYY-MM-DD)');
  }
  if (!data.description || data.description.trim().length === 0) {
    errors.push('وصف الصنف أو الخدمة مطلوب');
  }
  if (!Number.isFinite(data.quantity) || data.quantity <= 0) {
    errors.push('الكمية يجب أن تكون أكبر من صفر');
  }
  if (!Number.isFinite(data.unitPrice) || data.unitPrice < 0) {
    errors.push('سعر الوحدة غير صالح');
  }
  if (!Number.isFinite(data.taxRate) || data.taxRate < 0 || data.taxRate > 100) {
    errors.push('نسبة الضريبة يجب أن تكون بين 0 و 100');
  }
  return errors;
};

export const bulkImportService = {
  async parseAndStage(companyId: string, userId: string, input: UploadImportInput) {
    const base64Clean = input.fileBase64.includes(',')
      ? input.fileBase64.split(',')[1]
      : input.fileBase64;
    const buffer = Buffer.from(base64Clean, 'base64');

    const wb = new ExcelJS.Workbook();
    const lowerName = input.fileName.toLowerCase();
    if (lowerName.endsWith('.csv')) {
      await wb.csv.read(Readable.from(buffer));
    } else {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    }

    const ws = wb.worksheets[0];
    if (!ws) throw HttpError.badRequest('الملف لا يحتوي على أي ورقة عمل صالحة');

    const headers: string[] = [];
    const headerRow = ws.getRow(1);
    headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      headers[colNumber] = String(cell.value ?? '').trim();
    });

    const parsedRows: Record<string, unknown>[] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      const obj: Record<string, unknown> = {};
      let hasAny = false;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const h = headers[colNumber];
        if (!h) return;
        const val =
          cell.value && typeof cell.value === 'object' && 'text' in cell.value
            ? (cell.value as { text: string }).text
            : cell.value;
        if (val !== null && val !== undefined && String(val).trim() !== '') {
          hasAny = true;
        }
        obj[h] = val ?? '';
      });
      if (hasAny) parsedRows.push(obj);
    });

    if (parsedRows.length === 0) {
      throw HttpError.badRequest('الملف فارغ أو لا يحتوي على صفوف بيانات');
    }
    if (parsedRows.length > 1000) {
      throw HttpError.badRequest('الحد الأقصى للدفعة الواحدة هو 1000 صف');
    }

    const batch = batchRepo().create({
      companyId,
      userId,
      fileName: input.fileName,
      sourcePlatform: input.sourcePlatform,
      documentType: input.documentType,
      totalRows: parsedRows.length,
      validRows: 0,
      errorRows: 0,
      submittedRows: 0,
      status: ImportBatchStatus.STAGING,
    });
    await batchRepo().save(batch);

    let validCount = 0;
    let errorCount = 0;
    const rowEntities: BulkImportRow[] = parsedRows.map((raw, idx) => {
      const normalized = normalizeByPlatform(raw, input.sourcePlatform);
      const errors = validateNormalizedRow(normalized, input.documentType);
      const status = errors.length === 0 ? ImportRowStatus.VALID : ImportRowStatus.ERROR;
      if (status === ImportRowStatus.VALID) validCount += 1;
      else errorCount += 1;

      return rowRepo().create({
        batchId: batch.id,
        companyId,
        rowIndex: idx + 1,
        rawData: raw,
        normalizedData: normalized,
        errors,
        status,
      });
    });

    await rowRepo().save(rowEntities);

    batch.validRows = validCount;
    batch.errorRows = errorCount;
    await batchRepo().save(batch);

    return this.getBatch(companyId, batch.id);
  },

  async listBatches(companyId: string) {
    return batchRepo().find({
      where: { companyId },
      order: { createdAt: 'DESC' },
      take: 30,
    });
  },

  async getBatch(companyId: string, batchId: string) {
    const batch = await batchRepo().findOne({
      where: { id: batchId, companyId },
      relations: ['rows'],
    });
    if (!batch) throw HttpError.notFound('دفعة الاستيراد غير موجودة');
    batch.rows.sort((a, b) => a.rowIndex - b.rowIndex);
    return batch;
  },

  async updateRow(
    companyId: string,
    batchId: string,
    rowId: string,
    input: UpdateImportRowInput,
  ) {
    const batch = await batchRepo().findOne({ where: { id: batchId, companyId } });
    if (!batch) throw HttpError.notFound('دفعة الاستيراد غير موجودة');

    const row = await rowRepo().findOne({ where: { id: rowId, batchId, companyId } });
    if (!row) throw HttpError.notFound('الصف غير موجود');
    if (row.status === ImportRowStatus.SUBMITTED) {
      throw HttpError.badRequest('لا يمكن تعديل صف تم إرساله بالفعل');
    }

    const normalized: NormalizedImportRow = {
      ...row.normalizedData,
      ...input,
    };
    const errors = validateNormalizedRow(normalized, batch.documentType);
    row.normalizedData = normalized;
    row.errors = errors;
    row.status = errors.length === 0 ? ImportRowStatus.VALID : ImportRowStatus.ERROR;
    await rowRepo().save(row);

    const allRows = await rowRepo().find({ where: { batchId, companyId } });
    batch.validRows = allRows.filter((r) => r.status === ImportRowStatus.VALID).length;
    batch.errorRows = allRows.filter((r) => r.status === ImportRowStatus.ERROR).length;
    batch.submittedRows = allRows.filter((r) => r.status === ImportRowStatus.SUBMITTED).length;
    await batchRepo().save(batch);

    return { row, batch };
  },

  async submitValidRows(companyId: string, userId: string, batchId: string) {
    const batch = await this.getBatch(companyId, batchId);
    const readyRows = batch.rows.filter((r) => r.status === ImportRowStatus.VALID);
    if (readyRows.length === 0) {
      throw HttpError.badRequest('لا توجد صفوف صالحة جاهزة للإرسال');
    }

    const queue = getInvoiceQueue();
    let submittedNow = 0;
    let failedNow = 0;

    for (const row of readyRows) {
      try {
        const d = row.normalizedData;
        // Find or create customer
        let customer: Customer | null = null;
        if (d.customerTaxId) {
          customer = await customerRepo().findOne({
            where: { companyId, taxRegistrationNumber: d.customerTaxId },
          });
        }
        if (!customer) {
          customer = await customerRepo().findOne({
            where: { companyId, name: d.customerName },
          });
        }
        if (!customer) {
          const created = customerRepo().create({
            companyId,
            name: d.customerName,
            type:
              batch.documentType === 'i' ? CustomerType.BUSINESS : CustomerType.PERSON,
            taxRegistrationNumber: d.customerTaxId || undefined,
            phone: d.customerPhone || undefined,
          });
          customer = await customerRepo().save(created);
        }

        const invoice = await invoiceService.create(companyId, userId, {
          customerId: customer.id,
          type:
            batch.documentType === 'r' ? InvoiceType.RECEIPT : InvoiceType.INVOICE,
          issueDate: d.issueDate,
          currency: d.currency || 'EGP',
          notes: d.externalRef ? `Imported Ref: ${d.externalRef}` : undefined,
          items: [
            {
              description: d.description,
              etaItemCode: d.etaItemCode || 'EG-696411482-1001',
              etaCodeType: 'EGS',
              unitType: 'EA',
              quantity: d.quantity,
              unitPrice: d.unitPrice,
              discount: d.discount || 0,
              taxRate: d.taxRate ?? 14,
            },
          ],
        });

        await queue.add('submit', { invoiceId: invoice.id, companyId });

        row.status = ImportRowStatus.SUBMITTED;
        row.invoiceId = invoice.id;
        row.submissionError = null;
        await rowRepo().save(row);
        submittedNow += 1;
      } catch (err) {
        row.status = ImportRowStatus.FAILED;
        row.submissionError = err instanceof Error ? err.message : 'فشل الإرسال';
        await rowRepo().save(row);
        failedNow += 1;
      }
    }

    const refreshed = await rowRepo().find({ where: { batchId, companyId } });
    batch.validRows = refreshed.filter((r) => r.status === ImportRowStatus.VALID).length;
    batch.errorRows = refreshed.filter((r) => r.status === ImportRowStatus.ERROR).length;
    batch.submittedRows = refreshed.filter((r) => r.status === ImportRowStatus.SUBMITTED).length;
    batch.status =
      batch.submittedRows === batch.totalRows
        ? ImportBatchStatus.SUBMITTED
        : ImportBatchStatus.PARTIAL;
    await batchRepo().save(batch);

    return {
      batchId: batch.id,
      submittedNow,
      failedNow,
      batch,
    };
  },

  async buildTemplateWorkbook(platform: ImportPlatform): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Template');

    const columnsByPlatform: Record<ImportPlatform, { header: string; sample: (string | number)[] }> = {
      [ImportPlatform.GENERIC]: {
        header: 'Ref,Customer Name,Tax ID,Phone,Issue Date,Description,ETA Code,Quantity,Unit Price,Discount,Tax Rate',
        sample: ['ORD-1001', 'شركة النور للتجارة', '123456789', '01000000000', dayjs().format('YYYY-MM-DD'), 'اشتراك خدمة سحابية', 'EG-123456789-1', 1, 1000, 0, 14],
      },
      [ImportPlatform.SHOPIFY]: {
        header: 'Name,Billing Name,Billing Phone,Created at,Lineitem name,Lineitem sku,Lineitem quantity,Lineitem price,Discount Amount,Currency',
        sample: ['#1001', 'أحمد محمد', '01012345678', dayjs().format('YYYY-MM-DD'), 'تيشيرت قطن', 'SKU-01', 2, 350, 0, 'EGP'],
      },
      [ImportPlatform.AMAZON]: {
        header: 'amazon-order-id,buyer-name,buyer-phone-number,purchase-date,product-name,sku,quantity-purchased,item-price,item-promotion-discount,currency',
        sample: ['402-1234567-1234567', 'سارة علي', '01112345678', dayjs().format('YYYY-MM-DD'), 'سماعة بلوتوث', 'AMZ-99', 1, 850, 50, 'EGP'],
      },
      [ImportPlatform.NOON]: {
        header: 'Order Nr,Customer Name,Customer Phone,Order Date,Product Name,Partner SKU,Quantity,Price,Discount,Currency',
        sample: ['NAEG-102030', 'محمود حسن', '01212345678', dayjs().format('YYYY-MM-DD'), 'باور بانك 10000', 'NOON-45', 1, 600, 0, 'EGP'],
      },
      [ImportPlatform.EASYORDERS]: {
        header: 'Order ID,Full Name,Phone,Created At,Product Name,SKU,Quantity,Price,Discount',
        sample: ['EO-5521', 'كريم طارق', '01512345678', dayjs().format('YYYY-MM-DD'), 'حقيبة لابتوب', 'EO-12', 1, 450, 0],
      },
      [ImportPlatform.CLINIC]: {
        header: 'Visit ID,Patient Name,Phone,Visit Date,Service,Code,Quantity,Fee,Discount,Tax Rate',
        sample: ['V-301', 'منى إبراهيم', '01098765432', dayjs().format('YYYY-MM-DD'), 'كشف باطنة', 'SRV-1', 1, 400, 0, 0],
      },
      [ImportPlatform.SCHOOL]: {
        header: 'Student ID,Student Name,Phone,Payment Date,Fee Type,Code,Quantity,Amount,Discount,Tax Rate',
        sample: ['ST-2026', 'يوسف خالد', '01055555555', dayjs().format('YYYY-MM-DD'), 'مصروفات الفصل الدراسي الأول', 'EDU-1', 1, 8500, 0, 0],
      },
    };

    const cfg = columnsByPlatform[platform] ?? columnsByPlatform[ImportPlatform.GENERIC];
    ws.addRow(cfg.header.split(','));
    ws.addRow(cfg.sample);

    const out = await wb.xlsx.writeBuffer();
    return Buffer.from(out);
  },
};
