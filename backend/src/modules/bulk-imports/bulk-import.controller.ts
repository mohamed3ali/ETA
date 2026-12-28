import { Router } from 'express';
import { requireAuth } from '../auth/auth.middleware';
import { requireFeature } from '../subscriptions/subscription.middleware';
import { validate } from '../../common/middleware/validate';
import { bulkImportService } from './bulk-import.service';
import { ImportPlatform } from './bulk-import-batch.entity';
import { updateImportRowSchema, uploadImportSchema } from './bulk-import.dto';

export const bulkImportRouter = Router();
bulkImportRouter.use(requireAuth, requireFeature('bulkImport'));

bulkImportRouter.post('/upload', validate(uploadImportSchema), async (req, res, next) => {
  try {
    const data = await bulkImportService.parseAndStage(
      req.user!.companyId,
      req.user!.sub,
      req.body,
    );
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

bulkImportRouter.get('/', async (req, res, next) => {
  try {
    const data = await bulkImportService.listBatches(req.user!.companyId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

bulkImportRouter.get('/template/:platform', async (req, res, next) => {
  try {
    const raw = String(req.params.platform || 'generic').toLowerCase();
    const platform = Object.values(ImportPlatform).includes(raw as ImportPlatform)
      ? (raw as ImportPlatform)
      : ImportPlatform.GENERIC;
    const buf = await bulkImportService.buildTemplateWorkbook(platform);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="template-${platform}.xlsx"`);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

bulkImportRouter.get('/:id', async (req, res, next) => {
  try {
    const data = await bulkImportService.getBatch(req.user!.companyId, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

bulkImportRouter.patch(
  '/:id/rows/:rowId',
  validate(updateImportRowSchema),
  async (req, res, next) => {
    try {
      const data = await bulkImportService.updateRow(
        req.user!.companyId,
        req.params.id,
        req.params.rowId,
        req.body,
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

bulkImportRouter.post('/:id/submit', async (req, res, next) => {
  try {
    const data = await bulkImportService.submitValidRows(
      req.user!.companyId,
      req.user!.sub,
      req.params.id,
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
