'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Eye, EyeOff, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useT } from '@/lib/i18n';

const schema = z.object({
  companyName: z.string().min(2),
  fullName: z.string().min(2),
  phone: z
    .string()
    .trim()
    .regex(/^(01[0125]\d{8}|\+?\d{10,15})$/, 'يرجى إدخال رقم موبايل صحيح (مثل 01012345678)'),
  email: z.string().email(),
  password: z.string().min(8),
});
type FormValues = z.infer<typeof schema>;

const PAID_PLANS = ['starter', 'professional', 'enterprise'];

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const plan = searchParams.get('plan');
  const t = useT();
  const setSession = useAuthStore((s) => s.setSession);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setSubmitting(true);
    try {
      const parts = values.fullName.trim().split(/\s+/);
      const firstName = parts[0] || values.fullName.trim();
      const lastName = parts.slice(1).join(' ');
      const res = await api.post('/auth/register', {
        companyName: values.companyName,
        firstName,
        lastName,
        phone: values.phone,
        email: values.email,
        password: values.password,
      });
      const payload = res.data.data;
      setSession({
        tokens: payload.tokens,
        user: payload.user,
        company: payload.company,
        companies: payload.companies,
      });
      toast.success(t('register.welcome'));
      if (plan && PAID_PLANS.includes(plan)) {
        router.push(`/checkout?plan=${plan}`);
      } else {
        router.push('/dashboard');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error?.message ?? t('register.failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="w-full max-w-md border-0 shadow-none lg:border lg:shadow-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl">{t('register.title')}</CardTitle>
        <CardDescription>{t('register.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="companyName">{t('register.companyName')}</Label>
            <Input id="companyName" {...register('companyName')} />
            {errors.companyName && (
              <p className="text-xs text-destructive">{t('register.companyRequired')}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="fullName">الاسم بالكامل</Label>
            <Input id="fullName" {...register('fullName')} />
            {errors.fullName && (
              <p className="text-xs text-destructive">يرجى إدخال الاسم</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">رقم الموبايل</Label>
            <Input id="phone" type="tel" placeholder="01012345678" {...register('phone')} />
            {errors.phone && (
              <p className="text-xs text-destructive">{errors.phone.message}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">{t('login.email')}</Label>
            <Input id="email" type="email" {...register('email')} />
            {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t('login.password')}</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className="pe-10"
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 end-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-destructive">{t('register.passwordMin')}</p>
            )}
          </div>
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {t('register.cta')}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {t('register.haveAccount')}{' '}
            <Link className="text-primary hover:underline" href="/login">
              {t('common.signIn')}
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
