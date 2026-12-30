'use client';

import { useFormatters } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export function FatorixMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={cn('shrink-0', className)}
    >
      <defs>
        <linearGradient id="fawtarakGradMark" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#fawtarakGradMark)" />
      <path d="M18 17H42V24H26V29.5H38V36H26V47H18V17Z" fill="white" />
      <circle cx="44" cy="43" r="10" fill="#10B981" />
      <path
        d="M39.5 43.2L42.5 46.2L48.5 40.2"
        stroke="white"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FatorixBrand({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const { locale } = useFormatters();
  return (
    <div className="flex items-center gap-2.5">
      <FatorixMark className={size === 'sm' ? 'h-7 w-7' : 'h-8 w-8'} />
      <div className="flex flex-col leading-none">
        <span className={cn('font-bold tracking-tight', size === 'sm' ? 'text-sm' : 'text-base')}>
          {locale === 'ar' ? 'فوترك' : 'Fawtarak'}
        </span>
        <span className="text-[10px] font-medium text-muted-foreground">
          {locale === 'ar' ? 'Fawtarak · فوترة ذكية' : 'Smart E-Invoicing'}
        </span>
      </div>
    </div>
  );
}
