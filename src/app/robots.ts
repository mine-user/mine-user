import type { MetadataRoute } from 'next';

import { SITE_URL } from '@/config/site';

// output: 'export'（GitHub Pages，见 next.config.ts 的静态导出开关）要求显式声明静态化
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: '/api/',
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
