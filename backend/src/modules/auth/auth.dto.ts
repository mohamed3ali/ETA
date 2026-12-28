import { z } from 'zod';

export const registerSchema = z.object({
  // company
  companyName: z.string().min(2).max(255),
  taxRegistrationNumber: z.string().min(5).max(60).optional().or(z.literal('')),
  // owner user
  firstName: z.string().min(1).max(120),
  lastName: z.string().max(120).optional().default(''),
  email: z.string().email().max(255).toLowerCase(),
  password: z.string().min(8).max(72),
  phone: z
    .string()
    .trim()
    .regex(/^(01[0125]\d{8}|\+?\d{10,15})$/, 'يرجى إدخال رقم موبايل صحيح (مثل 01012345678)'),
  locale: z.enum(['en', 'ar']).default('en'),
});

export const loginSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

export const switchCompanySchema = z.object({
  companyId: z.string().uuid(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().max(255).toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(72),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type SwitchCompanyInput = z.infer<typeof switchCompanySchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
