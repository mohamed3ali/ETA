'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Download, FileSpreadsheet, Printer } from 'lucide-react';
import { api } from '@/lib/api';
import { useFormatters } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';

interface StatementData {
  customer: {
    id: string;
    name: string;
    taxRegistrationNumber?: string;
    phone?: string;
    email?: string;
  };
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  entries: Array<{
    id: string;
    date: string;
    kind: 'invoice' | 'credit_note' | 'debit_note' | 'payment';
    kindLabel: string;
    reference: string;
    description: string;
    debit: number;
    credit: number;
    balance: number;
  }>;
}

export default function CustomerStatementPage() {
  const params = useParams<{ id: string }>();
  const customerId = params?.id ?? '';
  const { formatCurrency } = useFormatters();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['customer-statement', customerId, from, to],
    enabled: !!customerId,
    queryFn: async () =>
      (
        await api.get<{ data: StatementData }>(`/customers/${customerId}/statement`, {
          params: { from: from || undefined, to: to || undefined },
        })
      ).data.data,
  });

  const downloadExcel = async () => {
    const res = await api.get(`/customers/${customerId}/statement/excel`, {
      params: { from: from || undefined, to: to || undefined },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `statement-${data?.customer.name || customerId}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon">
            <Link href="/customers">
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold">
              كشف حساب العميل {data?.customer ? `— ${data.customer.name}` : ''}
            </h1>
            <p className="text-sm text-muted-foreground">
              {data?.customer?.taxRegistrationNumber
                ? `الرقم الضريبي: ${data.customer.taxRegistrationNumber}`
                : 'متابعة الفواتير والإشعارات والتحصيلات والرصيد التراكمي'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="me-2 h-4 w-4" />
            طباعة
          </Button>
          <Button onClick={downloadExcel} disabled={!data}>
            <FileSpreadsheet className="me-2 h-4 w-4" />
            تصدير Excel
          </Button>
        </div>
      </div>

      <Card className="print:hidden">
        <CardContent className="flex flex-wrap items-end gap-4 pt-6">
          <div>
            <Label className="text-xs">من تاريخ</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">إلى تاريخ</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          {(from || to) && (
            <Button
              variant="ghost"
              onClick={() => {
                setFrom('');
                setTo('');
              }}
            >
              إعادة ضبط
            </Button>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs text-muted-foreground">رصيد أول المدة</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold">
            {formatCurrency(data?.openingBalance ?? 0)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs text-muted-foreground">إجمالي المدين (فواتير)</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold text-blue-600">
            {formatCurrency(data?.totalDebit ?? 0)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs text-muted-foreground">إجمالي الدائن (تحصيلات / إشعارات)</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold text-emerald-600">
            {formatCurrency(data?.totalCredit ?? 0)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs text-muted-foreground">الرصيد الختامي المستحق</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold text-primary">
            {formatCurrency(data?.closingBalance ?? 0)}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>التاريخ</TableHead>
                <TableHead>الحركة</TableHead>
                <TableHead>المرجع</TableHead>
                <TableHead>البيان</TableHead>
                <TableHead>مدين</TableHead>
                <TableHead>دائن</TableHead>
                <TableHead>الرصيد</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    جاري تحميل كشف الحساب...
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && (data?.entries?.length ?? 0) === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    لا توجد حركات مالية لهذا العميل في الفترة المحددة.
                  </TableCell>
                </TableRow>
              )}
              {data?.entries?.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>{e.date}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        e.kind === 'payment'
                          ? 'default'
                          : e.kind === 'credit_note'
                            ? 'secondary'
                            : 'outline'
                      }
                    >
                      {e.kindLabel}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{e.reference}</TableCell>
                  <TableCell>{e.description}</TableCell>
                  <TableCell className="font-medium">
                    {e.debit > 0 ? formatCurrency(e.debit) : '—'}
                  </TableCell>
                  <TableCell className="font-medium text-emerald-600">
                    {e.credit > 0 ? formatCurrency(e.credit) : '—'}
                  </TableCell>
                  <TableCell className="font-bold">{formatCurrency(e.balance)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
