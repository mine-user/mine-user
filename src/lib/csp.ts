import { SITE_PWA } from '@/config/site';

/**
 * 页面 CSP 组装的唯一实现，白名单单一来源是 SITE_PWA.csp。
 * 两处消费方：
 *  - next.config headers()：主站（Vercel）以响应头下发，含 frame-ancestors；
 *  - layout.tsx：GitHub Pages（静态导出）无法自定义响应头，
 *    以 <meta http-equiv> 下发 —— frame-ancestors / sandbox / report-uri
 *    在 meta 形态中会被浏览器忽略，故不生成。
 */
export function buildPageCsp(options?: {
  /** 额外放行的 connect-src 来源（Pages 版跨域 API 基址） */
  connectExtra?: string[];
  /** 是否追加 upgrade-insecure-requests（meta 形态固定追加） */
  allowUpgradeInsecureRequests?: boolean;
  /** 是否包含 frame-ancestors（仅响应头形态有效） */
  includeFrameAncestors?: boolean;
}): string {
  const script = SITE_PWA.csp.script.join(' ');
  const connect = [
    ...SITE_PWA.csp.connectShared,
    ...(options?.connectExtra ?? []),
  ]
    .filter(Boolean)
    .join(' ');
  const frame = SITE_PWA.csp.frame.join(' ');

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-eval' 'unsafe-inline' ${script}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${connect}`,
    "worker-src 'self' blob:",
    frame ? `frame-src ${frame}` : "frame-src 'none'",
    "manifest-src 'self'",
    ...(options?.includeFrameAncestors ? ["frame-ancestors 'none'"] : []),
    'base-uri \'self\'',
    'form-action \'self\'',
    ...(options?.allowUpgradeInsecureRequests ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
