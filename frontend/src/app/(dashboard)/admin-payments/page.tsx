'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Building2, CheckCircle2, Eye, RefreshCw, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useFormatters } from '@/lib/i18n';

interface AdminCheckoutRow {
  id: string;
  token: string;
  companyName: string;
  companyPhone?: string | null;
  companyEmail?: string | null;
  plan: string;
  billingPeriod: string;
  amount: number;
  currency: string;
  status: 'pending' | 'paid' | 'cancelled' | 'expired';
  provider: string;
  providerRef?: string | null;
  hasReceipt: boolean;
  createdAt: string;
  paidAt?: string | null;
}

interface AdminCompanyRow {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  companyStatus: string;
  operatingMode: string;
  plan: string;
  subStatus: string;
  invoiceQuota: number;
  invoicesUsed: number;
  endsAt?: string | null;
}

export default function AdminPaymentsPage() {
  const { formatCurrency, formatDate } = useFormatters();
  const qc = useQueryClient();
  const [receiptToken, setReceiptToken] = useState<string | null>(null);
  const [selectedPlans, setSelectedPlans] = useState<Record<string, string>>({});

  const query = useQuery({
    queryKey: ['admin-checkouts'],
    queryFn: async () =>
      (await api.get<{ data: AdminCheckoutRow[] }>('/subscriptions/admin/checkouts')).data.data,
    refetchInterval: 15_000,
  });

  const companiesQuery = useQuery({
    queryKey: ['admin-companies'],
    queryFn: async () =>
      (await api.get<{ data: AdminCompanyRow[] }>('/subscriptions/admin/companies')).data.data,
  });

  const setCompanySub = useMutation({
    mutationFn: async (p: { companyId: string; action: 'activate' | 'suspend'; plan?: string }) =>
      (
        await api.post(`/subscriptions/admin/companies/${p.companyId}/subscription`, {
          action: p.action,
          plan: p.plan,
          billingPeriod: 'yearly',
        })
      ).data,
    onSuccess: (_data, vars) => {
      toast.success(vars.action === 'activate' ? 'تم تفعيل الباقة بنجاح' : 'تم إيقاف الاشتراك');
      qc.invalidateQueries({ queryKey: ['admin-companies'] });
      qc.invalidateQueries({ queryKey: ['subscription-me'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'تعذر تحديث الاشتراك'),
  });

  const approve = useMutation({
    mutationFn: async (token: string) =>
      (await api.post(`/subscriptions/admin/checkouts/${token}/approve`)).data,
    onSuccess: () => {
      toast.success('تم تفعيل الباقة للشركة بنجاح');
      qc.invalidateQueries({ queryKey: ['admin-checkouts'] });
      qc.invalidateQueries({ queryKey: ['admin-companies'] });
      qc.invalidateQueries({ queryKey: ['subscription-me'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'تعذر تفعيل الباقة'),
  });

  const reject = useMutation({
    mutationFn: async (token: string) =>
      (await api.post(`/subscriptions/admin/checkouts/${token}/reject`)).data,
    onSuccess: () => {
      toast.success('تم رفض الطلب');
      qc.invalidateQueries({ queryKey: ['admin-checkouts'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'تعذر رفض الطلب'),
  });

  const deleteCheckout = useMutation({
    mutationFn: async (token: string) =>
      (await api.delete(`/subscriptions/admin/checkouts/${token}`)).data,
    onSuccess: () => {
      toast.success('تم حذف طلب الاشتراك');
      qc.invalidateQueries({ queryKey: ['admin-checkouts'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'تعذر حذف الطلب'),
  });

  const deleteCompany = useMutation({
    mutationFn: async (companyId: string) =>
      (await api.delete(`/subscriptions/admin/companies/${companyId}`)).data,
    onSuccess: () => {
      toast.success('تم حذف الشركة بنجاح');
      qc.invalidateQueries({ queryKey: ['admin-companies'] });
      qc.invalidateQueries({ queryKey: ['admin-checkouts'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'تعذر حذف الشركة'),
  });

  const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h1 className="text-2xl font-bold">إدارة طلبات الدفع (InstaPay)</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            راجع تحويلات InstaPay وفعّل اشتراكات الشركات بضغطة واحدة.
          </p>
        </div>
        <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
          <RefreshCw className={`me-2 h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`} />
          تحديث
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>طلبات الاشتراك الواردة</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الشركة</TableHead>
                <TableHead>الباقة</TableHead>
                <TableHead>المبلغ</TableHead>
                <TableHead>بيانات التحويل</TableHead>
                <TableHead>الإيصال</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>التاريخ</TableHead>
                <TableHead className="text-end">الإجراء</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.isLoading && (
                <TableRow>
                  <TableCell colSpan={8}>
                    <Skeleton className="h-10 w-full" />
                  </TableCell>
                </TableRow>
              )}
              {query.data?.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <div className="font-medium">{row.companyName}</div>
                    <div className="text-xs text-muted-foreground">
                      {row.companyPhone ?? row.companyEmail ?? '—'}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium uppercase">{row.plan}</span>
                    <div className="text-xs text-muted-foreground">
                      {row.billingPeriod === 'yearly' ? 'سنوي' : 'شهري'}
                    </div>
                  </TableCell>
                  <TableCell className="font-bold">
                    {formatCurrency(row.amount, row.currency)}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {row.providerRef ?? 'لم يُرسل بعد'}
                  </TableCell>
                  <TableCell>
                    {row.hasReceipt ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setReceiptToken(row.token)}
                      >
                        <Eye className="me-1 h-3.5 w-3.5" />
                        عرض
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.status === 'paid' ? (
                      <Badge className="bg-emerald-600">مُفعّل</Badge>
                    ) : row.status === 'pending' ? (
                      <Badge variant="secondary">بانتظار المراجعة</Badge>
                    ) : (
                      <Badge variant="destructive">{row.status}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{formatDate(row.createdAt)}</TableCell>
                  <TableCell className="text-end">
                    <div className="flex justify-end gap-1.5">
                      {row.status === 'pending' && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => approve.mutate(row.token)}
                            disabled={approve.isPending}
                          >
                            <CheckCircle2 className="me-1 h-3.5 w-3.5" />
                            تفعيل
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => reject.mutate(row.token)}
                            disabled={reject.isPending}
                            title="رفض"
                          >
                            <XCircle className="h-4 w-4 text-amber-600" />
                          </Button>
                        </>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          if (window.confirm(`هل أنت متأكد من حذف طلب ${row.companyName}؟`)) {
                            deleteCheckout.mutate(row.token);
                          }
                        }}
                        disabled={deleteCheckout.isPending}
                        title="حذف الطلب"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            <CardTitle>التحكم في اشتراكات الشركات</CardTitle>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => companiesQuery.refetch()}
            disabled={companiesQuery.isFetching}
          >
            <RefreshCw className={`me-1.5 h-3.5 w-3.5 ${companiesQuery.isFetching ? 'animate-spin' : ''}`} />
            تحديث
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الشركة</TableHead>
                <TableHead>الباقة الحالية</TableHead>
                <TableHead>الاستهلاك</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>تنتهي في</TableHead>
                <TableHead className="text-end">تفعيل / إيقاف</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companiesQuery.data?.map((c) => {
                const chosenPlan =
                  selectedPlans[c.id] ?? (c.plan === 'trial' ? 'starter' : c.plan);
                const isActive = c.subStatus === 'active' && c.companyStatus !== 'suspended';
                return (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.phone ?? c.email ?? '—'}
                      </div>
                    </TableCell>
                    <TableCell className="uppercase">{c.plan}</TableCell>
                    <TableCell className="text-xs">
                      {c.invoicesUsed} / {c.invoiceQuota}
                    </TableCell>
                    <TableCell>
                      {isActive ? (
                        <Badge className="bg-emerald-600">نشط</Badge>
                      ) : (
                        <Badge variant="destructive">موقوف / منتهي</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {c.endsAt ? formatDate(c.endsAt) : '—'}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="flex items-center justify-end gap-2">
                        <Select
                          value={chosenPlan}
                          onValueChange={(v) =>
                            setSelectedPlans((prev) => ({ ...prev, [c.id]: v }))
                          }
                        >
                          <SelectTrigger className="h-8 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="starter">Starter</SelectItem>
                            <SelectItem value="professional">Professional</SelectItem>
                            <SelectItem value="enterprise">Enterprise</SelectItem>
                            <SelectItem value="trial">Trial</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          onClick={() =>
                            setCompanySub.mutate({
                              companyId: c.id,
                              action: 'activate',
                              plan: chosenPlan,
                            })
                          }
                          disabled={setCompanySub.isPending}
                        >
                          <CheckCircle2 className="me-1 h-3.5 w-3.5" />
                          تفعيل
                        </Button>
                        {isActive && (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() =>
                              setCompanySub.mutate({
                                companyId: c.id,
                                action: 'suspend',
                              })
                            }
                            disabled={setCompanySub.isPending}
                          >
                            <Ban className="me-1 h-3.5 w-3.5" />
                            إيقاف
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            if (
                              window.confirm(
                                `هل أنت متأكد من حذف شركة "${c.name}" وجميع بياناتها نهائيًا؟`,
                              )
                            ) {
                              deleteCompany.mutate(c.id);
                            }
                          }}
                          disabled={deleteCompany.isPending}
                          title="حذف الشركة"
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!receiptToken} onOpenChange={(v) => !v && setReceiptToken(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>صورة إيصال التحويل</DialogTitle>
          </DialogHeader>
          {receiptToken && (
            <img
              src={`${apiBase}/public/subscription/${receiptToken}/receipt`}
              alt="InstaPay Receipt"
              className="max-h-[70vh] w-full rounded-lg border object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
