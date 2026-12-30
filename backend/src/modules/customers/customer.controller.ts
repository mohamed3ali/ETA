import { Router } from 'express';
import { customerService } from './customer.service';
import { createCustomerSchema, updateCustomerSchema } from './customer.dto';
import { validate } from '../../common/middleware/validate';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { requireAuth, requireRoles } from '../auth/auth.middleware';
import { UserRole } from '../users/user-role';
import { paginationSchema } from '../../common/utils/pagination';

export const customerRouter = Router();

customerRouter.use(requireAuth);

/**
 * @openapi
 * /customers:
 *   get:
 *     tags: [Customers]
 *     summary: List customers
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 */
customerRouter.get(
  '/',
  validate(paginationSchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await customerService.list(req.user!.companyId, req.query as any);
    res.json({ success: true, ...data });
  }),
);

customerRouter.get(
  '/:id/statement',
  asyncHandler(async (req, res) => {
    const data = await customerService.getStatement(req.user!.companyId, req.params.id, {
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    res.json({ success: true, data });
  }),
);

customerRouter.get(
  '/:id/statement/excel',
  asyncHandler(async (req, res) => {
    const buf = await customerService.exportStatementExcel(
      req.user!.companyId,
      req.params.id,
      {
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
      },
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="statement-${req.params.id}.xlsx"`,
    );
    res.send(buf);
  }),
);

customerRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = await customerService.getById(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  }),
);

/**
 * @openapi
 * /customers:
 *   post:
 *     tags: [Customers]
 *     summary: Create a customer
 *     security: [{ bearerAuth: [] }]
 */
customerRouter.post(
  '/',
  validate(createCustomerSchema),
  asyncHandler(async (req, res) => {
    const data = await customerService.create(req.user!.companyId, req.body, req.user!.sub);
    res.status(201).json({ success: true, data });
  }),
);

customerRouter.patch(
  '/:id',
  validate(updateCustomerSchema),
  asyncHandler(async (req, res) => {
    const data = await customerService.update(
      req.user!.companyId,
      req.params.id,
      req.body,
      req.user!.sub,
    );
    res.json({ success: true, data });
  }),
);

customerRouter.delete(
  '/:id',
  requireRoles(UserRole.OWNER, UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const data = await customerService.remove(req.user!.companyId, req.params.id, req.user!.sub);
    res.json({ success: true, data });
  }),
);
