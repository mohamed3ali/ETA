import { AppDataSource } from '../../database/data-source';
import { HttpError } from '../../common/errors/HttpError';
import { PosDevice } from './pos-device.entity';
import { subscriptionService } from '../subscriptions/subscription.service';
import { SubscriptionPlan } from '../subscriptions/subscription.entity';
import { PLAN_LIMITS } from '../subscriptions/plans';

const repo = () => AppDataSource.getRepository(PosDevice);

export const posService = {
  async list(companyId: string) {
    return repo().find({
      where: { companyId },
      relations: ['branch'],
      order: { createdAt: 'DESC' },
    });
  },

  async create(
    companyId: string,
    input: {
      name: string;
      posSerial: string;
      branchId?: string | null;
      posOsVersion?: string;
      posModelFramework?: string;
      clientId?: string;
      clientSecret?: string;
    },
  ) {
    const existing = await repo().findOne({
      where: { companyId, posSerial: input.posSerial },
    });
    if (existing) {
      throw HttpError.conflict('يوجد جهاز نقطة بيع مسجل بنفس الرقم التسلسلي بالفعل');
    }

    const sub = await subscriptionService.getActive(companyId);
    const plan = sub?.plan ?? SubscriptionPlan.TRIAL;
    const maxPos = PLAN_LIMITS[plan].maxPosDevices;
    if (maxPos !== null) {
      const currentCount = await repo().count({ where: { companyId } });
      if (currentCount >= maxPos) {
        throw HttpError.forbidden(
          `لقد وصلت للحد الأقصى لأجهزة نقاط البيع في باقتك الحالية (${maxPos} جهاز). يرجى ترقية الباقة لإضافة أجهزة أخرى.`,
        );
      }
    }
    const device = repo().create({
      companyId,
      name: input.name,
      posSerial: input.posSerial,
      branchId: input.branchId ?? null,
      posOsVersion: input.posOsVersion || 'Windows 11',
      posModelFramework: input.posModelFramework || 'ETA-POS-Web',
      clientId: input.clientId ?? null,
      clientSecret: input.clientSecret ?? null,
      isActive: true,
    });
    return repo().save(device);
  },

  async update(
    companyId: string,
    id: string,
    input: Partial<{
      name: string;
      branchId: string | null;
      posOsVersion: string;
      posModelFramework: string;
      clientId: string;
      clientSecret: string;
      isActive: boolean;
    }>,
  ) {
    const device = await repo().findOne({ where: { id, companyId } });
    if (!device) throw HttpError.notFound('جهاز نقطة البيع غير موجود');
    Object.assign(device, input);
    return repo().save(device);
  },

  async remove(companyId: string, id: string) {
    const device = await repo().findOne({ where: { id, companyId } });
    if (!device) throw HttpError.notFound('جهاز نقطة البيع غير موجود');
    await repo().softDelete(id);
    return { deleted: true };
  },
};
