'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { useFormatters, useT } from '@/lib/i18n';

interface CheckoutPublic {
  token: string;
  plan: string;
  planName: string;
  billingPeriod: 'monthly' | 'yearly';
  invoiceQuota: number | null;
  amount: number;
  currency: string;
  status: 'pending' | 'paid' | 'cancelled' | 'expired';
  provider: 'paymob' | 'mock';
  providerRef?: string | null;
  checkoutUrl?: string;
  paidAt?: string;
  expiresAt?: string;
  company: { name: string; logoUrl?: string };
}

/**
 * Landing page after returning from Paymob (real flow) or when the mock
 * checkout URL points at us directly. Polls the public subscription
 * endpoint every few seconds while still pending, so the screen flips to
 * "Subscription activated" automatically once the webhook fires.
 */
export default function CheckoutCompletePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-muted/30 px-4 py-10">
          <div className="mx-auto max-w-md">
            <Skeleton className="h-72 w-full" />
          </div>
        </div>
      }
    >
      <CompleteInner />
    </Suspense>
  );
}

function CompleteInner() {
  const t = useT();
  const { formatCurrency, formatDate } = useFormatters();
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [polling, setPolling] = useState(false);
  const [senderPhone, setSenderPhone] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [receiptName, setReceiptName] = useState<string>('');

  const INSTAPAY_NUMBER = '01555075083';

  const onSelectReceipt = (file?: File | null) => {
    if (!file) {
      setReceiptDataUrl('');
      setReceiptName('');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('حجم الصورة كبير جدًا (الحد الأقصى 4 ميجا)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptDataUrl(reader.result);
        setReceiptName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const query = useQuery({
    queryKey: ['checkout-public', token],
    queryFn: async () =>
      (
        await api.get<{ data: CheckoutPublic }>(`/public/subscription/${token}`)
      ).data.data,
    enabled: !!token,
    refetchInterval: polling ? 2_500 : false,
  });

  const submitInstapay = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/public/subscription/${token}/submit-instapay`, {
          senderPhone,
          referenceNumber: referenceNumber || undefined,
          receiptDataUrl: receiptDataUrl || undefined,
        })
      ).data,
    onSuccess: () => {
      toast.success('تم تسجيل طلب التحويل بنجاح — جاري المراجعة والتفعيل');
      setPolling(true);
      query.refetch();
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'يرجى التأكد من رقم الموبايل'),
  });

  useEffect(() => {
    if (query.data?.status === 'paid') setPolling(false);
    if (query.data?.status === 'pending') setPolling(true);
  }, [query.data?.status]);

  if (!token) {
    return (
      <Shell>
        <Card>
          <CardContent className="p-8 text-center">
            <XCircle className="mx-auto mb-3 h-10 w-10 text-destructive" />
            <p className="font-medium">{t('checkout.missingToken')}</p>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  const data = query.data;

  return (
    <Shell>
      {!data && query.isLoading && <Skeleton className="h-72 w-full" />}

      {!data && !query.isLoading && (
        <Card>
          <CardContent className="p-8 text-center">
            <XCircle className="mx-auto mb-3 h-10 w-10 text-destructive" />
            <p className="font-medium">{t('checkout.notFound')}</p>
          </CardContent>
        </Card>
      )}

      {data && (
        <Card className="overflow-hidden">
          <CardHeader className="bg-primary/5 text-center">
            <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="h-3 w-3" />
              {data.company.name}
            </div>
            <CardTitle className="mt-2 text-lg">{t('checkout.completeTitle')}</CardTitle>
          </CardHeader>

          <CardContent className="space-y-5 p-6">
            {/* Amount header */}
            <div className="rounded-xl border border-border bg-muted/40 p-5 text-center">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                {t('checkout.amount')}
              </div>
              <div className="mt-1 text-3xl font-extrabold">
                {formatCurrency(data.amount, data.currency)}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {data.planName}{' '}
                <span className="opacity-70">
                  · {t(`landing.billing.${data.billingPeriod}`)}
                </span>
              </div>
            </div>

            {/* Status detail rows */}
            <div className="space-y-2 text-sm">
              <Row
                label={t('checkout.plan')}
                value={<span className="font-medium">{data.planName}</span>}
              />
              {data.invoiceQuota && (
                <Row
                  label={t('checkout.quota')}
                  value={t('landing.plan.quota', {
                    count: data.invoiceQuota.toLocaleString(),
                  })}
                />
              )}
              <Row
                label={t('checkout.status')}
                value={<StatusBadge status={data.status} />}
              />
              {data.paidAt && (
                <Row
                  label={t('checkout.paidOn')}
                  value={formatDate(data.paidAt)}
                />
              )}
            </div>

            {/* Action zone */}
            {data.status === 'paid' && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
                <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
                <div className="font-semibold">{t('checkout.success')}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('checkout.successSub')}
                </p>
                <Button asChild className="mt-4 w-full">
                  <Link href="/dashboard">
                    {t('checkout.goDashboard')}
                    <ArrowRight className="ms-2 h-4 w-4 rtl-flip" />
                  </Link>
                </Button>
              </div>
            )}

            {data.status === 'pending' && (
              <div className="space-y-4">
                {data.provider === 'mock' ? (
                  <div className="space-y-4 rounded-xl border border-primary/25 bg-primary/5 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold">الدفع عبر InstaPay</p>
                        <p className="text-xs text-muted-foreground">
                          حوّل المبلغ على الرقم التالي ثم أدخل بيانات التحويل للتفعيل الفوري:
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border bg-background px-3 py-2.5">
                      <div>
                        <span className="text-[11px] text-muted-foreground">رقم InstaPay</span>
                        <p className="font-mono text-base font-extrabold tracking-wide text-primary">
                          {INSTAPAY_NUMBER}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          navigator.clipboard.writeText(INSTAPAY_NUMBER);
                          toast.success('تم نسخ رقم InstaPay');
                        }}
                      >
                        <Copy className="me-1.5 h-3.5 w-3.5" />
                        نسخ
                      </Button>
                    </div>

                    {data.providerRef?.startsWith('INSTAPAY:') ? (
                      <div className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-center">
                        <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                          تم استلام بيانات التحويل — جاري المراجعة والتفعيل خلال دقائق
                        </p>
                        <Button asChild variant="outline" size="sm" className="w-full">
                          <a
                            href={`https://wa.me/2${INSTAPAY_NUMBER}?text=${encodeURIComponent(
                              `السلام عليكم، قمت بتحويل مبلغ ${data.amount} ${data.currency} عبر InstaPay لاشتراك باقة ${data.planName} (${data.company.name}) - كود الطلب: ${data.token}`,
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <MessageCircle className="me-2 h-4 w-4 text-emerald-600" />
                            إرسال صورة التحويل على واتساب لتسريع التفعيل
                          </a>
                        </Button>
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitInstapay.mutate();
                        }}
                        className="space-y-3"
                      >
                        <div className="space-y-1.5">
                          <Label className="text-xs">رقم الموبايل / عنوان InstaPay المحوّل منه</Label>
                          <Input
                            required
                            placeholder="01012345678"
                            value={senderPhone}
                            onChange={(e) => setSenderPhone(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">رقم العملية المرجعي (اختياري)</Label>
                          <Input
                            placeholder="مثال: 4123456789"
                            value={referenceNumber}
                            onChange={(e) => setReferenceNumber(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">صورة إيصال التحويل (إجباري)</Label>
                          <Input
                            required
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => onSelectReceipt(e.target.files?.[0])}
                          />
                          {receiptName && (
                            <p className="text-[11px] text-emerald-600">تم إرفاق: {receiptName}</p>
                          )}
                        </div>
                        <Button
                          type="submit"
                          className="w-full"
                          disabled={
                            submitInstapay.isPending ||
                            !senderPhone.trim() ||
                            !receiptDataUrl
                          }
                        >
                          {submitInstapay.isPending ? (
                            <Loader2 className="me-2 h-4 w-4 animate-spin" />
                          ) : (
                            <CreditCard className="me-2 h-4 w-4" />
                          )}
                          تأكيد إرسال التحويل
                        </Button>
                      </form>
                    )}
                  </div>
                ) : (
                  data.checkoutUrl && (
                    <Button asChild className="w-full">
                      <a href={data.checkoutUrl}>
                        <CreditCard className="me-2 h-4 w-4" />
                        {t('checkout.payNow')}
                      </a>
                    </Button>
                  )
                )}
                <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
                  <ShieldCheck className="h-3 w-3" />
                  {data.provider === 'mock'
                    ? t('checkout.mockNote')
                    : t('checkout.secure')}
                </p>
              </div>
            )}

            {(data.status === 'expired' || data.status === 'cancelled') && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-center text-sm">
                <p>{t('checkout.unavailable')}</p>
                <Button asChild variant="outline" className="mt-3">
                  <Link href="/#pricing">{t('checkout.tryDifferentPlan')}</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </Shell>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function StatusBadge({
  status,
}: {
  status: 'pending' | 'paid' | 'cancelled' | 'expired';
}) {
  const t = useT();
  const variant: Record<typeof status, 'default' | 'success' | 'muted'> = {
    pending: 'default',
    paid: 'success',
    cancelled: 'muted',
    expired: 'muted',
  };
  return <Badge variant={variant[status]}>{t(`checkout.status.${status}`)}</Badge>;
}

function Shell({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="min-h-screen bg-muted/30 px-4 py-10">
      <div className="mx-auto max-w-md">
        {children}
        <p className="mt-4 text-center text-xs text-muted-foreground">
          {t('checkout.footer')}
        </p>
      </div>
    </div>
  );
}
