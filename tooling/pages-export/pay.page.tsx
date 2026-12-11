import type { Metadata, Viewport } from 'next';

import { PayPage } from '@/features/donate/pay-page';

/**
 * GitHub Pages 静态导出专用的收银台页面变体。
 * CI 在构建前用它替换 src/app/pay/page.tsx（见 .github/workflows/main.yml）。
 *
 * 与动态版的差异：
 *  - output: 'export' 要求页面静态化，路由配置必须是静态字符串，
 *    因此这里直接声明 force-static，而非构建期三元切换；
 *  - 构建期没有请求上下文，不能调用 headers()，
 *    微信 / 支付宝 UA 检测退化为 false，渠道选择走 PayPage 客户端默认逻辑；
 *  - 静态导出时 searchParams 为空，token/statusToken 缺省，
 *    由 PayPage 的无 token 分支兜底展示（Pages 上没有服务端 API，
 *    收银台本就无法完成支付流程）。
 *
 * 走这份变体是为了让 pages 版本构建通过，同时完全不改动正常部署
 * （Vercel）使用的动态版页面源码。
 */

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

export const dynamic = 'force-static';

export default function PayRoute() {
  return <PayPage browserEnv={{ isWechat: false, isAlipay: false }} />;
}
