import { Invoice } from '../invoices/invoice.entity';
import { Company } from '../companies/company.entity';
import { PosDevice } from '../pos/pos-device.entity';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Maps an internal Receipt (`type = 'r'`) to the official ETA e-Receipt
 * JSON payload (`POST /api/v1/receiptsubmissions`, typeVersion 1.2).
 */
export const mapReceiptToEtaDocument = (
  invoice: Invoice,
  company: Company,
  posDevice?: PosDevice | null,
): Record<string, unknown> => {
  const itemData = invoice.items.map((item) => {
    const qty = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    const discount = Number(item.discount);
    const netSale = r2(qty * unitPrice - discount);
    const taxRate = Number(item.taxRate);
    const vatAmount = r2((netSale * taxRate) / 100);
    const totalSale = r2(qty * unitPrice);

    return {
      internalCode: item.etaItemCode || item.id.slice(0, 12),
      description: item.description,
      itemType: item.etaCodeType || 'EGS',
      itemCode: item.etaItemCode || `EG-${company.taxRegistrationNumber}-1001`,
      unitType: item.unitType || 'EA',
      quantity: qty,
      unitPrice,
      netSale,
      totalSale,
      total: r2(netSale + vatAmount),
      commercialDiscountData: discount > 0 ? [{ amount: discount, description: 'Discount' }] : [],
      taxableItems: [
        {
          taxType: 'T1',
          amount: vatAmount,
          subType: taxRate === 0 ? 'V001' : 'V009',
          rate: taxRate,
        },
      ],
    };
  });

  const totalCommercialDiscount = r2(Number(invoice.totalDiscount));
  const netAmount = r2(Number(invoice.subtotal) - totalCommercialDiscount);
  const totalAmount = r2(Number(invoice.total));

  const todayIso = new Date().toISOString().slice(0, 10);
  const dateTimeIssued =
    invoice.issueDate === todayIso
      ? new Date(Date.now() - 60_000).toISOString()
      : `${invoice.issueDate}T12:00:00Z`;

  return {
    header: {
      dateTimeIssued,
      receiptNumber: invoice.invoiceNumber,
      uuid: '',
      previousUUID: '',
      currency: invoice.currency || 'EGP',
      exchangeRate: 0,
    },
    documentType: {
      receiptType: 'S',
      typeVersion: '1.2',
    },
    seller: {
      rin: company.taxRegistrationNumber,
      companyTradeName: company.name,
      branchCode: invoice.branch?.code || '0',
      branchAddress: {
        country: 'EG',
        governate: invoice.branch?.governorate || 'Cairo',
        regionCity: invoice.branch?.city || 'Cairo',
        street: invoice.branch?.address || company.address || 'N/A',
        buildingNumber: '1',
      },
      deviceSerialNumber: posDevice?.posSerial || 'POS-WEB-001',
      activityCode: company.taxpayerActivityCode || '4711',
    },
    buyer: {
      type: 'P',
      id: invoice.customer?.nationalId || '',
      name: invoice.customer?.name || 'Walk-in Customer',
      mobileNumber: invoice.customer?.phone || '',
    },
    itemData,
    totalSales: r2(Number(invoice.subtotal)),
    totalCommercialDiscount,
    netAmount,
    totalAmount,
    taxTotals: [
      {
        taxType: 'T1',
        amount: r2(Number(invoice.totalTax)),
      },
    ],
    paymentMethod: 'C',
  };
};
