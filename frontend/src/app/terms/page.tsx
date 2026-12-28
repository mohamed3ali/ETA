'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, FileText } from 'lucide-react';
import { useLocale } from '@/lib/i18n';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Button } from '@/components/ui/button';

export default function TermsPage() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-screen bg-background" dir={isAr ? 'rtl' : 'ltr'}>
      <header className="border-b bg-card/80 backdrop-blur">
        <div className="container mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <Button asChild variant="ghost" size="sm">
            <Link href="/" className="gap-2">
              <BackIcon className="h-4 w-4" />
              {isAr ? 'العودة للرئيسية' : 'Back to home'}
            </Link>
          </Button>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="container mx-auto max-w-4xl px-4 py-12">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FileText className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">
              {isAr ? 'الشروط والأحكام' : 'Terms of Service'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isAr ? 'آخر تحديث: ديسمبر 2026' : 'Last updated: December 2026'}
            </p>
          </div>
        </div>

        <div className="space-y-8 text-sm leading-7 text-foreground/90 md:text-base">
          {isAr ? (
            <>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">1. نطاق الخدمة</h2>
                <p>
                  توفر المنصة أدوات سحابية لإصدار وإدارة الفواتير الضريبية (المرتبطة بمنظومة الفاتورة الإلكترونية المصرية ETA)
                  والفواتير الداخلية (Standalone Mode)، بالإضافة إلى تقارير ضريبة القيمة المضافة ونموذج 41 وإدارة مكاتب المحاسبة.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">2. مسؤولية المستخدم عن البيانات الضريبية</h2>
                <p>
                  تلتزم المنصة بتجهيز البيانات وفق معايير منظومة الضرائب المصرية، بينما يظل العميل مسؤولاً عن صحة الأكواد الضريبية (GS1/EGS)،
                  نسب الضرائب المطبقة، ومراجعة الإقرارات الضريبية قبل اعتمادها وتقديمها رسمياً على بوابة مصلحة الضرائب.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">3. الاشتراكات والتجديد والإلغاء</h2>
                <p>
                  تبدأ الحسابات الجديدة بفترة تجريبية مجانية وفق الحدود الموضحة في صفحة الأسعار. يتم تفعيل الباقات المدفوعة بعد تأكيد الدفع
                  وتظل صالحة طوال مدة الاشتراك (شهرياً أو سنوياً). يمكن ترقية الباقة أو عدم تجديدها في أي وقت دون رسوم خفية.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">4. الاستخدام العادل وحماية الحساب</h2>
                <p>
                  يُحظر إساءة استخدام المنصة أو محاولة الوصول غير المصرح به لحسابات شركات أخرى أو التحايل على حدود التجربة المجانية.
                  كما يتحمل صاحب الحساب مسؤولية الحفاظ على سرية بيانات الدخول وصلاحيات أعضاء الفريق المدعوين.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">1. Scope of Service</h2>
                <p>
                  The platform provides cloud tools for issuing and managing ETA e-Invoices, standalone business invoices, VAT return summaries, Form 41 exports, and multi-company accounting firm workflows.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">2. Tax Data Responsibility</h2>
                <p>
                  While we format and validate documents according to ETA specifications, your company remains responsible for verifying item tax codes, tax rates, and reviewing tax returns prior to official submission.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">3. Subscriptions & Billing</h2>
                <p>
                  New accounts start with a free trial subject to published limits. Paid plans activate upon payment verification and remain valid for the selected billing cycle.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">4. Acceptable Use</h2>
                <p>
                  Abuse of trial limits, unauthorized access attempts, or sharing compromised credentials is prohibited. Account owners are responsible for managing team member permissions.
                </p>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
