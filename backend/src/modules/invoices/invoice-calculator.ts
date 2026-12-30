import { InvoiceItem } from './invoice-item.entity';

export interface CalculatedLine {
  description: string;
  productId?: string | null;
  etaItemCode?: string;
  etaCodeType: 'GS1' | 'EGS';
  unitType: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxType: 'T1' | 'T2' | 'T3' | 'T4';
  taxRate: number;
  taxAmount: number;
  withholdingRate: number;
  withholdingAmount: number;
  lineTotal: number;
}

export interface CalculatedTotals {
  subtotal: number;
  totalDiscount: number;
  extraDiscount: number;
  totalTax: number;
  total: number;
  lines: CalculatedLine[];
}

const round = (n: number, d = 4) => {
  const f = Math.pow(10, d);
  return Math.round((n + Number.EPSILON) * f) / f;
};

export const calculateInvoiceTotals = (
  items: Array<{
    description: string;
    productId?: string | null;
    etaItemCode?: string;
    etaCodeType?: 'GS1' | 'EGS';
    unitType?: string;
    quantity: number;
    unitPrice: number;
    discount?: number;
    taxType?: 'T1' | 'T2' | 'T3' | 'T4';
    taxRate?: number;
    withholdingRate?: number;
  }>,
  extraDiscountInput = 0,
): CalculatedTotals => {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  let totalWithholding = 0;
  const extraDiscount = round(Math.max(0, Number(extraDiscountInput || 0)));

  const lines: CalculatedLine[] = items.map((it) => {
    const quantity = Number(it.quantity);
    const unitPrice = Number(it.unitPrice);
    const discount = Number(it.discount ?? 0);
    const taxType = it.taxType ?? 'T1';
    const taxRate = Number(it.taxRate ?? 14);
    const withholdingRate = taxType === 'T4' ? 0 : Number(it.withholdingRate ?? 0);

    const gross = round(quantity * unitPrice);
    const net = round(gross - discount);
    const taxAmount = round((net * taxRate) / 100);
    const isWithholdingOnly = taxType === 'T4';
    const withholdingAmount = isWithholdingOnly ? 0 : round((net * withholdingRate) / 100);
    const lineTotal = isWithholdingOnly
      ? round(net - taxAmount)
      : round(net + taxAmount - withholdingAmount);

    subtotal = round(subtotal + gross);
    totalDiscount = round(totalDiscount + discount);
    totalTax = isWithholdingOnly ? round(totalTax - taxAmount) : round(totalTax + taxAmount);
    totalWithholding = round(totalWithholding + withholdingAmount);

    return {
      description: it.description,
      productId: it.productId ?? null,
      etaItemCode: it.etaItemCode,
      etaCodeType: it.etaCodeType ?? 'GS1',
      unitType: it.unitType ?? 'EA',
      quantity,
      unitPrice,
      discount,
      taxType,
      taxRate,
      taxAmount,
      withholdingRate,
      withholdingAmount,
      lineTotal,
    };
  });

  const total = round(Math.max(0, subtotal - totalDiscount + totalTax - totalWithholding - extraDiscount));
  return { subtotal, totalDiscount, extraDiscount, totalTax, total, lines };
};

export const buildInvoiceItemEntities = (
  invoiceId: string,
  totals: CalculatedTotals,
): Partial<InvoiceItem>[] =>
  totals.lines.map((l) => ({
    invoiceId,
    productId: l.productId ?? undefined,
    description: l.description,
    etaItemCode: l.etaItemCode,
    etaCodeType: l.etaCodeType,
    unitType: l.unitType,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    discount: l.discount,
    taxRate: l.taxRate,
    taxAmount: l.taxAmount,
    lineTotal: l.lineTotal,
  }));
