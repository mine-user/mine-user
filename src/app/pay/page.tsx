import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';

import { PayPage } from '@/features/donate/pay-page';

export const metadata: Metadata = {
  title: '收银台',
  robots: { index: false, follow: false },
};

// 收银台跟随系统深浅色，浏览器工具栏与页面底色保持一致
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f4f7' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0d12' },
  ],
};

/**
 * 收银台壳完全静态化：令牌（?t= / ?s=）与 UA 环境由 PayPage 在客户端读取，
 * 页面可被静态托管（GitHub Pages）与 CDN 缓存；API 请求经 SITE_API_BASE_URL
 * 跨域到主站（Pages 版）或保持同源（主站版）。
 * useSearchParams 在静态页必须包 Suspense，否则导出构建会 bailout 报错。
 */
export const dynamic = 'force-static';

export default function PayRoute() {
  return (
    <Suspense fallback={null}>
      <PayPage />
    </Suspense>
  );
}
