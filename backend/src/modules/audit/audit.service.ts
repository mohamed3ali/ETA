import { AppDataSource } from '../../database/data-source';
import { AuditLog } from './audit-log.entity';
import { logger } from '../../config/logger';

export interface RecordAuditInput {
  companyId?: string | null;
  userId?: string | null;
  action: string;
  resource?: string;
  resourceId?: string;
  ip?: string;
  userAgent?: string;
  meta?: Record<string, unknown> | null;
}

export const auditService = {
  async record(input: RecordAuditInput): Promise<void> {
    try {
      const repo = AppDataSource.getRepository(AuditLog);
      await repo.save(repo.create(input));
    } catch (err) {
      logger.warn({ err, action: input.action }, 'Failed to write audit log');
    }
  },

  async list(companyId: string, limit = 100) {
    return AppDataSource.getRepository(AuditLog).find({
      where: { companyId },
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 500),
    });
  },
};
