import bcrypt from 'bcrypt';
import { AppDataSource } from '../../database/data-source';
import { User, UserRole } from '../users/user.entity';
import { Company, CompanyStatus } from '../companies/company.entity';
import { CompanyMembership } from '../companies/company-membership.entity';
import { Subscription, SubscriptionPlan, SubscriptionStatus } from '../subscriptions/subscription.entity';
import { HttpError } from '../../common/errors/HttpError';
import { env } from '../../config/env';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  signPasswordResetToken,
  decodePasswordResetToken,
  verifyPasswordResetToken,
} from './jwt.service';
import { sendMail } from '../../common/utils/mailer';
import { logger } from '../../config/logger';
import { LoginInput, RegisterInput } from './auth.dto';
import dayjs from 'dayjs';

const userRepo = () => AppDataSource.getRepository(User);
const membershipRepo = () => AppDataSource.getRepository(CompanyMembership);

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  'guerrillamail.com',
  '10minutemail.com',
  'yopmail.com',
  'throwawaymail.com',
  'sharklasers.com',
  'getnada.com',
  'trashmail.com',
  'fakeinbox.com',
  'maildrop.cc',
  'dispostable.com',
  'mohmal.com',
  'emailondeck.com',
  'tempmailo.com',
  'burnermail.io',
]);

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

const buildTokens = (user: User): AuthTokens => ({
  accessToken: signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    companyId: user.companyId,
  }),
  refreshToken: signRefreshToken({ sub: user.id, companyId: user.companyId }),
});

const sanitizeUser = (u: User) => ({
  id: u.id,
  email: u.email,
  firstName: u.firstName,
  lastName: u.lastName,
  role: u.role,
  locale: u.locale,
  phone: u.phone,
  companyId: u.companyId,
  isActive: u.isActive,
  lastLoginAt: u.lastLoginAt,
});

