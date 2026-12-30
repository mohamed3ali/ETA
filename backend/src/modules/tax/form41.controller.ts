import { Router } from 'express';
import { requireAuth, requireRoles } from '../auth/auth.middleware';
import { UserRole } from '../users/user-role';
import { auditService } from '../audit/audit.service';
import { requireFeature } from '../subscriptions/subscription.middleware';
import { validate } from '../../common/middleware/validate';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { form41Service } from './form41.service';
import {
  form41PeriodSchema,
  createWithholdingEntrySchema,
  updateWithholdingEntrySchema,
  markForm41FiledSchema,
  form41ExportSchema,
  updateForm41StatusSchema,
} from './form41.dto';
import { form41ExcelService } from './form41-excel.service';
import { form41PdfService } from './form41-pdf.service';

export const form41Router = Router();
form41Router.use(requireAuth, requireFeature('taxReturns'));

form41Router.get(
  '/',
  validate(form41PeriodSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { year, quarter } = req.query as unknown as { year: number; quarter: string };
    const data = await form41Service.getForm(req.user!.companyId, year, quarter);
    res.json({ success: true, data });
  }),
);

form41Router.post(
  '/entry',
  validate(createWithholdingEntrySchema),
  asyncHandler(async (req, res) => {
    const data = await form41Service.createEntry(req.user!.companyId, req.body);
    res.status(201).json({ success: true, data });
  }),
);

form41Router.put(
  '/entry/:id',
  validate(updateWithholdingEntrySchema),
  asyncHandler(async (req, res) => {
    const data = await form41Service.updateEntry(req.user!.companyId, req.params.id, req.body);
    res.json({ success: true, data });
  }),
);

form41Router.delete(
  '/entry/:id',
  requireRoles(UserRole.OWNER, UserRole.ADMIN, UserRole.ACCOUNTANT),
  asyncHandler(async (req, res) => {
    const data = await form41Service.deleteEntry(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  }),
);

form41Router.post(
  '/mark-filed',
  requireRoles(UserRole.OWNER, UserRole.ADMIN, UserRole.ACCOUNTANT),
  validate(markForm41FiledSchema),
  asyncHandler(async (req, res) => {
    const { year, quarter } = req.body;
    const data = await form41Service.markFiled(req.user!.companyId, year, quarter);
    void auditService.record({
      companyId: req.user!.companyId,
      userId: req.user!.sub,
      action: 'form41.filed',
      resource: 'form41',
      meta: { year, quarter },
    });
    res.json({ success: true, data });
  }),
);

form41Router.patch(
  '/status',
  requireRoles(UserRole.OWNER, UserRole.ADMIN, UserRole.ACCOUNTANT),
  validate(updateForm41StatusSchema),
  asyncHandler(async (req, res) => {
    const { year, quarter, status } = req.body;
    const data = await form41Service.updateStatus(req.user!.companyId, year, quarter, status);
    void auditService.record({
      companyId: req.user!.companyId,
      userId: req.user!.sub,
      action: 'form41.status_changed',
      resource: 'form41',
      meta: { year, quarter, status },
    });
    res.json({ success: true, data });
  }),
);

form41Router.get(
  '/export',
  validate(form41ExportSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { year, quarter, format } = req.query as unknown as {
      year: number;
      quarter: string;
      format: 'excel' | 'pdf';
    };
    const companyId = req.user!.companyId;
    if (format === 'pdf') {
      const buf = await form41PdfService.render(companyId, year, quarter);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="form41-${quarter}-${year}.pdf"`,
      );
      return res.send(buf);
    }
    const buf = await form41ExcelService.exportForm(companyId, year, quarter);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="form41-${quarter}-${year}.xlsx"`,
    );
    res.send(buf);
  }),
);

form41Router.get(
  '/export/csv',
  asyncHandler(async (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const quarter = String(req.query.quarter || 'Q1');
    const summary = await form41Service.getForm(req.user!.companyId, year, quarter as any);
    const lines = [
      'Vendor Name,Tax Registration Number,Invoice Number,Date,Payment Type,Gross Amount,Tax Rate,Withheld Amount,Net Amount',
      ...(summary.entries ?? []).map(
        (e: any) =>
          `"${(e.vendorName || '').replace(/"/g, '""')}",${e.vendorTaxId || ''},${e.invoiceNumber || ''},${e.paymentDate},${e.paymentType},${e.grossAmount},${e.taxRate},${e.taxWithheld},${Number(e.grossAmount) - Number(e.taxWithheld)}`,
      ),
    ];
    const csv = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="form41-${quarter}-${year}.csv"`,
    );
    res.send(csv);
  }),
);
