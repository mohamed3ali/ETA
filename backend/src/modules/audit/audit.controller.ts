import { Router } from 'express';
import { requireAuth, requireRoles } from '../auth/auth.middleware';
import { UserRole } from '../users/user-role';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { auditService } from './audit.service';

export const auditRouter = Router();

auditRouter.use(requireAuth, requireRoles(UserRole.OWNER, UserRole.ADMIN));

auditRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Number(req.query.limit ?? 100);
    const data = await auditService.list(req.user!.companyId, limit);
    res.json({ success: true, data });
  }),
);
