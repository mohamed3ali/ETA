'use client';

import { useState } from 'react';
import { Printer, Wallet } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

export function SalaryTaxCalculator() {
  const [monthlyGross, setMonthlyGross] = useState('15000');
  const [insuranceWage, setInsuranceWage] = useState('12000');

  const gross = Math.max(0, parseFloat(monthlyGross) || 0);
  const insWage = Math.min(Math.max(parseFloat(insuranceWage) || 0, 0), gross);

  const empSocialMonthly = Math.round(insWage * 0.11 * 100) / 100;
  const compSocialMonthly = Math.round(insWage * 0.1875 * 100) / 100;
  const martyrsMonthly = Math.round(gross * 0.0005 * 100) / 100;

  const annualGross = gross * 12;
  const annualEmpSocial = empSocialMonthly * 12;
  const personalExemption = 20000;
  const taxableAnnual = Math.max(0, annualGross - annualEmpSocial - personalExemption);

  const calcAnnualSalaryTax = (taxable: number): number => {
    const brackets = [
      { from: 0, to: 40000, rate: 0 },
      { from: 40000, to: 55000, rate: 0.1 },
      { from: 55000, to: 70000, rate: 0.15 },
      { from: 70000, to: 200000, rate: 0.2 },
      { from: 200000, to: 400000, rate: 0.225 },
      { from: 400000, to: 1200000, rate: 0.25 },
      { from: 1200000, to: Infinity, rate: 0.275 },
    ];
    let tax = 0;
    for (const b of brackets) {
      if (taxable <= b.from) break;
      tax += (Math.min(taxable, b.to) - b.from) * b.rate;
    }
    return Math.round(tax * 100) / 100;
  };

  const annualTax = calcAnnualSalaryTax(taxableAnnual);
  const monthlyTax = Math.round((annualTax / 12) * 100) / 100;
  const netMonthly =
    Math.round((gross - empSocialMonthly - monthlyTax - martyrsMonthly) * 100) / 100;
  const netAnnual = Math.round(netMonthly * 12 * 100) / 100;

  const netPct = gross > 0 ? Math.round((netMonthly / gross) * 100) : 0;
  const insPct = gross > 0 ? Math.round((empSocialMonthly / gross) * 100) : 0;
  const taxPct = gross > 0 ? Math.max(0, 100 - netPct - insPct) : 0;

  const fmt = (n: number) =>
    n.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' EGP';

  return (
    <Card className="border-primary/20 print:border-none print:shadow-none">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary print:hidden">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>حاسبة ضريبة المرتبات والتأمينات الاجتماعية (مصر)</CardTitle>
            <CardDescription>
              احسب صافي الراتب، حصة الموظف والشركة في التأمينات، الإعفاء الشخصي (20,000 ج.م)، وصندوق الشهداء
            </CardDescription>
          </div>
        </div>
        <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
          <Printer className="me-2 h-4 w-4" /> طباعة قسيمة الراتب (Payslip)
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 print:hidden">
          <div>
            <Label>إجمالي الراتب الشهري (Gross Salary)</Label>
            <Input
              type="number"
              value={monthlyGross}
              onChange={(e) => setMonthlyGross(e.target.value)}
            />
          </div>
          <div>
            <Label>أجر الاشتراك التأميني (Social Insurance Wage)</Label>
            <Input
              type="number"
              value={insuranceWage}
              onChange={(e) => setInsuranceWage(e.target.value)}
            />
          </div>
        </div>

        {/* Visual Breakdown Bar */}
        {gross > 0 && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>توزيع الراتب الشهري</span>
              <span>
                صافي {netPct}% • تأمينات {insPct}% • ضرائب {taxPct}%
              </span>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
              <div className="bg-emerald-500 transition-all" style={{ width: `${netPct}%` }} />
              <div className="bg-blue-500 transition-all" style={{ width: `${insPct}%` }} />
              <div className="bg-amber-500 transition-all" style={{ width: `${taxPct}%` }} />
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border bg-muted/20 p-4">
            <h3 className="text-sm font-semibold">الحساب الشهري (Monthly)</h3>
            <Row label="إجمالي الراتب" value={fmt(gross)} />
            <Row label="تأمينات الموظف (11%)" value={fmt(empSocialMonthly)} />
            <Row label="تأمينات الشركة (18.75%)" value={fmt(compSocialMonthly)} />
            <Row label="صندوق تكريم الشهداء (0.05%)" value={fmt(martyrsMonthly)} />
            <Row label="ضريبة كسب العمل الشهرية" value={fmt(monthlyTax)} />
            <Row label="صافي الراتب الشهري" value={fmt(netMonthly)} highlight />
          </div>
          <div className="space-y-2 rounded-xl border bg-muted/20 p-4">
            <h3 className="text-sm font-semibold">الحساب السنوي (Annual)</h3>
            <Row label="إجمالي الراتب السنوي" value={fmt(annualGross)} />
            <Row label="تأمينات الموظف السنوية" value={fmt(annualEmpSocial)} />
            <Row label="الإعفاء الشخصي السنوي" value={fmt(personalExemption)} />
            <Row label="الوعاء الخاضع للضريبة" value={fmt(taxableAnnual)} />
            <Row label="الضريبة السنوية" value={fmt(annualTax)} />
            <Row label="صافي الراتب السنوي" value={fmt(netAnnual)} highlight />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm ${
        highlight ? 'bg-primary/10 font-bold text-primary' : ''
      }`}
    >
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
