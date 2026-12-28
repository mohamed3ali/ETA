import { Like } from 'typeorm';
import { AppDataSource } from '../../database/data-source';
import { HttpError } from '../../common/errors/HttpError';
import { Supplier } from './supplier.entity';

const repo = () => AppDataSource.getRepository(Supplier);

export const supplierService = {
  async list(companyId: string, search?: string) {
    if (search) {
      return repo().find({
        where: [
          { companyId, name: Like(`%${search}%`) },
          { companyId, taxRegistrationNumber: Like(`%${search}%`) },
        ],
        order: { createdAt: 'DESC' },
      });
    }
    return repo().find({ where: { companyId }, order: { createdAt: 'DESC' } });
  },

  async create(
    companyId: string,
    input: {
      name: string;
      taxRegistrationNumber?: string;
      phone?: string;
      email?: string;
      country?: string;
      address?: string;
      category?: string;
      notes?: string;
    },
  ) {
    const s = repo().create({
      companyId,
      name: input.name,
      taxRegistrationNumber: input.taxRegistrationNumber ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      country: input.country || 'EG',
      address: input.address ?? null,
      category: input.category ?? null,
      notes: input.notes ?? null,
    });
    return repo().save(s);
  },

  async update(companyId: string, id: string, input: Partial<Supplier>) {
    const s = await repo().findOne({ where: { id, companyId } });
    if (!s) throw HttpError.notFound('المورد غير موجود');
    Object.assign(s, input);
    return repo().save(s);
  },

  async remove(companyId: string, id: string) {
    const s = await repo().findOne({ where: { id, companyId } });
    if (!s) throw HttpError.notFound('المورد غير موجود');
    await repo().softDelete(id);
    return { deleted: true };
  },
};
