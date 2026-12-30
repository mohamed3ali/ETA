import './globals.css';
import type { Metadata } from 'next';
import { Inter, Cairo } from 'next/font/google';
import { Providers } from '@/components/providers';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  variable: '--font-arabic',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://fawtarak.com'),
  title: {
    default: 'فوترك | Fawtarak — منصة الفاتورة الإلكترونية والإيصالات في مصر',
    template: '%s | فوترك Fawtarak',
  },
  description:
    'منصة فوترك (Fawtarak) لإصدار الفواتير الإلكترونية (ETA) والفواتير الداخلية، الإيصال الإلكتروني، إقرار القيمة المضافة، ونموذج 41 للشركات ومكاتب المحاسبة في مصر.',
  keywords: [
    'فوترك',
    'Fawtarak',
    'الفاتورة الإلكترونية مصر',
    'برنامج فاتورة إلكترونية',
    'الإيصال الإلكتروني',
    'مصلحة الضرائب المصرية',
    'إقرار القيمة المضافة',
    'نموذج 41',
    'ETA e-invoice Egypt',
  ],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'ar_EG',
    url: 'https://fawtarak.com',
    siteName: 'فوترك | Fawtarak',
    title: 'فوترك | Fawtarak — فوترة إلكترونية وضريبية ذكية في مصر',
    description:
      'أصدر فواتيرك الإلكترونية والداخلية، تزامن مع بوابة الضرائب، واستخرج إقرار القيمة المضافة ونموذج 41 بضغطة واحدة.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'فوترك | Fawtarak — منصة الفاتورة الإلكترونية في مصر',
    description: 'منصة سحابية متكاملة للفاتورة الإلكترونية والإيصال الإلكتروني والتقارير الضريبية.',
  },
  icons: {
    icon: '/fawtarak-logo.svg',
    apple: '/fawtarak-logo.svg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'فوترك | Fawtarak',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, Windows',
    url: 'https://fawtarak.com',
    inLanguage: ['ar', 'en'],
    description:
      'منصة سحابية للفاتورة الإلكترونية المصرية (ETA)، الفوترة الداخلية، الإيصال الإلكتروني، وإقرارات القيمة المضافة ونموذج 41.',
  };

  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className={`${inter.variable} ${cairo.variable} font-sans`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
