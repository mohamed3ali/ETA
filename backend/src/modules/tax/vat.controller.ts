import { Router } from 'express';
import { requireAuth, requireRoles } from '../auth/auth.middleware';
import { UserRole } from '../users/user-role';
import { auditService } from '../audit/audit.service';
import { requireFeature } from '../subscriptions/subscription.middleware';
import { validate } from '../../common/middleware/validate';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { vatService } from './vat.service';
import {
  vatPeriodSchema,
  createVatPurchaseSchema,
  updateVatPurchaseSchema,
  markVatFiledSchema,
  vatExportSchema,
  updateVatStatusSchema,
} from './vat.dto';
import { vatExcelService } from './vat-excel.service';
import { vatPdfService } from './vat-pdf.service';

export const vatReturnRouter = Router();
vatReturnRouter.use(requireAuth, requireFeature('taxReturns'));

vatReturnRouter.get(
  '/',
  validate(vatPeriodSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { year, month } = req.query as unknown as { year: number; month: number };
    const data = await vatService.getReturn(req.user!.companyId, year, month);
    res.json({ success: true, data });
  }),
);

vatReturnRouter.post(
  '/purchase',
  validate(createVatPurchaseSchema),
  asyncHandler(async (req, res) => {
    const data = await vatService.createPurchase(req.user!.companyId, req.body);
    res.status(201).json({ success: true, data });
  }),
);

vatReturnRouter.put(
  '/purchase/:id',
  validate(updateVatPurchaseSchema),
  asyncHandler(async (req, res) => {
    const data = await vatService.updatePurchase(req.user!.companyId, req.params.id, req.body);
    res.json({ success: true, data });
  }),
);

vatReturnRouter.delete(
  '/purchase/:id',
  requireRoles(UserRole.OWNER, UserRole.ADMIN, UserRole.ACCOUNTANT),
  asyncHandler(async (req, res) => {
    const data = await vatService.deletePurchase(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  }),
);

vatReturnRouter.patch(
  '/purchase/:id/toggle-exclude',
  asyncHandler(async (req, res) => {
    const data = await vatService.toggleExcludePurchase(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  }),
);

vatReturnRouter.patch(
  '/portal-purchase/:id/toggle-exclude',
  asyncHandler(async (req, res) => {
    const data = await vatService.toggleExcludePortalPurchase(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  }),
);

vatReturnRouter.post(
  '/mark-filed',
  requireRoles(UserRole.OWNER, UserRole.ADMIN, UserRole.ACCOUNTANT),
  validate(markVatFiledSchema),
  asyncHandler(async (req, res) => {
    const { year, month } = req.body;
    const data = await vatService.markFiled(req.user!.companyId, year, month);
    void auditService.record({
      companyId: req.user!.companyId,
      userId: req.user!.sub,
      action: 'vat_return.filed',
      resource: 'vat_return',
      meta: { year, month },
    });
    res.json({ success: true, data });
  }),
);

vatReturnRouter.patch(
  '/status',
  requireRoles(UserRole.OWNER, UserRole.ADMIN, UserRole.ACCOUNTANT),
  validate(updateVatStatusSchema),
  asyncHandler(async (req, res) => {
    const { year, month, status } = req.body;
    const data = await vatService.updateStatus(req.user!.companyId, year, month, status);
    void auditService.record({
      companyId: req.user!.companyId,
      userId: req.user!.sub,
      action: 'vat_return.status_changed',
      resource: 'vat_return',
      meta: { year, month, status },
    });
    res.json({ success: true, data });
  }),
);

vatReturnRouter.get(
  '/export',
  validate(vatExportSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { year, month, format } = req.query as unknown as {
      year: number;
      month: number;
      format: 'excel' | 'pdf';
    };
    const companyId = req.user!.companyId;
    if (format === 'pdf') {
      const buf = await vatPdfService.render(companyId, year, month);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="vat-return-${year}-${month}.pdf"`,
      );
      return res.send(buf);
    }
    const buf = await vatExcelService.exportReturn(companyId, year, month);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="vat-return-${year}-${month}.xlsx"`,
    );
    res.send(buf);
  }),
);

vatReturnRouter.get(
  '/export/csv',
  asyncHandler(async (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const month = Number(req.query.month) || new Date().getMonth() + 1;
    const summary = await vatService.getReturn(req.user!.companyId, year, month);
    const lines = [
      'Type,Party Name,Tax Registration Number,Date,Net Amount,VAT Amount,Total',
      `Sales Summary,Total Sales,-,${year}-${String(month).padStart(2, '0')},${summary.summary.salesTotal},${summary.summary.outputVat},${Number(summary.summary.salesTotal) + Number(summary.summary.outputVat)}`,
      ...(summary.purchases ?? []).map(
        (p) =>
          `Purchase,"${(p.supplierName || '').replace(/"/g, '""')}",${p.supplierTaxId || ''},${p.invoiceDate},${p.netAmount},${p.vatAmount},${p.grossAmount}`,
      ),
    ];
    const csv = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="vat-return-${year}-${month}.csv"`,
    );
    res.send(csv);
  }),
);
