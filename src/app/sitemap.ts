import type { MetadataRoute } from 'next';

import { SITE_URL } from '@/config/site';
import { SITE_SOCIAL_IMAGE } from '@/config/site/assets';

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
