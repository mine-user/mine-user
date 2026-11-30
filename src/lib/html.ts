/**
 * HTML 文档拼装 —— 仅构建期可读（SSG 阶段使用）。
 *
 * 为什么要自己拼：
 * Next.js 的 metadata 约定（metadata / generateMetadata / 文件式 metadata 路由）
 * 在 Rspack 下没有对应物。这里把「元数据 → HTML」收敛成一个纯函数，
 * 页面级 <head> 完全由构建期数据决定，浏览器端不需要二次计算，
 * 因此不存在 SSR 与 CSR 输出不一致的可能。
 */

import { site } from "./site";
import { SITE_PATH, type PageMeta } from "./seo";
import { themeInitScript } from "./theme-script";
import { FONT_URL } from "./font-assets";
import type { RoutePayload } from "./types";

export interface AssetRef {
  css: string[];
  js: string[];
}

export interface DocumentOptions {
  meta: PageMeta;
  payload: RoutePayload;
  /** 页面主体（已由 renderToString 产出） */
  bodyHtml: string;
  assets: AssetRef;
}

/**
 * 把 JSON 序列化成可以安全放进 <script> 的字面量。
 * 必须转义 "<" 与行分隔符，否则内容里的 </script> 会提前闭合脚本标签。
 */
export function escapeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function metaTag(attrs: Record<string, string>): string {
  const rendered = Object.entries(attrs)
    .map(([key, value]) => `${key}="${escapeAttr(value)}"`)
    .join(" ");
  return `<meta ${rendered}>`;
}

export function renderDocument({ meta, payload, bodyHtml, assets }: DocumentOptions): string {
  const head: string[] = [];

  head.push(`<meta charset="utf-8">`);
  head.push(`<meta name="viewport" content="width=device-width, initial-scale=1">`);

  // 字体预加载：字体是站点唯一的视觉依赖，这里提前开一条连接把它拉下来，
  // 不必等 CSS 解析完才发现 @font-face。配合 font-display: swap，
  // 文字立刻可见、字体到位后整体替换（crossorigin 必填：字体始终以 CORS 模式请求）。
  head.push(
    `<link rel="preload" href="${escapeAttr(FONT_URL)}" as="font" type="font/woff2" crossorigin>`
  );

  head.push(`<title>${escapeAttr(meta.title)}</title>`);
  head.push(metaTag({ name: "description", content: meta.description }));

  if (meta.canonical) {
    head.push(`<link rel="canonical" href="${escapeAttr(meta.canonical)}">`);
  }

  // 搜索引擎抓取策略
  head.push(
    metaTag({
      name: "robots",
      content: "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1",
    })
  );
  // 百度移动搜索适配声明
  head.push(metaTag({ name: "applicable-device", content: "pc,mobile" }));
  // 百度移动搜索：禁止转码
  head.push(`<meta http-equiv="Cache-Control" content="no-transform">`);
  head.push(`<meta http-equiv="Cache-Control" content="no-siteapp">`);

  // 浏览器地址栏 / PWA 主题色（默认跟随系统，用户切换后由脚本覆写）
  head.push(
    metaTag({
      name: "theme-color",
      content: site.colors.background,
      media: "(prefers-color-scheme: light)",
    })
  );
  head.push(
    metaTag({
      name: "theme-color",
      content: site.colors.backgroundDark,
      media: "(prefers-color-scheme: dark)",
    })
  );

  // Open Graph
  head.push(metaTag({ property: "og:type", content: meta.canonical ? "article" : "website" }));
  head.push(metaTag({ property: "og:site_name", content: site.title }));
  head.push(metaTag({ property: "og:title", content: meta.title }));
  head.push(metaTag({ property: "og:description", content: meta.description }));
  head.push(metaTag({ property: "og:locale", content: "zh_CN" }));
  if (meta.canonical) head.push(metaTag({ property: "og:url", content: meta.canonical }));
  if (meta.ogImage) head.push(metaTag({ property: "og:image", content: meta.ogImage }));

  // Twitter / X
  head.push(metaTag({ name: "twitter:card", content: "summary_large_image" }));
  head.push(metaTag({ name: "twitter:title", content: meta.title }));
  head.push(metaTag({ name: "twitter:description", content: meta.description }));
  if (meta.ogImage) head.push(metaTag({ name: "twitter:image", content: meta.ogImage }));
  for (const [key, value] of Object.entries(meta.extra)) {
    head.push(metaTag({ name: key, content: value }));
  }

  // QQ / 微信默认抓取适配：itemprop 微数据
  head.push(metaTag({ itemprop: "name", content: site.title }));
  head.push(metaTag({ itemprop: "description", content: meta.description }));
  if (meta.ogImage) head.push(metaTag({ itemprop: "image", content: meta.ogImage }));

  head.push(
    `<link rel="alternate" type="application/rss+xml" title="${escapeAttr(site.title)}" href="${SITE_PATH.feed}">`
  );
  head.push(`<link rel="manifest" href="${SITE_PATH.manifest}">`);
  head.push(`<link rel="icon" href="/icon.svg" type="image/svg+xml">`);
  head.push(`<link rel="apple-touch-icon" href="/icon.png">`);

  for (const href of assets.css) {
    head.push(`<link rel="stylesheet" href="${escapeAttr(href)}">`);
  }

  // 主题初始化：必须在首帧渲染前执行，否则会出现深色模式闪烁
  head.push(`<script>${themeInitScript}</script>`);

  for (const item of meta.jsonLd) {
    head.push(
      `<script type="application/ld+json">${escapeJsonForScript(item)}</script>`
    );
  }

  const scripts = assets.js
    .map((src) => `<script src="${escapeAttr(src)}" defer></script>`)
    .join("\n    ");

  return `<!doctype html>
<html lang="zh-CN" data-scroll-behavior="smooth">
  <head>
    ${head.join("\n    ")}
  </head>
  <body>
    <div id="root">${bodyHtml}</div>
    <script id="__ROUTE_PAYLOAD__" type="application/json">${escapeJsonForScript(payload)}</script>
    ${scripts}
  </body>
</html>
`;
}
