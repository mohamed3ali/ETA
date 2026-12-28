'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Send,
  Download,
  Pencil,
  Layers,
  Sparkles,
  FileCheck2,
} from 'lucide-react';
import { toast } from 'sonner';

import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  DialogFooter,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const PLATFORMS = [
  { id: 'generic', label: 'قالب عام (Excel / CSV)', tag: 'عام' },
  { id: 'shopify', label: 'Shopify (شوبيفاي)', tag: 'تجارة إلكترونية' },
  { id: 'amazon', label: 'Amazon (أمازون)', tag: 'تجارة إلكترونية' },
  { id: 'noon', label: 'Noon (نون)', tag: 'تجارة إلكترونية' },
  { id: 'easyorders', label: 'EasyOrders (إيزي أوردر)', tag: 'تجارة إلكترونية' },
  { id: 'clinic', label: 'عيادة / مركز طبي', tag: 'طبي' },
  { id: 'school', label: 'مدرسة / معهد تعليمي', tag: 'تعليمي' },
];

interface NormalizedRow {
  externalRef?: string;
  customerName: string;
  customerTaxId?: string;
  customerPhone?: string;
  issueDate: string;
  description: string;
  etaItemCode?: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  currency: string;
}

interface ImportRow {
  id: string;
  rowIndex: number;
  normalizedData: NormalizedRow;
  errors: string[];
  status: 'valid' | 'error' | 'submitted' | 'failed';
  submissionError?: string | null;
}

interface ImportBatch {
  id: string;
  fileName: string;
  sourcePlatform: string;
  documentType: 'i' | 'r';
  totalRows: number;
  validRows: number;
  errorRows: number;
  submittedRows: number;
  status: string;
  createdAt: string;
  rows?: ImportRow[];
}

