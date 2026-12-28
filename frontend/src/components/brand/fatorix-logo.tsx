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
        <linearGradient id="fatorixGradMark" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="55%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#fatorixGradMark)" />
      <path d="M18 18H40V25H26V30H37V36.5H26V46H18V18Z" fill="white" />
      <path
        d="M36 33L46 46M46 33L36 46"
        stroke="#A5F3FC"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M47 13L48.6 16.4L52 18L48.6 19.6L47 23L45.4 19.6L42 18L45.4 16.4L47 13Z"
        fill="#FDE68A"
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
