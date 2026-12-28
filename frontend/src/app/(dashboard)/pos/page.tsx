'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MonitorSmartphone, Plus, Trash2, Copy, CheckCircle2, PauseCircle } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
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

interface PosDevice {
  id: string;
  name: string;
  posSerial: string;
  posOsVersion: string;
  posModelFramework: string;
  isActive: boolean;
  branch?: { id: string; name: string } | null;
}

export default function PosDevicesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [posSerial, setPosSerial] = useState('');
  const [posOsVersion, setPosOsVersion] = useState('Windows 11');
  const [posModelFramework, setPosModelFramework] = useState('ETA-POS-Web');

  const query = useQuery({
    queryKey: ['pos-devices'],
    queryFn: async () => (await api.get<{ data: PosDevice[] }>('/pos-devices')).data.data,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/pos-devices', {
          name,
          posSerial,
          posOsVersion,
          posModelFramework,
        })
      ).data.data,
    onSuccess: () => {
      toast.success('تم تسجيل نقطة البيع بنجاح');
      setOpen(false);
      setName('');
      setPosSerial('');
      qc.invalidateQueries({ queryKey: ['pos-devices'] });
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.error?.message ?? 'تعذر تسجيل نقطة البيع'),
  });

  const toggleMutation = useMutation({
    mutationFn: async (d: PosDevice) =>
      (await api.patch(`/pos-devices/${d.id}`, { isActive: !d.isActive })).data.data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pos-devices'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/pos-devices/${id}`)).data,
    onSuccess: () => {
      toast.success('تم حذف نقطة البيع');
      qc.invalidateQueries({ queryKey: ['pos-devices'] });
    },
  });

  const devices = query.data ?? [];
  const activeCount = devices.filter((d) => d.isActive).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            أجهزة نقاط البيع (POS)
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            سجّل نقاط البيع واربطها بالفروع لإصدار الإيصالات الإلكترونية عبر منظومة الضرائب.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="me-2 h-4 w-4" /> إضافة نقطة بيع POS
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">إجمالي نقاط البيع</div>
              <div className="mt-1 text-2xl font-bold">{devices.length}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
              <MonitorSmartphone className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">نشط</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">{activeCount}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">متوقف</div>
              <div className="mt-1 text-2xl font-bold text-muted-foreground">
                {devices.length - activeCount}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <PauseCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>نقاط البيع المسجلة</CardTitle>
          <CardDescription>تُستخدم تلقائيًا عند إرسال الإيصالات الإلكترونية (E-Receipt API)</CardDescription>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : devices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <MonitorSmartphone className="mb-3 h-10 w-10 text-primary/40" />
              <p className="text-sm font-semibold">لا توجد نقاط بيع مسجلة بعد</p>
              <p className="mb-4 text-xs text-muted-foreground">
                أضف أول نقطة بيع لتفعيل الإيصال الإلكتروني على فروعك.
              </p>
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus className="me-1 h-4 w-4" /> إضافة نقطة بيع
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>الاسم</TableHead>
                  <TableHead>الرقم التسلسلي (POS Serial)</TableHead>
                  <TableHead>نظام التشغيل</TableHead>
                  <TableHead>الإطار</TableHead>
                  <TableHead>الحالة</TableHead>
                  <TableHead>إجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {devices.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">{d.name}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                          {d.posSerial}
                        </code>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          onClick={() => {
                            navigator.clipboard?.writeText(d.posSerial);
                            toast.success('تم نسخ الرقم التسلسلي');
                          }}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell>{d.posOsVersion}</TableCell>
                    <TableCell>{d.posModelFramework}</TableCell>
                    <TableCell>
                      <Badge
                        className="cursor-pointer gap-1.5"
                        variant={d.isActive ? 'default' : 'secondary'}
                        onClick={() => toggleMutation.mutate(d)}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            d.isActive ? 'bg-emerald-300 animate-pulse' : 'bg-muted-foreground'
                          }`}
                        />
                        {d.isActive ? 'نشط' : 'متوقف'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => deleteMutation.mutate(d.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تسجيل نقطة بيع جديدة</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>اسم نقطة البيع</Label>
              <Input
                placeholder="مثال: كاشير الفرع الرئيسي"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <Label>الرقم التسلسلي (POS Serial)</Label>
              <Input
                placeholder="مثال: POS-CAIRO-001"
                value={posSerial}
                onChange={(e) => setPosSerial(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>نظام التشغيل</Label>
                <Input value={posOsVersion} onChange={(e) => setPosOsVersion(e.target.value)} />
              </div>
              <div>
                <Label>Model Framework</Label>
                <Input
                  value={posModelFramework}
                  onChange={(e) => setPosModelFramework(e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
            <Button
              disabled={!name || !posSerial || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
