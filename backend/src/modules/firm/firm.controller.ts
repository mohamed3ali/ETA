import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.middleware';
import { requireFeature } from '../subscriptions/subscription.middleware';
import { validate } from '../../common/middleware/validate';
import { firmService } from './firm.service';
import { FirmDepartment, FirmTaskPriority, FirmTaskStatus } from './firm-task.entity';
import { ClientDocCategory } from './client-document.entity';

const createTaskSchema = z.object({
  companyId: z.string().uuid(),
  department: z.nativeEnum(FirmDepartment).default(FirmDepartment.TAX),
  title: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  priority: z.nativeEnum(FirmTaskPriority).default(FirmTaskPriority.MEDIUM),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const updateTaskSchema = z.object({
  department: z.nativeEnum(FirmDepartment).optional(),
  title: z.string().min(1).max(255).optional(),
  description: z.string().max(2000).optional(),
  priority: z.nativeEnum(FirmTaskPriority).optional(),
  status: z.nativeEnum(FirmTaskStatus).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

const createDocSchema = z.object({
  companyId: z.string().uuid(),
  title: z.string().min(1).max(200),
  category: z.nativeEnum(ClientDocCategory).default(ClientDocCategory.OTHER),
  documentNumber: z.string().max(100).optional(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(1000).optional(),
});

export const firmRouter = Router();
firmRouter.use(requireAuth, requireFeature('firmManagement'));

firmRouter.get('/tasks', async (req, res, next) => {
  try {
    const data = await firmService.listTasks(req.user!.sub, {
      department: req.query.department as FirmDepartment | undefined,
      status: req.query.status as FirmTaskStatus | undefined,
      companyId: req.query.companyId as string | undefined,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.post('/tasks', validate(createTaskSchema), async (req, res, next) => {
  try {
    const data = await firmService.createTask(req.user!.sub, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.patch('/tasks/:id', validate(updateTaskSchema), async (req, res, next) => {
  try {
    const data = await firmService.updateTask(req.user!.sub, req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.delete('/tasks/:id', async (req, res, next) => {
  try {
    const data = await firmService.deleteTask(req.user!.sub, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.post('/tasks/auto-generate', async (req, res, next) => {
  try {
    const data = await firmService.generateAutoTasks(req.user!.sub);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.get('/documents', async (req, res, next) => {
  try {
    const data = await firmService.listDocuments(
      req.user!.sub,
      req.query.companyId as string | undefined,
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.post('/documents', validate(createDocSchema), async (req, res, next) => {
  try {
    const data = await firmService.createDocument(req.user!.sub, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.delete('/documents/:id', async (req, res, next) => {
  try {
    const data = await firmService.deleteDocument(req.user!.sub, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

firmRouter.get('/compliance', async (req, res, next) => {
  try {
    const data = await firmService.getClientCompliance(req.user!.sub);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
