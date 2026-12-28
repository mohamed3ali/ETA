'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { useLocale } from '@/lib/i18n';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Button } from '@/components/ui/button';

export default function PrivacyPage() {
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
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">
              {isAr ? 'سياسة الخصوصية وحماية البيانات' : 'Privacy Policy'}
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
                <h2 className="text-xl font-bold">1. البيانات التي نجمعها</h2>
                <p>
                  نجمع فقط البيانات اللازمة لتشغيل حسابك وإصدار الفواتير الإلكترونية أو الداخلية وإدارة فريق العمل، وتشمل:
                  بيانات الشركة (الاسم، الرقم الضريبي، العنوان، كود النشاط)، بيانات المستخدمين (الاسم، البريد الإلكتروني، رقم الهاتف)،
                  ومستندات الفواتير والعملاء والموردين والأصناف التي تقوم بإدخالها أو مزامنتها من بوابة الضرائب المصرية (ETA).
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">2. سرية مفاتيح الربط والتوقيع الإلكتروني</h2>
                <p>
                  بيانات الربط مع مصلحة الضرائب (مثل Client ID و Client Secret) يتم تشفيرها وحفظها بشكل آمن ولا تُستخدم إلا في العمليات التي تطلبها شركتك.
                  كما أن التوقيع الإلكتروني عبر برنامج الختم المحلي (EtaSigner) يتم محلياً على جهازك باستخدام الـ USB Token الخاص بك دون مغادرة المفتاح الخاص للجهاز.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">3. عدم مشاركة البيانات</h2>
                <p>
                  نحن لا نبيع أو نؤجر أو نشارك بياناتك أو بيانات عملائك وفواتيرك مع أي طرف ثالث لأغراض تسويقية أو إعلانية.
                  يقتصر نقل البيانات فقط على الجهات التنظيمية المرتبطة بالخدمة عند طلبك الإرسال (مثل منظومة الفاتورة الإلكترونية لمصلحة الضرائب المصرية) أو مزودي خدمات البريد والاستضافة لتشغيل المنصة.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">4. حقوقك في البيانات</h2>
                <p>
                  تظل جميع فواتيرك وتقاريرك ملكاً خالصاً لشركتك، ويمكنك تصديرها بصيغ Excel و PDF في أي وقت، كما يمكنك طلب حذف حسابك أو بياناتك عبر التواصل مع الدعم الفني.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">5. التواصل معنا</h2>
                <p>
                  لأي استفسارات بخصوص الخصوصية أو أمان البيانات، يمكنك مراسلتنا عبر البريد الإلكتروني: support@fawtarak.com.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">1. Data We Collect</h2>
                <p>
                  We collect only the information required to operate your account, issue electronic or standalone invoices, and manage your team, including company profile details, user contact information, and the invoice/customer/product records you create or sync from the Egyptian Tax Authority (ETA).
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">2. Security of Credentials & Digital Signing</h2>
                <p>
                  ETA integration credentials (Client ID and Client Secret) are stored securely and used solely for requests initiated by your organization. Digital signing via EtaSigner runs locally on your machine with your USB Token so your private key never leaves your hardware.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">3. No Third-Party Data Selling</h2>
                <p>
                  We never sell, rent, or trade your business or customer data to third parties for advertising or marketing. Data is transmitted only to essential infrastructure providers and to the ETA e-Invoicing portal when you submit or sync documents.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-xl font-bold">4. Data Ownership & Export</h2>
                <p>
                  You retain full ownership of your invoices and tax reports and may export them to Excel or PDF at any time, or request account deletion by contacting support@fawtarak.com.
                </p>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
