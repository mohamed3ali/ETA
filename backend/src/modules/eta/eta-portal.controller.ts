import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { requireAuth } from '../auth/auth.middleware';
import { requireFeature } from '../subscriptions/subscription.middleware';
import { etaPortalService } from './eta-portal.service';
import { etaPortalExcelService } from './eta-portal-excel.service';
import { paginationSchema } from '../../common/utils/pagination';

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const syncSchema = z.object({
  direction: z.enum(['Sent', 'Received']).default('Sent'),
  issueDateFrom: dateOnly,
  issueDateTo: dateOnly,
  pageSize: z.coerce.number().int().min(10).max(100).optional(),
  maxPages: z.coerce.number().int().min(1).max(50).optional(),
});

const listSchema = paginationSchema.extend({
  direction: z.enum(['Sent', 'Received']).optional(),
  status: z.enum(['Valid', 'Invalid', 'Rejected', 'Cancelled', 'Submitted']).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
});

export const etaPortalRouter = Router();
etaPortalRouter.use(requireAuth, requireFeature('etaPortal'));

/**
 * @openapi
 * /eta-portal/sync:
 *   post:
 *     tags: [ETA Portal]
 *     summary: Pull documents from the ETA portal for a date range
 *     security: [{ bearerAuth: [] }]
 */
etaPortalRouter.post(
  '/sync',
  validate(syncSchema),
  asyncHandler(async (req, res) => {
    const result = await etaPortalService.sync(req.user!.companyId, req.body);
    res.json({ success: true, data: result });
  }),
);

etaPortalRouter.post(
  '/smart-sync',
  asyncHandler(async (req, res) => {
    const result = await etaPortalService.smartSync(req.user!.companyId);
    res.json({ success: true, data: result });
  }),
);

/**
 * @openapi
 * /eta-portal/documents:
 *   get:
 *     tags: [ETA Portal]
 *     summary: List documents synced from the ETA portal
 *     security: [{ bearerAuth: [] }]
 */
etaPortalRouter.get(
  '/documents',
  validate(listSchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await etaPortalService.list(req.user!.companyId, req.query as any);
    res.json({ success: true, ...data });
  }),
);

/**
 * @openapi
 * /eta-portal/documents/{uuid}:
 *   get:
 *     tags: [ETA Portal]
 *     summary: Get one document by UUID
 *     security: [{ bearerAuth: [] }]
 */
etaPortalRouter.get(
  '/documents/:uuid',
  asyncHandler(async (req, res) => {
    const data = await etaPortalService.getOne(req.user!.companyId, req.params.uuid);
    res.json({ success: true, data });
  }),
);

/**
 * @openapi
 * /eta-portal/summary:
 *   get:
 *     tags: [ETA Portal]
 *     summary: Aggregate counts/totals for a date range, grouped by direction + status
 *     security: [{ bearerAuth: [] }]
 */
etaPortalRouter.get(
  '/summary',
  validate(
    z.object({ from: dateOnly, to: dateOnly }),
    'query',
  ),
  asyncHandler(async (req, res) => {
    const { from, to } = req.query as { from: string; to: string };
    const data = await etaPortalService.summary(req.user!.companyId, from, to);
    res.json({ success: true, data });
  }),
);

etaPortalRouter.get(
  '/export',
  validate(
    z.object({
      reportType: z.enum(['all', 'sales', 'purchases']).default('all'),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
      negativeCreditNotes: z.coerce.boolean().default(true),
      ignoreInvalid: z.coerce.boolean().default(false),
      sortDir: z.enum(['ASC', 'DESC']).default('DESC'),
      includeItemsSheet: z.coerce.boolean().default(true),
    }),
    'query',
  ),
  asyncHandler(async (req, res) => {
    const opts = req.query as any;
    const buffer = await etaPortalExcelService.generateWorkbook(req.user!.companyId, {
      reportType: opts.reportType ?? 'all',
      from: opts.from,
      to: opts.to,
      negativeCreditNotes: opts.negativeCreditNotes !== false,
      ignoreInvalid: Boolean(opts.ignoreInvalid),
      sortDir: opts.sortDir === 'ASC' ? 'ASC' : 'DESC',
      includeItemsSheet: opts.includeItemsSheet !== false,
    });
    const filename = `fawtarak-eta-${opts.reportType ?? 'all'}-${opts.from ?? 'all'}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }),
);
