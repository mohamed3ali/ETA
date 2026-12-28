import { z } from 'zod';
import { ImportPlatform } from './bulk-import-batch.entity';

export const uploadImportSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileBase64: z.string().min(1),
  sourcePlatform: z.nativeEnum(ImportPlatform).default(ImportPlatform.GENERIC),
  documentType: z.enum(['i', 'r']).default('r'),
});

export const updateImportRowSchema = z.object({
  externalRef: z.string().max(120).optional(),
  customerName: z.string().min(1).max(255),
  customerTaxId: z.string().max(50).optional(),
  customerPhone: z.string().max(50).optional(),
  issueDate: z.string().min(1).max(20),
  description: z.string().min(1).max(255),
  etaItemCode: z.string().max(100).optional(),
  quantity: z.coerce.number(),
  unitPrice: z.coerce.number(),
  discount: z.coerce.number().default(0),
  taxRate: z.coerce.number().default(14),
  currency: z.string().length(3).default('EGP'),
});

export type UploadImportInput = z.infer<typeof uploadImportSchema>;
export type UpdateImportRowInput = z.infer<typeof updateImportRowSchema>;
