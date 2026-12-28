'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck, Plus, Search, Trash2, Globe2, Building2 } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

interface Supplier {
  id: string;
  name: string;
  taxRegistrationNumber?: string;
  phone?: string;
  email?: string;
  country: string;
  category?: string;
}

export default function SuppliersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [taxRegistrationNumber, setTaxRegistrationNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('EG');
  const [category, setCategory] = useState('');

  const query = useQuery({
    queryKey: ['suppliers', search],
    queryFn: async () =>
      (await api.get<{ data: Supplier[] }>('/suppliers', { params: { search: search || undefined } }))
        .data.data,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/suppliers', {
          name,
          taxRegistrationNumber: taxRegistrationNumber || undefined,
          phone: phone || undefined,
          country: country || 'EG',
          category: category || undefined,
        })
      ).data.data,
    onSuccess: () => {
      toast.success('تمت إضافة المورد بنجاح');
      setOpen(false);
      setName('');
      setTaxRegistrationNumber('');
      setPhone('');
      setCategory('');
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error?.message ?? 'تعذر إضافة المورد'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/suppliers/${id}`)).data,
    onSuccess: () => {
      toast.success('تم حذف المورد');
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
  });

  const suppliers = query.data ?? [];
  const localCount = suppliers.filter((s) => s.country.toUpperCase() === 'EG').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">الموردين والمشتريات</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            سجّل الموردين المحليين والدوليين لربطهم بالمشتريات ونموذج 41.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="me-2 h-4 w-4" /> مورد جديد
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">إجمالي الموردين</div>
              <div className="mt-1 text-2xl font-bold">{suppliers.length}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
              <Truck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">موردون محليون (EG)</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">{localCount}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
              <Building2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">موردون دوليون / استيراد</div>
              <div className="mt-1 text-2xl font-bold text-violet-600">
                {suppliers.length - localCount}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600">
              <Globe2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>قائمة الموردين</CardTitle>
          <div className="relative w-64">
            <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="ps-9"
              placeholder="بحث بالاسم أو الرقم الضريبي..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : suppliers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Truck className="mb-3 h-10 w-10 text-primary/40" />
              <p className="text-sm font-semibold">لا يوجد موردون مسجلون بعد</p>
              <p className="mb-4 text-xs text-muted-foreground">
                أضف مورديك لمتابعة المشتريات والخصم والتحصيل بسهولة.
              </p>
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus className="me-1 h-4 w-4" /> إضافة مورد
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>الاسم</TableHead>
                  <TableHead>الرقم الضريبي</TableHead>
                  <TableHead>الدولة</TableHead>
                  <TableHead>التصنيف</TableHead>
                  <TableHead>الهاتف</TableHead>
                  <TableHead>حذف</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suppliers.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {s.taxRegistrationNumber || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{s.country}</Badge>
                    </TableCell>
                    <TableCell>
                      {s.category ? <Badge variant="secondary">{s.category}</Badge> : '—'}
                    </TableCell>
                    <TableCell>{s.phone || '—'}</TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => deleteMutation.mutate(s.id)}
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
            <DialogTitle>إضافة مورد جديد</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>اسم المورد</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>الرقم الضريبي</Label>
                <Input
                  value={taxRegistrationNumber}
                  onChange={(e) => setTaxRegistrationNumber(e.target.value)}
                />
              </div>
              <div>
                <Label>الدولة (مثال: EG / CN)</Label>
                <Input value={country} onChange={(e) => setCountry(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>الهاتف</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <Label>التصنيف</Label>
                <Input
                  placeholder="مثال: استيراد / خدمات"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
            <Button disabled={!name || createMutation.isPending} onClick={() => createMutation.mutate()}>
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
