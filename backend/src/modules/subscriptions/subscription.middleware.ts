import { RequestHandler } from 'express';

import { HttpError } from '../../common/errors/HttpError';
import { quotaService } from './quota.service';
import { subscriptionService } from './subscription.service';
import { PLAN_FEATURES, PlanFeature } from './plans';
import { SubscriptionPlan } from './subscription.entity';

/**
 * Gate that blocks billable write operations when the tenant has no active
 * subscription (or it has expired). Read-only endpoints intentionally stay
 * open so users can still review historical data after expiry.
 */
export const requireActiveSubscription: RequestHandler = async (req, _res, next) => {
  if (!req.user) return next(HttpError.unauthorized());
  try {
    await quotaService.assertActiveSubscription(req.user.companyId);
    return next();
  } catch (err) {
    return next(err);
  }
};

/**
 * Gate that restricts a route to subscription plans that include `feature`.
 */
export const requireFeature = (feature: PlanFeature): RequestHandler => {
  return async (req, _res, next) => {
    if (!req.user) return next(HttpError.unauthorized());
    try {
      const sub = await subscriptionService.getActive(req.user.companyId);
      const plan = sub?.plan ?? SubscriptionPlan.TRIAL;
      if (!PLAN_FEATURES[plan][feature]) {
        return next(
          HttpError.forbidden(
            'هذه الميزة غير متاحة في باقتك الحالية — يرجى ترقية الاشتراك من الإعدادات',
          ),
        );
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
};
