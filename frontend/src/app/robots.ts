import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/login', '/register', '/privacy', '/terms'],
        disallow: ['/dashboard', '/invoices', '/customers', '/admin-payments', '/api', '/pay', '/checkout'],
      },
    ],
    sitemap: 'https://fawtarak.com/sitemap.xml',
  };
}
