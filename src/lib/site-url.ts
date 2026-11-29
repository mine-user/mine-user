/**
 * 站点地址识别 —— 仅构建期 / 服务端可读（依赖 process.env）。
 *
 * 设计要点：
 * 1. 识别不到时返回 null，**不再回退到 localhost**。
 *    旧实现回退到 http://localhost:3000，导致 sitemap / canonical / RSS
 *    会把示例域名当成真域名发布出去（且 `if (!site.url)` 永远为假，是死代码）。
 * 2. 客户端包不引入本文件，浏览器端拿不到域名也不会报错。
 */

function normalizeSiteUrl(value: string | undefined | null): string | null {
  const v = value?.trim().replace(/\/+$/, "");
  if (!v) return null;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/**
 * 按优先级探测站点地址：
 * 显式配置 > 平台注入的域名变量 > 空（表示未部署到公网）。
 */
export function detectSiteUrl(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>
): string | null {
  const candidates = [
    env.PUBLIC_SITE_URL, // 新配置项
    env.NEXT_PUBLIC_SITE_URL, // 兼容旧部署
    env.SITE_URL, // 通用
    env.VERCEL_URL, // Vercel（无协议，需补 https）
    env.CF_PAGES_URL, // Cloudflare Pages
    env.RENDER_EXTERNAL_URL, // Render
    env.NETLIFY_URL, // Netlify
    env.RAILWAY_PUBLIC_DOMAIN, // Railway（无协议，需补 https）
  ];
  for (const candidate of candidates) {
    const normalized = normalizeSiteUrl(candidate);
    if (normalized) return normalized;
  }
  return null;
}

/** 展示用域名：由站点地址派生（去掉协议与尾部斜杠）；未识别到时返回空串。 */
export function toDisplayDomain(url: string | null): string {
  if (!url) return "";
  return url.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

/** 把站内路径拼成绝对地址；站点地址未知时返回相对路径。 */
export function absoluteUrl(siteUrl: string | null, pathname: string): string {
  if (!siteUrl) return pathname;
  return `${siteUrl}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}
