'use client';

import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import dayjs from 'dayjs';
import { toast } from 'sonner';

import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useFormatters, useT } from '@/lib/i18n';

interface Item {
  productId?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  taxType?: 'T1' | 'T2' | 'T3' | 'T4';
  taxSubType?: string;
  withholdingRate?: number;
  etaItemCode?: string;
  unitType?: string;
}

interface Customer {
  id: string;
  name: string;
}
interface Product {
  id: string;
  name: string;
  sku: string;
  unitPrice: number;
  taxRate: number;
  etaItemCode?: string;
  unitType?: string;
}
interface Branch {
  id: string;
  name: string;
  code: string;
}

const blankItem: Item = {
  description: '',
  quantity: 1,
  unitPrice: 0,
  discount: 0,
  taxRate: 14,
  taxType: 'T1',
  taxSubType: 'V009',
  withholdingRate: 0,
};

function NewInvoiceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useT();
  const { formatCurrency } = useFormatters();
  const isReceipt = searchParams?.get('type') === 'r';
  const [docType, setDocType] = useState<'i' | 'c' | 'd' | 'r'>(isReceipt ? 'r' : 'i');
  const [referencedEtaUuid, setReferencedEtaUuid] = useState('');
  const [extraDiscount, setExtraDiscount] = useState<number>(0);
  const [customerId, setCustomerId] = useState<string>('');
  const [branchId, setBranchId] = useState<string>('');
  const [issueDate, setIssueDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [dueDate, setDueDate] = useState('');
  const [currency, setCurrency] = useState('EGP');
  const [exchangeRate, setExchangeRate] = useState<number>(1);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<Item[]>([{ ...blankItem }]);

  const customers = useQuery({
    queryKey: ['customers-all'],
    queryFn: async () =>
      (await api.get('/customers', { params: { limit: 200 } })).data
        .items as Customer[],
  });
  const products = useQuery({
    queryKey: ['products-all'],
    queryFn: async () =>
      (await api.get('/products', { params: { limit: 200 } })).data
        .items as Product[],
  });
  const branches = useQuery({
    queryKey: ['branches-options'],
    queryFn: async () => (await api.get<{ data: Branch[] }>('/branches')).data.data,
  });
  const recentInvoices = useQuery({
    queryKey: ['invoices-for-ref'],
    enabled: docType === 'c' || docType === 'd',
    queryFn: async () =>
      (await api.get('/invoices', { params: { limit: 50 } })).data.items as Array<{
        id: string;
        invoiceNumber: string;
        etaUuid?: string;
      }>,
  });

  const totals = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let totalWithholding = 0;
    items.forEach((it) => {
      const gross = Number(it.quantity) * Number(it.unitPrice);
      const net = gross - Number(it.discount || 0);
      const tax = (net * Number(it.taxRate || 0)) / 100;
      const wht = it.taxType === 'T4' ? 0 : (net * Number(it.withholdingRate || 0)) / 100;
      subtotal += gross;
      totalDiscount += Number(it.discount || 0);
      totalTax += it.taxType === 'T4' ? -tax : tax;
      totalWithholding += wht;
    });
    const extraDisc = Math.max(0, Number(extraDiscount || 0));
    return {
      subtotal,
      totalDiscount,
      totalTax,
      totalWithholding,
      extraDisc,
      total: Math.max(0, subtotal - totalDiscount + totalTax - totalWithholding - extraDisc),
    };
  }, [items, extraDiscount]);

  const setItem = (i: number, patch: Partial<Item>) =>
    setItems((arr) => arr.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

  const onPickProduct = (i: number, productId: string) => {
    const p = products.data?.find((x) => x.id === productId);
    if (!p) return;
    setItem(i, {
      productId,
      description: p.name,
      unitPrice: Number(p.unitPrice),
      taxRate: Number(p.taxRate),
      etaItemCode: p.etaItemCode,
      unitType: p.unitType ?? 'EA',
    });
  };

  const create = useMutation({
    mutationFn: async () => {
      const payload = {
        type: docType,
        customerId,
        branchId: branchId || undefined,
        issueDate,
        dueDate: isReceipt ? undefined : dueDate || undefined,
        currency,
        exchangeRate: currency === 'EGP' ? 1 : Number(exchangeRate || 1),
        extraDiscount: Math.max(0, Number(extraDiscount || 0)),
        referencedEtaUuid:
          docType === 'c' || docType === 'd'
            ? referencedEtaUuid.trim() || undefined
            : undefined,
        notes: notes || undefined,
        items: items.map((it) => ({
          productId: it.productId,
          description: it.description,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          discount: Number(it.discount || 0),
          taxRate: Number(it.taxRate || 0),
          taxType: it.taxType ?? 'T1',
          taxSubType: it.taxSubType,
          withholdingRate: it.taxType === 'T4' ? 0 : Number(it.withholdingRate || 0),
          unitType: it.unitType ?? 'EA',
          etaItemCode: it.etaItemCode,
        })),
      };
      return (await api.post('/invoices', payload)).data.data;
    },
    onSuccess: (inv) => {
      toast.success(isReceipt ? t('newReceipt.created') : t('newInvoice.created'));
      router.push(`/invoices/${inv.id}`);
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? t('newInvoice.failed')),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">
          {isReceipt ? t('newReceipt.title') : t('newInvoice.title')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isReceipt ? t('newReceipt.subtitle') : t('newInvoice.subtitle')}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('newInvoice.lineItems')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {items.map((it, idx) => {
              const gross = Number(it.quantity || 0) * Number(it.unitPrice || 0);
              const net = gross - Number(it.discount || 0);
              const tax = (net * Number(it.taxRate || 0)) / 100;
              const wht = it.taxType === 'T4' ? 0 : (net * Number(it.withholdingRate || 0)) / 100;
              const lineTotal = it.taxType === 'T4' ? net - tax : net + tax - wht;

              return (
                <div key={idx} className="space-y-3 rounded-xl border bg-muted/20 p-4">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      البند #{idx + 1}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-primary">
                        الإجمالي: {formatCurrency(lineTotal)}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        disabled={items.length === 1}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <Label className="text-xs">{t('newInvoice.product')}</Label>
                      <Select
                        value={it.productId ?? ''}
                        onValueChange={(v) => onPickProduct(idx, v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={t('newInvoice.productPh')} />
                        </SelectTrigger>
                        <SelectContent>
                          {products.data?.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name} ({p.sku})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-7">
                      <Label className="text-xs">{t('newInvoice.description')}</Label>
                      <Input
                        value={it.description}
                        onChange={(e) => setItem(idx, { description: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                    <div>
                      <Label className="text-xs">{t('newInvoice.qty')}</Label>
                      <Input
                        dir="ltr"
                        type="number"
                        step="0.01"
                        value={it.quantity}
                        onChange={(e) => setItem(idx, { quantity: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">{t('newInvoice.price')}</Label>
                      <Input
                        dir="ltr"
                        type="number"
                        step="0.01"
                        value={it.unitPrice}
                        onChange={(e) => setItem(idx, { unitPrice: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">{t('newInvoice.discount')}</Label>
                      <Input
                        dir="ltr"
                        type="number"
                        step="0.01"
                        min="0"
                        value={it.discount}
                        onChange={(e) => setItem(idx, { discount: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">نوع الضريبة</Label>
                      <Select
                        value={
                          it.taxType === 'T4'
                            ? 'T4'
                            : it.taxType === 'T2'
                              ? 'T2'
                              : Number(it.taxRate) === 0
                                ? 'V001'
                                : 'T1'
                        }
                        onValueChange={(v) => {
                          if (v === 'V001') {
                            setItem(idx, { taxType: 'T1', taxSubType: 'V001', taxRate: 0 });
                          } else if (v === 'T4') {
                            setItem(idx, { taxType: 'T4', taxSubType: 'W001', taxRate: 1 });
                          } else if (v === 'T2') {
                            setItem(idx, { taxType: 'T2', taxSubType: 'Tbl01', taxRate: 5 });
                          } else {
                            setItem(idx, { taxType: 'T1', taxSubType: 'V009', taxRate: 14 });
                          }
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="T1">ق.م 14% (T1)</SelectItem>
                          <SelectItem value="V001">معفى 0% (V001)</SelectItem>
                          <SelectItem value="T4">خصم وتحصيل (T4)</SelectItem>
                          <SelectItem value="T2">ضريبة جدول (T2)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">{t('newInvoice.vat')}</Label>
                      <Input
                        dir="ltr"
                        type="number"
                        step="0.01"
                        value={it.taxRate}
                        onChange={(e) => setItem(idx, { taxRate: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">خصم من المنبع T4</Label>
                      <Select
                        disabled={it.taxType === 'T4'}
                        value={String(it.withholdingRate ?? 0)}
                        onValueChange={(v) => setItem(idx, { withholdingRate: Number(v) })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">بدون (0%)</SelectItem>
                          <SelectItem value="1">1%</SelectItem>
                          <SelectItem value="3">3%</SelectItem>
                          <SelectItem value="5">5%</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              );
            })}
            <Button variant="outline" onClick={() => setItems([...items, { ...blankItem }])}>
              <Plus className="me-2 h-4 w-4" /> {t('newInvoice.addLine')}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('newInvoice.details')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>{t('newInvoice.customer')}</Label>
              <Select value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger>
                  <SelectValue placeholder={t('newInvoice.customerPh')} />
                </SelectTrigger>
                <SelectContent>
                  {customers.data?.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>العملة</Label>
                <Select
                  value={currency}
                  onValueChange={(v) => {
                    setCurrency(v);
                    if (v === 'EGP') setExchangeRate(1);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EGP">جنيه مصري (EGP)</SelectItem>
                    <SelectItem value="USD">دولار أمريكي (USD)</SelectItem>
                    <SelectItem value="EUR">يورو (EUR)</SelectItem>
                    <SelectItem value="SAR">ريال سعودي (SAR)</SelectItem>
                    <SelectItem value="AED">درهم إماراتي (AED)</SelectItem>
                    <SelectItem value="GBP">جنيه إسترليني (GBP)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {currency !== 'EGP' && (
                <div>
                  <Label>سعر الصرف (بالجنيه)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(Number(e.target.value))}
                  />
                </div>
              )}
            </div>
            {(branches.data?.length ?? 0) > 0 && (
              <div>
                <Label>{t('newInvoice.branch')}</Label>
                <Select value={branchId} onValueChange={setBranchId}>
                  <SelectTrigger>
                    <SelectValue placeholder={t('newInvoice.branchPh')} />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.data?.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className={isReceipt ? '' : 'grid grid-cols-2 gap-2'}>
              <div>
                <Label>{t('newInvoice.issueDate')}</Label>
                <Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              </div>
              {!isReceipt && (
                <div>
                  <Label>{t('newInvoice.dueDate')}</Label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              )}
            </div>
            {!isReceipt && (
              <div className="space-y-2">
                <Label>نوع المستند</Label>
                <Select
                  value={docType}
                  onValueChange={(v) => setDocType(v as 'i' | 'c' | 'd')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="i">فاتورة ضريبية (I)</SelectItem>
                    <SelectItem value="c">إشعار دائن (C)</SelectItem>
                    <SelectItem value="d">إشعار مدين (D)</SelectItem>
                  </SelectContent>
                </Select>
                {(docType === 'c' || docType === 'd') && (
                  <div className="space-y-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5">
                    <Label className="text-xs font-semibold">
                      UUID الفاتورة الأصلية (مرجع الضرائب)
                    </Label>
                    {(recentInvoices.data?.filter((x) => x.etaUuid).length ?? 0) > 0 && (
                      <Select
                        value=""
                        onValueChange={(uuid) => setReferencedEtaUuid(uuid)}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="اختر فاتورة مرسلة..." />
                        </SelectTrigger>
                        <SelectContent>
                          {recentInvoices.data
                            ?.filter((x) => x.etaUuid)
                            .map((inv) => (
                              <SelectItem key={inv.id} value={inv.etaUuid!}>
                                #{inv.invoiceNumber} — {inv.etaUuid!.slice(0, 14)}...
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    )}
                    <Input
                      className="h-8 font-mono text-xs"
                      placeholder="الصق UUID الفاتورة الأصلية"
                      value={referencedEtaUuid}
                      onChange={(e) => setReferencedEtaUuid(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <Label>{t('newInvoice.notes')}</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
            </div>

            <div>
              <Label className="text-xs">الخصم الإجمالي على الفاتورة</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={extraDiscount}
                onChange={(e) => setExtraDiscount(Number(e.target.value))}
              />
            </div>

            <div className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('newInvoice.subtotal')}</span>
                <span>{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('newInvoice.discount')}</span>
                <span>-{formatCurrency(totals.totalDiscount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('newInvoice.totalVat')}</span>
                <span>{formatCurrency(totals.totalTax)}</span>
              </div>
              {totals.totalWithholding > 0 && (
                <div className="flex justify-between text-amber-600">
                  <span>خصم من المنبع (T4)</span>
                  <span>-{formatCurrency(totals.totalWithholding)}</span>
                </div>
              )}
              {totals.extraDisc > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>الخصم الإجمالي</span>
                  <span>-{formatCurrency(totals.extraDisc)}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t pt-2 font-semibold">
                <span>{t('newInvoice.total')}</span>
                <span>{formatCurrency(totals.total)}</span>
              </div>
            </div>

            <Button
              className="w-full"
              disabled={!customerId || items.length === 0 || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : null}
              <span>{isReceipt ? t('newReceipt.saveDraft') : t('newInvoice.saveDraft')}</span>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function NewInvoicePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <NewInvoiceContent />
    </Suspense>
  );
}
