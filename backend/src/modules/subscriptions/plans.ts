import { env } from '../../config/env';
import { SubscriptionPlan } from './subscription.entity';

export type BillingPeriod = 'monthly' | 'yearly';

export type PlanFeature =
  | 'etaPortal'
  | 'taxReturns'
  | 'bulkImport'
  | 'pos'
  | 'recurring'
  | 'paymentLinks'
  | 'whatsapp'
  | 'firmManagement';

export const PLAN_FEATURES: Record<SubscriptionPlan, Record<PlanFeature, boolean>> = {
  [SubscriptionPlan.TRIAL]: {
    etaPortal: true,
    taxReturns: true,
    bulkImport: true,
    pos: true,
    recurring: true,
    paymentLinks: true,
    whatsapp: true,
    firmManagement: true,
  },
  [SubscriptionPlan.STARTER]: {
    etaPortal: false,
    taxReturns: false,
    bulkImport: false,
    pos: false,
    recurring: false,
    paymentLinks: true,
    whatsapp: true,
    firmManagement: false,
  },
  [SubscriptionPlan.PROFESSIONAL]: {
    etaPortal: true,
    taxReturns: true,
    bulkImport: true,
    pos: true,
    recurring: true,
    paymentLinks: true,
    whatsapp: true,
    firmManagement: false,
  },
  [SubscriptionPlan.ENTERPRISE]: {
    etaPortal: true,
    taxReturns: true,
    bulkImport: true,
    pos: true,
    recurring: true,
    paymentLinks: true,
    whatsapp: true,
    firmManagement: true,
  },
};

export interface PlanLimits {
  maxUsers: number | null;
  maxPosDevices: number | null;
  maxCompanies: number | null;
}

export const PLAN_LIMITS: Record<SubscriptionPlan, PlanLimits> = {
  [SubscriptionPlan.TRIAL]: {
    maxUsers: null,
    maxPosDevices: null,
    maxCompanies: 3,
  },
  [SubscriptionPlan.STARTER]: {
    maxUsers: 3,
    maxPosDevices: 0,
    maxCompanies: 1,
  },
  [SubscriptionPlan.PROFESSIONAL]: {
    maxUsers: null,
    maxPosDevices: 1,
    maxCompanies: 1,
  },
  [SubscriptionPlan.ENTERPRISE]: {
    maxUsers: null,
    maxPosDevices: 5,
    maxCompanies: 100,
  },
};

export interface PlanCatalogEntry {
  id: Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL>;
  name: string;
  invoiceQuota: number;
  prices: Record<BillingPeriod, number>;
  originalPrices?: Record<BillingPeriod, number>;
  currency: string;
  discountPercent?: number;
  features: Record<PlanFeature, boolean>;
  limits: PlanLimits;
}

/**
 * Canonical, server-side source of truth for paid plans. The landing page and
 * /checkout both pull these prices from /subscriptions/plans — billing always
 * uses this table.
 *
 * Prices are set competitively for the Egyptian market (annual headline pricing
 * with built-in launch discounts). Set `LAUNCH_DISCOUNT_PERCENT` in the
 * environment to layer an extra promo on top.
 */
const BASE_PRICES: Record<
  Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL>,
  {
    quota: number;
    name: string;
    monthly: number;
    yearly: number;
    originalMonthly: number;
    originalYearly: number;
    discountPercent: number;
  }
> = {
  [SubscriptionPlan.STARTER]: {
    name: 'Starter',
    quota: 200,
    monthly: 25,
    yearly: 249,
    originalMonthly: 40,
    originalYearly: 400,
    discountPercent: 38,
  },
  [SubscriptionPlan.PROFESSIONAL]: {
    name: 'Professional',
    quota: 1_000,
    monthly: 79,
    yearly: 799,
    originalMonthly: 120,
    originalYearly: 1_200,
    discountPercent: 33,
  },
  [SubscriptionPlan.ENTERPRISE]: {
    name: 'Enterprise',
    quota: 10_000,
    monthly: 249,
    yearly: 2_499,
    originalMonthly: 350,
    originalYearly: 4_000,
    discountPercent: 38,
  },
};

const round = (n: number) => Math.round(n);

const applyLaunchDiscount = (
  prices: { monthly: number; yearly: number },
  percent: number,
): { monthly: number; yearly: number } => ({
  monthly: round(prices.monthly * (1 - percent / 100)),
  yearly: round(prices.yearly * (1 - percent / 100)),
});

const buildCatalog = (): Record<
  Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL>,
  PlanCatalogEntry
> => {
  const discount = Math.min(Math.max(env.LAUNCH_DISCOUNT_PERCENT, 0), 90);
  const entries = Object.entries(BASE_PRICES) as [
    Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL>,
    (typeof BASE_PRICES)[keyof typeof BASE_PRICES],
  ][];

  return entries.reduce(
    (acc, [id, base]) => {
      const current = { monthly: base.monthly, yearly: base.yearly };
      const effective =
        discount > 0 ? applyLaunchDiscount(current, discount) : current;
      const original = {
        monthly: base.originalMonthly,
        yearly: base.originalYearly,
      };
      acc[id] = {
        id,
        name: base.name,
        invoiceQuota: base.quota,
        prices: effective,
        originalPrices: original,
        discountPercent: discount > 0 ? discount : base.discountPercent,
        currency: 'EGP',
        features: PLAN_FEATURES[id],
        limits: PLAN_LIMITS[id],
      };
      return acc;
    },
    {} as Record<Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL>, PlanCatalogEntry>,
  );
};

export const PLAN_CATALOG = buildCatalog();

export function isPaidPlanId(
  plan: string,
): plan is Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL> {
  return (
    plan === SubscriptionPlan.STARTER ||
    plan === SubscriptionPlan.PROFESSIONAL ||
    plan === SubscriptionPlan.ENTERPRISE
  );
}

export function planPrice(
  plan: Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL>,
  billing: BillingPeriod,
): number {
  return PLAN_CATALOG[plan].prices[billing];
}

export const POINTS_COST = {
  invoice: 4,
  receipt: 1,
} as const;

export const ADDON_CATALOG = [
  {
    id: 'extra_pos',
    nameAr: 'نقطة بيع POS إضافية',
    nameEn: 'Extra POS Device',
    priceEgpYearly: 400,
    unit: 'pos/year',
  },
  {
    id: 'extra_invoices_5k',
    nameAr: 'باقة +5,000 فاتورة إضافية',
    nameEn: '+5,000 Extra Invoices Pack',
    priceEgpYearly: 450,
    unit: 'pack/year',
  },
  {
    id: 'team_onboarding',
    nameAr: 'تهيئة وتدريب مخصص للفريق',
    nameEn: 'Dedicated Team Onboarding',
    priceEgpYearly: 500,
    unit: 'one-time',
  },
] as const;