export const authService = {
  async register(input: RegisterInput) {
    return AppDataSource.transaction(async (manager) => {
      const providedTaxId = input.taxRegistrationNumber?.trim();
      if (providedTaxId) {
        const existingCompany = await manager
          .getRepository(Company)
          .findOne({ where: { taxRegistrationNumber: providedTaxId } });
        if (existingCompany) {
          throw HttpError.conflict('A company with this tax registration number already exists');
        }
      }

      const emailLc = input.email.toLowerCase();
      const emailDomain = emailLc.split('@')[1] ?? '';
      if (DISPOSABLE_EMAIL_DOMAINS.has(emailDomain)) {
        throw HttpError.badRequest(
          'يرجى استخدام بريد إلكتروني حقيقي للعمل — البريد المؤقت غير مسموح',
        );
      }

      const existingUser = await manager
        .getRepository(User)
        .createQueryBuilder('u')
        .where('LOWER(u.email) = :email', { email: emailLc })
        .getOne();
      if (existingUser) {
        throw HttpError.conflict(
          'An account with this email already exists — sign in and use "Add company" instead.',
        );
      }

      const normalizedPhone = input.phone.replace(/\s+/g, '');
      const existingPhoneUser = await manager
        .getRepository(User)
        .findOne({ where: { phone: normalizedPhone } });
      if (existingPhoneUser) {
        throw HttpError.conflict(
          'رقم الموبايل مسجل بالفعل — يرجى تسجيل الدخول أو استخدام رقم آخر',
        );
      }

      const taxRegistrationNumber =
        providedTaxId ||
        `LOCAL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

      const company = manager.getRepository(Company).create({
        name: input.companyName,
        taxRegistrationNumber,
        email: input.email,
        phone: normalizedPhone,
        status: CompanyStatus.TRIAL,
        defaultCurrency: 'EGP',
        etaEnvironment: env.ETA_ENVIRONMENT,
        operatingMode: providedTaxId ? 'eta' : 'standalone',
      });
      await manager.getRepository(Company).save(company);

      // 14-day trial subscription (capped at 20 invoices)
      const sub = manager.getRepository(Subscription).create({
        companyId: company.id,
        plan: SubscriptionPlan.TRIAL,
        status: SubscriptionStatus.ACTIVE,
        startsAt: dayjs().format('YYYY-MM-DD'),
        endsAt: dayjs().add(14, 'day').format('YYYY-MM-DD'),
        invoiceQuota: 20,
        price: 0,
      });
      await manager.getRepository(Subscription).save(sub);

      const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);
      const user = manager.getRepository(User).create({
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: normalizedPhone,
        role: UserRole.OWNER,
        locale: input.locale ?? 'en',
        companyId: company.id,
      });
      await manager.getRepository(User).save(user);

      const membership = manager.getRepository(CompanyMembership).create({
        userId: user.id,
        companyId: company.id,
        role: UserRole.OWNER,
        isDefault: true,
      });
      await manager.getRepository(CompanyMembership).save(membership);

      return {
        user: sanitizeUser(user),
        company: { id: company.id, name: company.name, status: company.status },
        companies: [
          {
            id: company.id,
            name: company.name,
            status: company.status,
            taxRegistrationNumber: company.taxRegistrationNumber,
            role: UserRole.OWNER,
            isDefault: true,
          },
        ],
        tokens: buildTokens(user),
      };
    });
  },

  async listCompanies(userId: string) {
    const memberships = await membershipRepo().find({
      where: { userId },
      relations: ['company'],
      order: { isDefault: 'DESC', createdAt: 'ASC' },
    });
    return memberships.map((m) => ({
      id: m.company.id,
      name: m.company.name,
      status: m.company.status,
      taxRegistrationNumber: m.company.taxRegistrationNumber,
      role: m.role,
      isDefault: m.isDefault,
    }));
  },

  async switchCompany(userId: string, targetCompanyId: string) {
    const user = await userRepo().findOne({ where: { id: userId } });
    if (!user || !user.isActive) throw HttpError.unauthorized('User no longer valid');

    const membership = await membershipRepo().findOne({
      where: { userId, companyId: targetCompanyId },
      relations: ['company'],
    });
    if (!membership) throw HttpError.forbidden('You do not have access to this company');

    user.companyId = targetCompanyId;
    user.role = membership.role;
    await userRepo().save(user);

    return {
      user: sanitizeUser(user),
      company: {
        id: membership.company.id,
        name: membership.company.name,
        status: membership.company.status,
        taxRegistrationNumber: membership.company.taxRegistrationNumber,
      },
      tokens: buildTokens(user),
    };
  },

  async login(input: LoginInput) {
    const user = await userRepo().findOne({
      where: { email: input.email },
      relations: ['company'],
    });
    if (!user || !user.isActive) {
      throw HttpError.unauthorized('Invalid credentials');
    }
    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) {
      throw HttpError.unauthorized('Invalid credentials');
    }
    user.lastLoginAt = new Date();

    // If user has memberships, prefer the default one as active company.
    const memberships = await membershipRepo().find({
      where: { userId: user.id },
      relations: ['company'],
      order: { isDefault: 'DESC', createdAt: 'ASC' },
    });
    if (memberships.length > 0) {
      const def = memberships.find((m) => m.isDefault) ?? memberships[0];
      if (user.companyId !== def.companyId) {
        user.companyId = def.companyId;
        user.role = def.role;
      }
    }
    await userRepo().save(user);

    const activeCompany = memberships.find((m) => m.companyId === user.companyId)?.company
      ?? user.company;

    return {
      user: sanitizeUser(user),
      company: {
        id: activeCompany.id,
        name: activeCompany.name,
        status: activeCompany.status,
        taxRegistrationNumber: activeCompany.taxRegistrationNumber,
      },
      companies: memberships.map((m) => ({
        id: m.company.id,
        name: m.company.name,
        status: m.company.status,
        taxRegistrationNumber: m.company.taxRegistrationNumber,
        role: m.role,
        isDefault: m.isDefault,
      })),
      tokens: buildTokens(user),
    };
  },

  async refresh(refreshToken: string) {
    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw HttpError.unauthorized('Invalid refresh token');
    }
    const user = await userRepo().findOne({ where: { id: payload.sub } });
    if (!user || !user.isActive || user.companyId !== payload.companyId) {
      throw HttpError.unauthorized('User no longer valid');
    }
    return { tokens: buildTokens(user) };
  },

  async me(userId: string) {
    const user = await userRepo().findOne({ where: { id: userId }, relations: ['company'] });
    if (!user) throw HttpError.notFound('User not found');
    const memberships = await membershipRepo().find({
      where: { userId },
      relations: ['company'],
      order: { isDefault: 'DESC', createdAt: 'ASC' },
    });
    return {
      user: sanitizeUser(user),
      company: {
        id: user.company.id,
        name: user.company.name,
        taxRegistrationNumber: user.company.taxRegistrationNumber,
        status: user.company.status,
        defaultCurrency: user.company.defaultCurrency,
      },
      companies: memberships.map((m) => ({
        id: m.company.id,
        name: m.company.name,
        status: m.company.status,
        taxRegistrationNumber: m.company.taxRegistrationNumber,
        role: m.role,
        isDefault: m.isDefault,
      })),
    };
  },

  async forgotPassword(email: string) {
    const normalized = email.trim().toLowerCase();
    const user = await userRepo().findOne({ where: { email: normalized } });
    // Always return success to prevent email enumeration
    if (!user || !user.isActive) {
      return { sent: true };
    }

    const token = signPasswordResetToken(user.id, user.email, user.passwordHash);
    const base = (env.PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`;

    const emailSent = await sendMail({
      to: user.email,
      subject: 'إعادة تعيين كلمة المرور | Fawtarak - Fawtarak',
      text: `مرحباً ${user.firstName}، لإعادة تعيين كلمة المرور افتح الرابط التالي (صالح لمدة 30 دقيقة): ${resetUrl}`,
      html: `
        <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background: #ffffff;">
          <h2 style="color: #1d4ed8; margin: 0 0 12px;">إعادة تعيين كلمة المرور</h2>
          <p style="color: #374151; line-height: 1.7;">مرحباً <strong>${user.firstName}</strong>،</p>
          <p style="color: #374151; line-height: 1.7;">
            تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك. اضغط على الزر التالي لاختيار كلمة مرور جديدة (الرابط صالح لمدة <strong>30 دقيقة</strong>):
          </p>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${resetUrl}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: bold;">
              إعادة تعيين كلمة المرور
            </a>
          </div>
          <p style="color: #6b7280; font-size: 13px; line-height: 1.6;">
            إذا لم تطلب تغيير كلمة المرور، يمكنك تجاهل هذه الرسالة بأمان ولن يتم تغيير أي شيء.
          </p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
          <p style="color: #9ca3af; font-size: 12px; word-break: break-all;">
            أو انسخ الرابط التالي في المتصفح: ${resetUrl}
          </p>
        </div>
      `,
    });

    if (!emailSent) {
      logger.info({ email: user.email, resetUrl }, 'Password reset link generated (SMTP disabled)');
    }

    return { sent: true };
  },

  async resetPassword(token: string, newPassword: string) {
    const decoded = decodePasswordResetToken(token);
    if (!decoded) {
      throw HttpError.badRequest('رابط إعادة تعيين كلمة المرور غير صالح أو منتهي الصلاحية');
    }

    const user = await userRepo().findOne({ where: { id: decoded.sub } });
    if (!user || !user.isActive) {
      throw HttpError.badRequest('رابط إعادة تعيين كلمة المرور غير صالح أو منتهي الصلاحية');
    }

    try {
      verifyPasswordResetToken(token, user.passwordHash);
    } catch {
      throw HttpError.badRequest('رابط إعادة تعيين كلمة المرور غير صالح أو منتهي الصلاحية');
    }

    user.passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
    await userRepo().save(user);

    return { reset: true };
  },
};
