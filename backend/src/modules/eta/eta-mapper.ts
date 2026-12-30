import { Invoice } from '../invoices/invoice.entity';
import { Company } from '../companies/company.entity';
import { Customer, CustomerType } from '../customers/customer.entity';
import { EtaAddress, EtaDocument, EtaInvoiceLine, EtaReceiver } from './eta.types';

const round = (n: number, d = 5): number => {
  const f = Math.pow(10, d);
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
};

const buildAddress = (
  full?: string | null,
  governate?: string | null,
  regionCity?: string | null,
): EtaAddress => ({
  country: 'EG',
  governate: governate?.trim() || 'Cairo',
  regionCity: regionCity?.trim() || 'Cairo',
  street: full || 'N/A',
  buildingNumber: '1',
});

const mapReceiverType = (t: CustomerType): EtaReceiver['type'] => {
  if (t === CustomerType.BUSINESS) return 'B';
  if (t === CustomerType.FOREIGNER) return 'F';
  return 'P';
};

export const mapInvoiceToEta = (
  invoice: Invoice & { items: Invoice['items']; customer: Customer; company?: Company },
  company: Company,
): EtaDocument => {
  const taxTotalsMap = new Map<string, number>();
  const currency = (invoice.currency || 'EGP').toUpperCase();
  const exchangeRate =
    currency === 'EGP' ? 1 : Math.max(0.0001, Number(invoice.exchangeRate || 1));

  let totalSalesAmount = 0;
  let totalDiscountAmount = 0;
  let netAmount = 0;
  let totalAmount = 0;

  const lines: EtaInvoiceLine[] = invoice.items.map((item) => {
    const amountSold = round(Number(item.unitPrice));
    const amountEGP = round(amountSold * exchangeRate);
    const salesTotal = round(Number(item.quantity) * amountEGP);
    const discountEgp = round(Number(item.discount ?? 0) * exchangeRate);
    const netTotal = round(salesTotal - discountEgp);
    const taxAmount = round(Number(item.taxAmount) * exchangeRate);
    const taxRate = Number(item.taxRate);
    const taxType = item.taxType || 'T1';
    const isWithholding = taxType === 'T4';
    const extraWhtRate = isWithholding ? 0 : Number(item.withholdingRate ?? 0);
    const extraWhtAmount = isWithholding
      ? 0
      : round(Number(item.withholdingAmount ?? 0) * exchangeRate);
    const lineTotal = isWithholding
      ? round(netTotal - taxAmount)
      : round(netTotal + taxAmount - extraWhtAmount);
    const subType =
      item.taxSubType ||
      (taxType === 'T4' ? 'W001' : taxRate === 0 ? 'V001' : 'V009');

    totalSalesAmount = round(totalSalesAmount + salesTotal);
    totalDiscountAmount = round(totalDiscountAmount + discountEgp);
    netAmount = round(netAmount + netTotal);
    totalAmount = round(totalAmount + lineTotal);

    taxTotalsMap.set(taxType, round((taxTotalsMap.get(taxType) ?? 0) + taxAmount));
    if (extraWhtRate > 0 && extraWhtAmount > 0) {
      taxTotalsMap.set('T4', round((taxTotalsMap.get('T4') ?? 0) + extraWhtAmount));
    }

    const taxableItems = [
      {
        taxType,
        subType,
        rate: taxRate,
        amount: taxAmount,
      },
      ...(extraWhtRate > 0 && extraWhtAmount > 0
        ? [
            {
              taxType: 'T4',
              subType: 'W001',
              rate: extraWhtRate,
              amount: extraWhtAmount,
            },
          ]
        : []),
    ];

    return {
      description: item.description,
      itemType: item.etaCodeType,
      itemCode: item.etaItemCode ?? 'EG-000000',
      unitType: item.unitType,
      quantity: Number(item.quantity),
      internalCode: item.id,
      salesTotal,
      total: lineTotal,
      netTotal,
      itemsDiscount: 0,
      unitValue:
        currency === 'EGP'
          ? { currencySold: 'EGP', amountEGP }
          : {
              currencySold: currency,
              amountSold,
              currencyExchangeRate: round(exchangeRate, 4),
              amountEGP,
            },
      discount: {
        rate: 0,
        amount: discountEgp,
      },
      taxableItems,
    };
  });

  const extraDiscountAmount = round(Number(invoice.extraDiscount ?? 0) * exchangeRate);
  totalAmount = round(Math.max(0, totalAmount - extraDiscountAmount));

  const taxTotals = Array.from(taxTotalsMap.entries()).map(([taxType, amount]) => ({
    taxType,
    amount,
  }));

  const todayIso = new Date().toISOString().slice(0, 10);
  const dateTimeIssued =
    invoice.issueDate === todayIso
      ? new Date(Date.now() - 60_000).toISOString()
      : new Date(`${invoice.issueDate}T12:00:00Z`).toISOString();

  const refUuid =
    (invoice as unknown as { referencedEtaUuid?: string }).referencedEtaUuid ||
    invoice.etaInternalId;
  const isCreditOrDebit = invoice.type === 'c' || invoice.type === 'd';

  return {
    issuer: {
      type: 'B',
      id: company.taxRegistrationNumber,
      name: company.name,
      address: buildAddress(company.address, company.governate, company.regionCity),
    },
    receiver: {
      type: mapReceiverType(invoice.customer.type),
      id: invoice.customer.taxRegistrationNumber || invoice.customer.nationalId,
      name: invoice.customer.name,
      address: buildAddress(invoice.customer.address),
    },
    documentType: invoice.type,
    documentTypeVersion: '1.0',
    dateTimeIssued,
    taxpayerActivityCode: company.taxpayerActivityCode || '4711',
    internalID: invoice.invoiceNumber,
    invoiceLines: lines,
    totalDiscountAmount,
    totalSalesAmount,
    netAmount,
    taxTotals:
      taxTotals.length > 0
        ? taxTotals
        : [{ taxType: 'T1', amount: round(Math.abs(Number(invoice.totalTax)) * exchangeRate) }],
    totalAmount,
    extraDiscountAmount,
    totalItemsDiscountAmount: 0,
    ...(isCreditOrDebit && refUuid ? { references: [refUuid] } : {}),
  };
};