export default function BulkImportPage() {
  const qc = useQueryClient();
  const [platform, setPlatform] = useState('generic');
  const [documentType, setDocumentType] = useState<'i' | 'r'>('r');
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [rowFilter, setRowFilter] = useState<'all' | 'valid' | 'error' | 'submitted'>('all');
  const [editingRow, setEditingRow] = useState<ImportRow | null>(null);
  const [editForm, setEditForm] = useState<NormalizedRow | null>(null);

  const batchesQuery = useQuery({
    queryKey: ['bulk-imports'],
    queryFn: async () => (await api.get<{ data: ImportBatch[] }>('/bulk-imports')).data.data,
  });

  const batchDetailQuery = useQuery({
    queryKey: ['bulk-import', activeBatchId],
    enabled: Boolean(activeBatchId),
    queryFn: async () =>
      (await api.get<{ data: ImportBatch }>(`/bulk-imports/${activeBatchId}`)).data.data,
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const fileBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      return (
        await api.post<{ data: ImportBatch }>('/bulk-imports/upload', {
          fileName: file.name,
          fileBase64,
          sourcePlatform: platform,
          documentType,
        })
      ).data.data;
    },
    onSuccess: (batch) => {
      toast.success(
        `تمت قراءة ${batch.totalRows} صف (${batch.validRows} جاهز، ${batch.errorRows} يحتاج مراجعة)`,
      );
      setActiveBatchId(batch.id);
      setRowFilter(batch.errorRows > 0 ? 'error' : 'all');
      qc.invalidateQueries({ queryKey: ['bulk-imports'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'تعذر قراءة الملف'),
  });

  const updateRowMutation = useMutation({
    mutationFn: async () => {
      if (!activeBatchId || !editingRow || !editForm) return;
      return (
        await api.patch(`/bulk-imports/${activeBatchId}/rows/${editingRow.id}`, editForm)
      ).data.data;
    },
    onSuccess: () => {
      toast.success('تم تحديث الصف وإعادة فحصه');
      setEditingRow(null);
      setEditForm(null);
      qc.invalidateQueries({ queryKey: ['bulk-import', activeBatchId] });
      qc.invalidateQueries({ queryKey: ['bulk-imports'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'فشل حفظ التعديل'),
  });

  const submitBatchMutation = useMutation({
    mutationFn: async () => {
      if (!activeBatchId) return;
      return (await api.post(`/bulk-imports/${activeBatchId}/submit`)).data.data;
    },
    onSuccess: (res: any) => {
      toast.success(`تم إرسال ${res.submittedNow} مستند للضرائب بنجاح`);
      qc.invalidateQueries({ queryKey: ['bulk-import', activeBatchId] });
      qc.invalidateQueries({ queryKey: ['bulk-imports'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'فشل الإرسال المجمع'),
  });

  const downloadTemplate = async () => {
    try {
      const res = await api.get(`/bulk-imports/template/${platform}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `template-${platform}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('تعذر تحميل القالب');
    }
  };

  const activeBatch = batchDetailQuery.data;
  const filteredRows = (activeBatch?.rows ?? []).filter((r) =>
    rowFilter === 'all' ? true : r.status === rowFilter,
  );

  const step = !activeBatch ? 1 : activeBatch.submittedRows > 0 ? 3 : 2;

  return (
    <div className="space-y-6">
      {/* Clean Editorial Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            الرفع المجمع (Excel / CSV)
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            ارفع طلبات متجرك أو كشوفات العيادة والمدرسة، راجع الأخطاء وعدّلها قبل الإرسال للضرائب.
          </p>
        </div>
        <Button variant="outline" onClick={downloadTemplate}>
          <Download className="me-2 h-4 w-4" />
          تحميل قالب ({PLATFORMS.find((p) => p.id === platform)?.label})
        </Button>
      </div>

      {/* 3-Step Flow Indicator */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { num: 1, title: 'رفع ملف Excel / CSV', desc: 'اختر المنصة وارفع التقرير' },
          { num: 2, title: 'مراجعة وتصحيح الأخطاء', desc: 'تعديل الصفوف التي بها نقص' },
          { num: 3, title: 'إرسال مجمع للضرائب', desc: 'إصدار ومتابعة حالة القبول' },
        ].map((s) => (
          <div
            key={s.num}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-3.5 transition-all',
              step >= s.num
                ? 'border-primary/30 bg-primary/5 shadow-sm'
                : 'bg-card/50 text-muted-foreground',
            )}
          >
            <div
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                step >= s.num ? 'bg-primary text-primary-foreground' : 'bg-muted',
              )}
            >
              {s.num}
            </div>
            <div>
              <div className="text-sm font-semibold">{s.title}</div>
              <div className="text-xs text-muted-foreground">{s.desc}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Upload Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">إعدادات الرفع والمنصة</CardTitle>
          <CardDescription>اختر المنصة التي صدّرت منها الملف ونوع المستند المطلوب إصداره</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlatform(p.id)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                  platform === p.id
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label>نوع المستند</Label>
              <Select value={documentType} onValueChange={(v) => setDocumentType(v as 'i' | 'r')}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="r">إيصال إلكتروني (B2C — للمستهلك)</SelectItem>
                  <SelectItem value="i">فاتورة إلكترونية (B2B — للشركات)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-2 space-y-2">
              <Label>رفع ملف الطلبات (.xlsx / .csv)</Label>
              <label className="flex h-14 cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 px-4 text-sm font-medium transition-colors hover:border-primary hover:bg-primary/10">
                <Upload className="h-5 w-5 text-primary" />
                <span>
                  {uploadMutation.isPending
                    ? 'جاري قراءة وتحليل الصفوف...'
                    : 'اضغط هنا لاختيار ملف Excel أو CSV'}
                </span>
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  disabled={uploadMutation.isPending}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadMutation.mutate(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Active Batch Staging */}
      {activeBatch && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <StatCard icon={Layers} label="إجمالي الصفوف" value={activeBatch.totalRows} tone="blue" />
            <StatCard
              icon={CheckCircle2}
              label="جاهز للإرسال"
              value={activeBatch.validRows}
              tone="emerald"
            />
            <StatCard
              icon={AlertTriangle}
              label="يحتاج مراجعة"
              value={activeBatch.errorRows}
              tone={activeBatch.errorRows > 0 ? 'rose' : 'emerald'}
            />
            <StatCard
              icon={FileCheck2}
              label="تم الإرسال"
              value={activeBatch.submittedRows}
              tone="violet"
            />
          </div>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle>مراجعة البيانات — {activeBatch.fileName}</CardTitle>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', `الكل (${activeBatch.totalRows})`],
                      ['error', `يحتاج تعديل (${activeBatch.errorRows})`],
                      ['valid', `جاهز (${activeBatch.validRows})`],
                      ['submitted', `تم الإرسال (${activeBatch.submittedRows})`],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      size="sm"
                      variant={rowFilter === key ? 'default' : 'outline'}
                      onClick={() => setRowFilter(key)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
              <Button
                size="lg"
                disabled={activeBatch.validRows === 0 || submitBatchMutation.isPending}
                onClick={() => submitBatchMutation.mutate()}
              >
                <Send className="me-2 h-4 w-4" />
                {submitBatchMutation.isPending
                  ? 'جاري الإرسال...'
                  : `إرسال ${activeBatch.validRows} مستند صالح للضرائب`}
              </Button>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>الحالة</TableHead>
                    <TableHead>العميل</TableHead>
                    <TableHead>الرقم الضريبي</TableHead>
                    <TableHead>التاريخ</TableHead>
                    <TableHead>الصنف / الخدمة</TableHead>
                    <TableHead>الكمية × السعر</TableHead>
                    <TableHead>الأخطاء</TableHead>
                    <TableHead>تعديل</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => (
                    <TableRow
                      key={row.id}
                      className={row.status === 'error' ? 'bg-rose-500/5' : undefined}
                    >
                      <TableCell className="font-mono text-xs">{row.rowIndex}</TableCell>
                      <TableCell>
                        {row.status === 'valid' && (
                          <Badge className="bg-emerald-600 gap-1">
                            <CheckCircle2 className="h-3 w-3" /> جاهز
                          </Badge>
                        )}
                        {row.status === 'error' && (
                          <Badge variant="destructive" className="gap-1">
                            <AlertTriangle className="h-3 w-3" /> يحتاج تعديل
                          </Badge>
                        )}
                        {row.status === 'submitted' && <Badge>تم الإرسال</Badge>}
                        {row.status === 'failed' && <Badge variant="destructive">فشل</Badge>}
                      </TableCell>
                      <TableCell className="font-medium">
                        {row.normalizedData.customerName || '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {row.normalizedData.customerTaxId || '—'}
                      </TableCell>
                      <TableCell className="text-xs">{row.normalizedData.issueDate}</TableCell>
                      <TableCell>{row.normalizedData.description}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {row.normalizedData.quantity} × {row.normalizedData.unitPrice}{' '}
                        {row.normalizedData.currency}
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-destructive">
                        {row.errors.join(' • ') || row.submissionError || '—'}
                      </TableCell>
                      <TableCell>
                        {row.status !== 'submitted' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingRow(row);
                              setEditForm({ ...row.normalizedData });
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredRows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                        لا توجد صفوف مطابقة للفلتر المحدد.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Batch History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">سجل الملفات المرفوعة</CardTitle>
        </CardHeader>
        <CardContent>
          {batchesQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (batchesQuery.data ?? []).length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
              <Sparkles className="mb-2 h-8 w-8 text-primary/40" />
              <p className="text-sm font-medium">لم تقم برفع أي ملفات بعد</p>
              <p className="text-xs">حمّل أحد قوالب Excel بالأعلى وجرب رفعه للمراجعة.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>الملف</TableHead>
                  <TableHead>المنصة</TableHead>
                  <TableHead>النوع</TableHead>
                  <TableHead>الإجمالي / الجاهز / المرسل</TableHead>
                  <TableHead>عرض</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(batchesQuery.data ?? []).map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-medium">{b.fileName}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{b.sourcePlatform}</Badge>
                    </TableCell>
                    <TableCell>{b.documentType === 'r' ? 'إيصال' : 'فاتورة'}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {b.totalRows} / {b.validRows} / {b.submittedRows}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant={activeBatchId === b.id ? 'default' : 'outline'}
                        onClick={() => setActiveBatchId(b.id)}
                      >
                        عرض ومراجعة
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(editingRow)} onOpenChange={(o) => !o && setEditingRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تعديل الصف #{editingRow?.rowIndex}</DialogTitle>
          </DialogHeader>
          {editForm && (
            <div className="grid gap-3 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>اسم العميل</Label>
                  <Input
                    value={editForm.customerName}
                    onChange={(e) => setEditForm({ ...editForm, customerName: e.target.value })}
                  />
                </div>
                <div>
                  <Label>الرقم الضريبي (للفواتير B2B)</Label>
                  <Input
                    value={editForm.customerTaxId ?? ''}
                    onChange={(e) => setEditForm({ ...editForm, customerTaxId: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>التاريخ (YYYY-MM-DD)</Label>
                  <Input
                    value={editForm.issueDate}
                    onChange={(e) => setEditForm({ ...editForm, issueDate: e.target.value })}
                  />
                </div>
                <div>
                  <Label>الوصف / الصنف</Label>
                  <Input
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>الكمية</Label>
                  <Input
                    type="number"
                    value={editForm.quantity}
                    onChange={(e) =>
                      setEditForm({ ...editForm, quantity: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <Label>السعر</Label>
                  <Input
                    type="number"
                    value={editForm.unitPrice}
                    onChange={(e) =>
                      setEditForm({ ...editForm, unitPrice: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <Label>الضريبة %</Label>
                  <Input
                    type="number"
                    value={editForm.taxRate}
                    onChange={(e) =>
                      setEditForm({ ...editForm, taxRate: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingRow(null)}>
              إلغاء
            </Button>
            <Button onClick={() => updateRowMutation.mutate()} disabled={updateRowMutation.isPending}>
              حفظ وإعادة الفحص
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  tone: 'blue' | 'emerald' | 'rose' | 'violet';
}) {
  const tones = {
    blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    violet: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  };
  return (
    <Card>
      <CardContent className="flex items-center justify-between p-4">
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="mt-1 text-2xl font-bold">{value}</div>
        </div>
        <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl', tones[tone])}>
          <Icon className="h-5 w-5" />
        </div>
      </CardContent>
    </Card>
  );
}
