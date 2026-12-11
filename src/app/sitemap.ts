import type { MetadataRoute } from 'next';

import { SITE_URL } from '@/config/site';
import { SITE_SOCIAL_IMAGE } from '@/config/site/assets';

// output: 'export'（GitHub Pages，见 next.config.ts 的静态导出开关）要求显式声明静态化
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      changeFrequency: 'monthly',
      priority: 1,
      images: [`${SITE_URL}${SITE_SOCIAL_IMAGE.path}`],
    },
  ];
}
