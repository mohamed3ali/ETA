import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.middleware';
import { validate } from '../../common/middleware/validate';
import { supplierService } from './supplier.service';

const supplierSchema = z.object({
  name: z.string().min(1).max(200),
  taxRegistrationNumber: z.string().max(60).optional(),
  phone: z.string().max(50).optional(),
  email: z.string().email().optional().or(z.literal('')),
  country: z.string().max(10).default('EG'),
  address: z.string().max(300).optional(),
  category: z.string().max(100).optional(),
  notes: z.string().max(2000).optional(),
});

export const supplierRouter = Router();
supplierRouter.use(requireAuth);

supplierRouter.get('/', async (req, res, next) => {
  try {
    const data = await supplierService.list(
      req.user!.companyId,
      req.query.search as string | undefined,
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

supplierRouter.post('/', validate(supplierSchema), async (req, res, next) => {
  try {
    const data = await supplierService.create(req.user!.companyId, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

supplierRouter.patch('/:id', validate(supplierSchema.partial()), async (req, res, next) => {
  try {
    const data = await supplierService.update(req.user!.companyId, req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

supplierRouter.delete('/:id', async (req, res, next) => {
  try {
    const data = await supplierService.remove(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
