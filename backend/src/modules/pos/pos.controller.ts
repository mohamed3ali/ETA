import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.middleware';
import { requireFeature } from '../subscriptions/subscription.middleware';
import { validate } from '../../common/middleware/validate';
import { posService } from './pos.service';

const createPosSchema = z.object({
  name: z.string().min(1).max(120),
  posSerial: z.string().min(2).max(100),
  branchId: z.string().uuid().optional().nullable(),
  posOsVersion: z.string().max(60).optional(),
  posModelFramework: z.string().max(80).optional(),
  clientId: z.string().max(120).optional(),
  clientSecret: z.string().max(255).optional(),
});

const updatePosSchema = createPosSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const posRouter = Router();
posRouter.use(requireAuth, requireFeature('pos'));

posRouter.get('/', async (req, res, next) => {
  try {
    const data = await posService.list(req.user!.companyId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

posRouter.post('/', validate(createPosSchema), async (req, res, next) => {
  try {
    const data = await posService.create(req.user!.companyId, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

posRouter.patch('/:id', validate(updatePosSchema), async (req, res, next) => {
  try {
    const data = await posService.update(req.user!.companyId, req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

posRouter.delete('/:id', async (req, res, next) => {
  try {
    const data = await posService.remove(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
