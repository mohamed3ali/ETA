import { Router, RequestHandler } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { validate } from '../../common/middleware/validate';
import { requireAuth } from '../auth/auth.middleware';
import { env } from '../../config/env';
import { HttpError } from '../../common/errors/HttpError';
import { subscriptionService } from './subscription.service';
import { quotaService } from './quota.service';
import { startCheckoutSchema } from './subscription.dto';
import { PLAN_CATALOG, ADDON_CATALOG, POINTS_COST, PLAN_FEATURES } from './plans';
import { SubscriptionPlan } from './subscription.entity';

export const subscriptionRouter = Router();

/**
 * Public plan catalog — exposed without auth so the marketing site can
 * pull canonical pricing if it wants to. The router-level requireAuth
 * below is applied to the other routes.
 */
subscriptionRouter.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: subscriptionService.catalog() });
  }),
);

subscriptionRouter.get(
  '/addons',
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: { addons: ADDON_CATALOG, pointsCost: POINTS_COST } });
  }),
);

subscriptionRouter.use(requireAuth);

/**
 * Current company's active subscription enriched with quota usage and the
 * matching plan catalog entry. The frontend Settings page renders this
 * directly — see `frontend/src/app/(dashboard)/settings/page.tsx`.
 */
subscriptionRouter.get(
  '/me',
  asyncHandler(async (req, res) => {
    const sub = await subscriptionService.getActive(req.user!.companyId);
    const usage = await quotaService.getUsage(req.user!.companyId);
    const catalogEntry =
      sub && sub.plan !== SubscriptionPlan.TRIAL
        ? PLAN_CATALOG[sub.plan as Exclude<SubscriptionPlan, SubscriptionPlan.TRIAL>]
        : null;
    const features = sub
      ? PLAN_FEATURES[sub.plan]
      : PLAN_FEATURES[SubscriptionPlan.TRIAL];
    res.json({
      success: true,
      data: {
        subscription: sub,
        usage,
        catalog: catalogEntry,
        features,
      },
    });
  }),
);

/**
 * Lightweight quota-only endpoint, suitable for polling from UI badges.
 */
subscriptionRouter.get(
  '/usage',
  asyncHandler(async (req, res) => {
    const usage = await quotaService.getUsage(req.user!.companyId);
    res.json({ success: true, data: usage });
  }),
);

/**
 * Start a new checkout session. The frontend immediately redirects the
 * user to the returned `checkoutUrl` (Paymob hosted page in production
 * mode, or our own `/checkout/complete?token=...` page in mock mode).
 */
subscriptionRouter.post(
  '/checkout',
  validate(startCheckoutSchema),
  asyncHandler(async (req, res) => {
    const checkout = await subscriptionService.startCheckout(
      req.user!.companyId,
      req.user!.sub,
      req.body,
    );
    res.status(201).json({
      success: true,
      data: {
        token: checkout.token,
        checkoutUrl: checkout.checkoutUrl,
        provider: checkout.provider,
        amount: Number(checkout.amount),
        currency: checkout.currency,
      },
    });
  }),
);

subscriptionRouter.post(
  '/checkout/:id/cancel',
  asyncHandler(async (req, res) => {
    const co = await subscriptionService.cancelCheckout(req.user!.companyId, req.params.id);
    res.json({ success: true, data: co });
  }),
);

const requirePlatformAdmin: RequestHandler = (req, _res, next) => {
  const admins = env.ADMIN_EMAILS.split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!req.user?.email || !admins.includes(req.user.email.toLowerCase())) {
    return next(HttpError.forbidden('غير مصرح لك بالوصول إلى إدارة الاشتراكات'));
  }
  return next();
};

subscriptionRouter.get(
  '/admin/checkouts',
  requirePlatformAdmin,
  asyncHandler(async (_req, res) => {
    const data = await subscriptionService.listAdminCheckouts();
    res.json({ success: true, data });
  }),
);

subscriptionRouter.post(
  '/admin/checkouts/:token/approve',
  requirePlatformAdmin,
  asyncHandler(async (req, res) => {
    const co = await subscriptionService.markCheckoutPaid(req.params.token, {
      providerRef: 'INSTAPAY_APPROVED',
    });
    res.json({ success: true, data: co });
  }),
);

subscriptionRouter.post(
  '/admin/checkouts/:token/reject',
  requirePlatformAdmin,
  asyncHandler(async (req, res) => {
    const co = await subscriptionService.rejectCheckout(req.params.token);
    res.json({ success: true, data: co });
  }),
);

subscriptionRouter.get(
  '/admin/companies',
  requirePlatformAdmin,
  asyncHandler(async (_req, res) => {
    const data = await subscriptionService.listAdminCompanies();
    res.json({ success: true, data });
  }),
);

subscriptionRouter.post(
  '/admin/companies/:companyId/subscription',
  requirePlatformAdmin,
  validate(
    z.object({
      action: z.enum(['activate', 'suspend']),
      plan: z.nativeEnum(SubscriptionPlan).optional(),
      billingPeriod: z.enum(['monthly', 'yearly']).optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const data = await subscriptionService.adminSetCompanySubscription(
      req.params.companyId,
      req.body,
    );
    res.json({ success: true, data });
  }),
);

subscriptionRouter.delete(
  '/admin/checkouts/:token',
  requirePlatformAdmin,
  asyncHandler(async (req, res) => {
    const data = await subscriptionService.deleteAdminCheckout(req.params.token);
    res.json({ success: true, data });
  }),
);

subscriptionRouter.delete(
  '/admin/companies/:companyId',
  requirePlatformAdmin,
  asyncHandler(async (req, res) => {
    const data = await subscriptionService.deleteAdminCompany(
      req.params.companyId,
      req.user!.companyId,
      req.user!.sub,
    );
    res.json({ success: true, data });
  }),
);
