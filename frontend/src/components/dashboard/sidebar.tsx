'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  FileText,
  Users,
  Package,
  BarChart3,
  Settings,
  Building2,
  Sparkles,
  ScrollText,
  Download,
  Repeat,
  Bell,
  Wallet,
  Receipt,
  ReceiptText,
  ClipboardList,
  Calculator,
  UsersRound,
  Briefcase,
  Upload,
  MonitorSmartphone,
  Truck,
  ChevronDown,
  Plus,
  Search,
  Lock,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n';
import { FatorixBrand } from '@/components/brand/fatorix-logo';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/auth-store';

export function Sidebar({
  mobile = false,
  onNavigate,
}: {
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const t = useT();
  const [filter, setFilter] = useState('');
  const userEmail = useAuthStore((s) => s.user?.email?.toLowerCase() ?? '');
  const isPlatformAdmin = userEmail === 'admin@gmail.com';

  const subQuery = useQuery({
    queryKey: ['subscription-me'],
    queryFn: async () =>
      (await api.get<{ data: { features?: Record<string, boolean> } }>('/subscriptions/me')).data
        .data,
    staleTime: 60_000,
  });

  const companyQuery = useQuery({
    queryKey: ['company-me'],
    queryFn: async () =>
      (await api.get<{ data: { operatingMode?: 'eta' | 'standalone' } }>('/companies/me')).data.data,
    staleTime: 60_000,
  });

  const features = subQuery.data?.features ?? {};
  const isStandalone = companyQuery.data?.operatingMode === 'standalone';

  const navGroups: Array<{
    id: string;
    title: string;
    items: Array<{
      href: string;
      label: string;
      icon: any;
      etaOnly?: boolean;
      feature?: string;
    }>;
  }> = [
    {
      id: 'ops',
      title: 'العمليات والفوترة',
      items: [
        { href: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
        { href: '/invoices', label: t('nav.invoices'), icon: FileText },
        { href: '/receipts', label: t('nav.receipts'), icon: ReceiptText },
        { href: '/bulk-import', label: t('nav.bulkImport'), icon: Upload, feature: 'bulkImport' },
        { href: '/pos', label: t('nav.pos'), icon: MonitorSmartphone, etaOnly: true, feature: 'pos' },
        { href: '/invoices/recurring', label: t('nav.recurring'), icon: Repeat, feature: 'recurring' },
        { href: '/payments', label: t('nav.payments'), icon: Wallet },
      ],
    },
    {
      id: 'master',
      title: 'البيانات الأساسية',
      items: [
        { href: '/customers', label: t('nav.customers'), icon: Users },
        { href: '/suppliers', label: t('nav.suppliers'), icon: Truck },
        { href: '/products', label: t('nav.products'), icon: Package },
      ],
    },
    {
      id: 'firm',
      title: 'مكتب المحاسبة والمنشآت',
      items: [
        { href: '/firm', label: t('nav.firm'), icon: Briefcase, feature: 'firmManagement' },
        { href: '/companies', label: t('nav.companies'), icon: Building2 },
        { href: '/team', label: t('nav.team'), icon: UsersRound },
        { href: '/branches', label: t('nav.branches'), icon: Building2 },
      ],
    },
    {
      id: 'tax',
      title: 'الضرائب وبوابة ETA',
      items: [
        { href: '/eta-portal', label: t('nav.etaPortal'), icon: Download, etaOnly: true, feature: 'etaPortal' },
        { href: '/eta-reader', label: t('nav.etaReader'), icon: ScrollText, etaOnly: true },
        { href: '/vat-return', label: t('nav.vatReturn'), icon: Receipt, etaOnly: true, feature: 'taxReturns' },
        { href: '/form41', label: t('nav.form41'), icon: ClipboardList, etaOnly: true, feature: 'taxReturns' },
        { href: '/tax-calculator', label: t('nav.taxCalculator'), icon: Calculator },
        { href: '/reports', label: t('nav.reports'), icon: BarChart3 },
      ],
    },
    {
      id: 'system',
      title: 'الإعدادات والتنبيهات',
      items: [
        ...(isPlatformAdmin
          ? [{ href: '/admin-payments', label: 'تفعيل الاشتراكات (InstaPay)', icon: Wallet }]
          : []),
        { href: '/alerts', label: t('nav.alerts'), icon: Bell },
        { href: '/settings', label: t('nav.settings'), icon: Settings },
      ],
    },
  ];

  const allHrefs = navGroups.flatMap((g) => g.items.map((it) => it.href));
  const activeHref = allHrefs
    .filter((h) =>
      h === '/dashboard' ? pathname === '/dashboard' : pathname === h || pathname.startsWith(h + '/'),
    )
    .sort((a, b) => b.length - a.length)[0];

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const toggleGroup = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const q = filter.trim().toLowerCase();

  return (
    <aside
      className={cn(
        'h-full border-e border-border/70 bg-card/95 backdrop-blur-xl flex-col',
        mobile ? 'flex w-72' : 'hidden md:flex md:w-64',
      )}
    >
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-border/60 px-4">
        <Link href="/dashboard" onClick={onNavigate} className="transition-transform hover:scale-[1.02]">
          <FatorixBrand size="sm" />
        </Link>
      </div>

      {/* Quick Action + Search */}
      <div className="shrink-0 space-y-2 border-b border-border/50 p-3">
        <Button asChild size="sm" className="w-full justify-center gap-1.5 shadow-sm">
          <Link href="/invoices/new" onClick={onNavigate}>
            <Plus className="h-4 w-4" />
            <span>{t('dashboard.action.newInvoice')}</span>
          </Link>
        </Button>
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground/70" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="بحث سريع في القائمة..."
            className="h-7 w-full rounded-lg border border-border/60 bg-muted/40 ps-8 pe-2 text-xs outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary/50 focus:bg-background"
          />
        </div>
      </div>

      {/* Navigation with ultra-thin custom scrollbar */}
      <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-3 [scrollbar-width:thin] [scrollbar-color:hsl(var(--border))_transparent] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/70 hover:[&::-webkit-scrollbar-thumb]:bg-muted-foreground/40">
        {navGroups.map((group) => {
          const modeItems = isStandalone
            ? group.items.filter((it) => !it.etaOnly)
            : group.items;
          const visibleItems = q
            ? modeItems.filter((it) => it.label.toLowerCase().includes(q))
            : modeItems;
          if (visibleItems.length === 0) return null;

          const hasActive = visibleItems.some((it) => it.href === activeHref);
          const isCollapsed = !q && collapsed[group.id] && !hasActive;

          return (
            <div key={group.id} className="space-y-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] font-semibold tracking-wide text-muted-foreground/75 transition-colors hover:text-foreground"
              >
                <span>{group.title}</span>
                <ChevronDown
                  className={cn(
                    'h-3 w-3 opacity-60 transition-transform duration-200',
                    isCollapsed && '-rotate-90',
                  )}
                />
              </button>
              {!isCollapsed && (
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = item.href === activeHref;
                    const locked =
                      Boolean(item.feature) &&
                      Object.keys(features).length > 0 &&
                      features[item.feature!] === false;
                    return (
                      <Link
                        key={item.href}
                        href={locked ? '/settings' : item.href}
                        onClick={onNavigate}
                        title={locked ? 'يتطلب ترقية الباقة' : undefined}
                        className={cn(
                          'group relative flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-150',
                          locked
                            ? 'text-muted-foreground/60 hover:bg-muted/40'
                            : active
                              ? 'bg-primary/10 text-primary font-semibold shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.18)]'
                              : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              'flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors',
                              active && !locked
                                ? 'bg-primary text-primary-foreground shadow-sm'
                                : 'bg-muted/60 text-muted-foreground group-hover:bg-background group-hover:text-foreground',
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="truncate">{item.label}</span>
                        </div>
                        {locked && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer Status */}
      <div className="shrink-0 border-t border-border/60 bg-muted/20 px-3.5 py-2.5 text-[11px] text-muted-foreground">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-medium">{t('common.multiTenant')}</span>
          </div>
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
            LIVE
          </span>
        </div>
      </div>
    </aside>
  );
}
