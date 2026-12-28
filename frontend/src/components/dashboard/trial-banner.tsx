'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Crown, Sparkles, ArrowLeft, ArrowRight } from 'lucide-react';

import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface SubscriptionMeResponse {
  subscription: {
    id: string;
    plan: 'trial' | 'starter' | 'professional' | 'enterprise';
    status: string;
    endsAt?: string | null;
    invoiceQuota: number;
  } | null;
  usage: {
    active: boolean;
    daysRemaining: number | null;
    invoicesUsed: number;
    invoiceQuota: number;
    invoicesRemaining: number;
    isUnlimited: boolean;
  };
}

export function TrialBanner() {
  const { locale, dir } = useI18n();
  const isAr = locale === 'ar';
  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;

  const { data } = useQuery({
    queryKey: ['subscription-me'],
    queryFn: async () =>
      (await api.get<{ data: SubscriptionMeResponse }>('/subscriptions/me')).data.data,
    staleTime: 5_000,
    refetchOnWindowFocus: true,
  });

  const sub = data?.subscription;
  const usage = data?.usage;
  if (!data || !usage) return null;

  const isTrial = !sub || sub.plan === 'trial';
  const exhausted = !usage.isUnlimited && usage.invoicesRemaining <= 0;
  if (!isTrial && !exhausted) return null;

  const daysLeft = Math.max(0, usage.daysRemaining ?? 14);
  const quota = usage.invoiceQuota || sub?.invoiceQuota || 20;
  const remaining = Math.max(0, usage.invoicesRemaining ?? quota - usage.invoicesUsed);
  const pct = Math.min(100, Math.round((usage.invoicesUsed / Math.max(1, quota)) * 100));

  return (
    <div
      className={cn(
        'mb-6 flex flex-col gap-3 rounded-2xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between',
        exhausted
          ? 'border-destructive/40 bg-destructive/10 text-foreground'
          : 'border-primary/25 bg-gradient-to-l from-primary/10 via-indigo-500/5 to-card',
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
            exhausted ? 'bg-destructive/15 text-destructive' : 'bg-primary/15 text-primary',
          )}
        >
          {exhausted ? <Crown className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <span>
              {exhausted
                ? isAr
                  ? 'انتهى رصيد الفواتير في باقتك الحالية'
                  : 'Your invoice quota is exhausted'
                : isAr
                  ? `أنت في التجربة المجانية — متبقي ${daysLeft} يوم و ${remaining} من أصل ${quota} فاتورة`
                  : `Free Trial — ${daysLeft} days & ${remaining} of ${quota} invoices left`}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {isAr
              ? 'الباقات تبدأ من 249 ج.م/سنة — دفع فوري عبر InstaPay (01555075083) أو Paymob.'
              : 'Plans start at 249 EGP/year — instant payment via InstaPay (01555075083) or Paymob.'}
          </p>
          <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                exhausted ? 'bg-destructive' : 'bg-primary',
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      <Button asChild size="sm" className="shrink-0 shadow-sm">
        <Link href="/checkout?plan=professional&billing=yearly">
          {isAr ? 'اشترك الآن' : 'Subscribe Now'}
          <ArrowIcon className="ms-1.5 h-4 w-4 rtl-flip" />
        </Link>
      </Button>
    </div>
  );
}
