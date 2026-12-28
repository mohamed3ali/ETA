import fs from 'fs';
import path from 'path';
import { customAlphabet } from 'nanoid';
import dayjs from 'dayjs';

import { AppDataSource } from '../../database/data-source';
import { env } from '../../config/env';
import { HttpError } from '../../common/errors/HttpError';
import { logger } from '../../config/logger';

import { Company, CompanyStatus } from '../companies/company.entity';
import { User } from '../users/user.entity';
import { paymobAdapter } from '../payment-links/paymob.adapter';

import { Subscription, SubscriptionPlan, SubscriptionStatus } from './subscription.entity';
import {
  SubscriptionCheckout,
  SubscriptionCheckoutProvider,
  SubscriptionCheckoutStatus,
  BillingPeriod,
} from './subscription-checkout.entity';
import { PLAN_CATALOG, isPaidPlanId, planPrice } from './plans';

const subRepo = () => AppDataSource.getRepository(Subscription);
const coRepo = () => AppDataSource.getRepository(SubscriptionCheckout);

const newToken = customAlphabet(
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789',
  32,
);

interface StartCheckoutInput {
  plan: SubscriptionPlan;
  billingPeriod: BillingPeriod;
}

export const subscriptionService = {
  /**
   * Returns the active subscription for a company (or null if none).
   */
  async getActive(companyId: string) {
    return subRepo().findOne({
      where: { companyId, status: SubscriptionStatus.ACTIVE },
      order: { createdAt: 'DESC' },
    });
  },

  /**
   * Returns the public plan catalog (prices + quotas). Safe to expose
   * unauthenticated so the landing page can stay in sync with the backend.
   */
  catalog() {
    return PLAN_CATALOG;
  },

  /**
   * Create a new checkout session for the current company + user. Returns a
   * `checkoutUrl` the frontend should immediately redirect to. When Paymob
   * is configured, this is the hosted Paymob URL; otherwise it points at
   * our public `/checkout/complete?token=...` page where the user can
   * confirm the mock payment.
   */
  async startCheckout(companyId: string, userId: string, input: StartCheckoutInput) {
    if (!isPaidPlanId(input.plan)) {
      throw HttpError.badRequest('Trial plans cannot be purchased — they are auto-assigned.');
    }

    const company = await AppDataSource.getRepository(Company).findOne({
      where: { id: companyId },
    });
    if (!company) throw HttpError.notFound('Company not found');

    const user = await AppDataSource.getRepository(User).findOne({ where: { id: userId } });

    const amount = planPrice(input.plan, input.billingPeriod);
    const catalog = PLAN_CATALOG[input.plan];
    const token = newToken();

    const publicBase = (env.PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const fallbackUrl = `${publicBase}/checkout/complete?token=${token}`;
    const webhookBase = (env.PUBLIC_API_URL || `http://localhost:${env.API_PORT}${env.API_PREFIX}`).replace(
      /\/$/,
      '',
    );
    const webhookUrl = `${webhookBase}/public/subscription/${token}/webhook`;

    let checkoutUrl = fallbackUrl;
    let providerRef: string | null = null;
    let provider: SubscriptionCheckoutProvider = SubscriptionCheckoutProvider.MOCK;

    if (paymobAdapter.isConfigured()) {
      try {
        const intention = await paymobAdapter.createIntention({
          amountMinor: Math.round(amount * 100),
          currency: catalog.currency,
          redirectionUrl: fallbackUrl,
          webhookUrl,
          reference: `SUB-${input.plan.toUpperCase()}-${token.slice(0, 6)}`,
          billing: {
            name: user ? `${user.firstName} ${user.lastName}`.trim() : company.name,
            email: user?.email ?? company.email ?? undefined,
            phone: user?.phone ?? company.phone ?? undefined,
          },
        });
        checkoutUrl = intention.checkoutUrl;
        providerRef = intention.providerRef;
        provider = intention.mock
          ? SubscriptionCheckoutProvider.MOCK
          : SubscriptionCheckoutProvider.PAYMOB;
      } catch (err) {
        logger.error({ err }, 'Paymob subscription intention failed — falling back to mock');
        provider = SubscriptionCheckoutProvider.MOCK;
      }
    }

    const checkout = coRepo().create({
      companyId,
      createdById: userId,
      token,
      plan: input.plan,
      billingPeriod: input.billingPeriod,
      amount,
      currency: catalog.currency,
      status: SubscriptionCheckoutStatus.PENDING,
      provider,
      providerRef,
      checkoutUrl,
      expiresAt: dayjs().add(1, 'day').toDate(),
    });
    await coRepo().save(checkout);

    return checkout;
  },

  /**
   * Public-safe payload describing a checkout session. Used by the
   * post-payment "complete" page so customers can see what they bought.
   */
  async getCheckoutPublic(token: string) {
    const co = await coRepo().findOne({ where: { token } });
    if (!co) throw HttpError.notFound('Checkout session not found');
    const company = await AppDataSource.getRepository(Company).findOne({
      where: { id: co.companyId },
    });

    if (
      co.status === SubscriptionCheckoutStatus.PENDING &&
      co.expiresAt &&
      co.expiresAt < new Date()
    ) {
      co.status = SubscriptionCheckoutStatus.EXPIRED;
      await coRepo().save(co);
    }

    const catalog = PLAN_CATALOG[co.plan as keyof typeof PLAN_CATALOG];

    return {
      token: co.token,
      plan: co.plan,
      planName: catalog?.name ?? co.plan,
      invoiceQuota: catalog?.invoiceQuota ?? null,
      billingPeriod: co.billingPeriod,
      amount: Number(co.amount),
      currency: co.currency,
      status: co.status,
      provider: co.provider,
      providerRef: co.providerRef,
      checkoutUrl: co.checkoutUrl,
      paidAt: co.paidAt,
      expiresAt: co.expiresAt,
      company: company
        ? { name: company.name, logoUrl: company.logoUrl }
        : { name: '—', logoUrl: undefined },
    };
  },

  async getCheckoutByToken(token: string) {
    return coRepo().findOne({ where: { token } });
  },

  async submitInstapay(
    token: string,
    input: { senderPhone: string; referenceNumber?: string; receiptDataUrl: string },
  ) {
    const co = await coRepo().findOne({ where: { token } });
    if (!co) throw HttpError.notFound('طلب الاشتراك غير موجود');
    if (co.status === SubscriptionCheckoutStatus.PAID) {
      return { submitted: true, alreadyPaid: true, providerRef: co.providerRef };
    }

    const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(
      input.receiptDataUrl,
    );
    if (!m) {
      throw HttpError.badRequest('يرجى إرفاق صورة إيصال تحويل صالحة (PNG / JPG / WEBP)');
    }
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 5 * 1024 * 1024) {
      throw HttpError.badRequest('حجم صورة الإيصال يتجاوز 5 ميجابايت');
    }
    const dir = path.join(process.cwd(), 'storage', 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `instapay-${token}.${ext}`), buf);
    co.checkoutUrl = `/api/public/subscription/${token}/receipt`;

    const cleanPhone = input.senderPhone.trim();
    const cleanRef = input.referenceNumber?.trim();
    co.providerRef = `INSTAPAY:${cleanPhone}${cleanRef ? `:${cleanRef}` : ''}`.slice(0, 255);
    await coRepo().save(co);
    logger.info(
      { token, companyId: co.companyId, plan: co.plan, amount: co.amount, providerRef: co.providerRef },
      'InstaPay transfer submitted for manual review',
    );
    return { submitted: true, providerRef: co.providerRef };
  },

  async listAdminCheckouts() {
    const rows = await coRepo().find({
      order: { createdAt: 'DESC' },
      take: 100,
    });
    const companyIds = Array.from(new Set(rows.map((r) => r.companyId)));
    const companies = companyIds.length
      ? await AppDataSource.getRepository(Company)
          .createQueryBuilder('c')
          .where('c.id IN (:...companyIds)', { companyIds })
          .getMany()
      : [];
    const compMap = new Map(companies.map((c) => [c.id, c]));

    return rows.map((r) => {
      const comp = compMap.get(r.companyId);
      const hasReceipt = Boolean(r.checkoutUrl?.includes('/receipt'));
      return {
        id: r.id,
        token: r.token,
        companyId: r.companyId,
        companyName: comp?.name ?? '—',
        companyPhone: comp?.phone ?? null,
        companyEmail: comp?.email ?? null,
        plan: r.plan,
        billingPeriod: r.billingPeriod,
        amount: Number(r.amount),
        currency: r.currency,
        status: r.status,
        provider: r.provider,
        providerRef: r.providerRef,
        hasReceipt,
        createdAt: r.createdAt,
        paidAt: r.paidAt,
      };
    });
  },

  async rejectCheckout(token: string) {
    const co = await coRepo().findOne({ where: { token } });
    if (!co) throw HttpError.notFound('طلب الاشتراك غير موجود');
    if (co.status !== SubscriptionCheckoutStatus.PENDING) {
      throw HttpError.badRequest('لا يمكن رفض طلب غير معلق');
    }
    co.status = SubscriptionCheckoutStatus.CANCELLED;
    return coRepo().save(co);
  },

  async deleteAdminCheckout(token: string) {
    const co = await coRepo().findOne({ where: { token } });
    if (!co) throw HttpError.notFound('طلب الاشتراك غير موجود');
    const dir = path.join(process.cwd(), 'storage', 'uploads');
    for (const ext of ['jpg', 'png', 'webp']) {
      const f = path.join(dir, `instapay-${token}.${ext}`);
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }
    await coRepo().delete({ id: co.id });
    return { deleted: true };
  },

  async deleteAdminCompany(companyId: string, callerCompanyId: string, callerUserId: string) {
    if (companyId === callerCompanyId) {
      throw HttpError.badRequest('لا يمكنك حذف شركتك الحالية');
    }
    const company = await AppDataSource.getRepository(Company).findOne({
      where: { id: companyId },
    });
    if (!company) throw HttpError.notFound('الشركة غير موجودة');

    await AppDataSource.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .delete()
        .from('users')
        .where('companyId = :companyId AND id != :callerUserId', {
          companyId,
          callerUserId,
        })
        .execute();
      await manager.getRepository(Company).delete({ id: companyId });
    });
    return { deleted: true };
  },

  async listAdminCompanies() {
    const companies = await AppDataSource.getRepository(Company).find({
      order: { createdAt: 'DESC' },
      take: 200,
    });
    const subs = await subRepo().find({ order: { createdAt: 'DESC' } });
    const latestSubMap = new Map<string, Subscription>();
    for (const s of subs) {
      if (!latestSubMap.has(s.companyId)) {
        latestSubMap.set(s.companyId, s);
      }
    }
    return companies.map((c) => {
      const s = latestSubMap.get(c.id);
      return {
        id: c.id,
        name: c.name,
        phone: c.phone ?? null,
        email: c.email ?? null,
        companyStatus: c.status,
        operatingMode: c.operatingMode,
        plan: s?.plan ?? SubscriptionPlan.TRIAL,
        subStatus: s?.status ?? SubscriptionStatus.EXPIRED,
        invoiceQuota: s?.invoiceQuota ?? 0,
        invoicesUsed: s?.invoicesUsed ?? 0,
        endsAt: s?.endsAt ?? null,
      };
    });
  },

  async adminSetCompanySubscription(
    companyId: string,
    input: {
      action: 'activate' | 'suspend';
      plan?: SubscriptionPlan;
      billingPeriod?: BillingPeriod;
    },
  ) {
    return AppDataSource.transaction(async (manager) => {
      const company = await manager
        .getRepository(Company)
        .findOne({ where: { id: companyId } });
      if (!company) throw HttpError.notFound('الشركة غير موجودة');

      if (input.action === 'suspend') {
        await manager
          .getRepository(Subscription)
          .createQueryBuilder()
          .update()
          .set({ status: SubscriptionStatus.CANCELLED })
          .where('companyId = :companyId AND status = :status', {
            companyId,
            status: SubscriptionStatus.ACTIVE,
          })
          .execute();
        await manager
          .getRepository(Company)
          .update({ id: companyId }, { status: CompanyStatus.SUSPENDED });
        return { companyId, status: 'suspended' };
      }

      const plan = input.plan ?? SubscriptionPlan.STARTER;
      const billing = input.billingPeriod ?? 'yearly';
      const months = billing === 'yearly' ? 12 : 1;
      const startsAt = dayjs().format('YYYY-MM-DD');
      const endsAt =
        plan === SubscriptionPlan.TRIAL
          ? dayjs().add(14, 'day').format('YYYY-MM-DD')
          : dayjs().add(months, 'month').format('YYYY-MM-DD');

      const catalog = isPaidPlanId(plan) ? PLAN_CATALOG[plan] : null;
      const invoiceQuota = catalog?.invoiceQuota ?? 20;
      const price = catalog ? catalog.prices[billing] : 0;

      await manager
        .getRepository(Subscription)
        .createQueryBuilder()
        .update()
        .set({ status: SubscriptionStatus.EXPIRED, endsAt: startsAt })
        .where('companyId = :companyId AND status = :status', {
          companyId,
          status: SubscriptionStatus.ACTIVE,
        })
        .execute();

      const sub = manager.getRepository(Subscription).create({
        companyId,
        plan,
        status: SubscriptionStatus.ACTIVE,
        startsAt,
        endsAt,
        invoiceQuota,
        price,
      });
      await manager.getRepository(Subscription).save(sub);
      await manager
        .getRepository(Company)
        .update({ id: companyId }, { status: CompanyStatus.ACTIVE });

      return { companyId, status: 'active', plan, invoiceQuota, endsAt };
    });
  },

  /**
   * Finalize a checkout: mark paid, activate (or create) the matching
   * Subscription row, expire the company's TRIAL, and bump the company's
   * status to ACTIVE. Idempotent — calling twice for the same token is a
   * no-op after the first success.
   */
  async markCheckoutPaid(token: string, source: { providerRef?: string; mock?: boolean }) {
    return AppDataSource.transaction(async (manager) => {
      const co = await manager
        .getRepository(SubscriptionCheckout)
        .findOne({ where: { token } });
      if (!co) throw HttpError.notFound('Checkout session not found');
      if (co.status === SubscriptionCheckoutStatus.PAID) return co;
      if (co.status !== SubscriptionCheckoutStatus.PENDING) {
        throw HttpError.badRequest('Checkout session is not payable');
      }

      const catalog = PLAN_CATALOG[co.plan as keyof typeof PLAN_CATALOG];
      const months = co.billingPeriod === 'yearly' ? 12 : 1;
      const startsAt = dayjs().format('YYYY-MM-DD');
      const endsAt = dayjs().add(months, 'month').format('YYYY-MM-DD');

      // Expire any existing active subscription for this company
      await manager
        .getRepository(Subscription)
        .createQueryBuilder()
        .update()
        .set({ status: SubscriptionStatus.EXPIRED, endsAt })
        .where('companyId = :cid AND status = :s', {
          cid: co.companyId,
          s: SubscriptionStatus.ACTIVE,
        })
        .execute();

      const sub = manager.getRepository(Subscription).create({
        companyId: co.companyId,
        plan: co.plan,
        status: SubscriptionStatus.ACTIVE,
        startsAt,
        endsAt,
        invoiceQuota: catalog?.invoiceQuota ?? 100,
        invoicesUsed: 0,
        price: Number(co.amount),
        currency: co.currency,
      });
      await manager.getRepository(Subscription).save(sub);

      await manager
        .getRepository(Company)
        .update(co.companyId, { status: CompanyStatus.ACTIVE });

      co.status = SubscriptionCheckoutStatus.PAID;
      co.paidAt = new Date();
      if (source.providerRef) co.providerRef = source.providerRef;
      await manager.getRepository(SubscriptionCheckout).save(co);

      logger.info(
        { companyId: co.companyId, plan: co.plan, billingPeriod: co.billingPeriod },
        'Subscription activated',
      );

      return co;
    });
  },

  async cancelCheckout(companyId: string, id: string) {
    const co = await coRepo().findOne({ where: { id, companyId } });
    if (!co) throw HttpError.notFound('Checkout session not found');
    if (co.status !== SubscriptionCheckoutStatus.PENDING) {
      throw HttpError.badRequest('Only pending checkout sessions can be cancelled');
    }
    co.status = SubscriptionCheckoutStatus.CANCELLED;
    await coRepo().save(co);
    return co;
  },
};
