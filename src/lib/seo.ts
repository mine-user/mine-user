/**
 * SEO / 社交分享元数据 —— 仅构建期 / 服务端可读。
 *
 * 旧实现在 Next.js 里用 `export const metadata` 声明式导出，
 * 迁移到 Rspack 后改为「纯函数 → 结构化数据 → 由 html.ts 序列化」，
 * 好处是：同一份数据既能生成 <meta>，也能生成 JSON-LD / sitemap / RSS，不会各写一遍。
 */

import { site } from "./site";
import { absoluteUrl, toDisplayDomain } from "./site-url";
import { formatDate, readingMinutes, toISO } from "./format";
import type { Post } from "./types";

export interface PageMeta {
  /** <title> */
  title: string;
  /** meta description */
  description: string;
  /** canonical（绝对地址；站点地址未知时为 null） */
  canonical: string | null;
  /** og:image / twitter:image（绝对地址或相对路径） */
  ogImage: string | null;
  /** JSON-LD 结构化数据 */
  jsonLd: unknown[];
  /** 附加的 meta（twitter:label 等） */
  extra: Record<string, string>;
}

export const SITE_PATH = {
  home: "/",
  tags: "/tags",
  feed: "/feed.xml",
  manifest: "/manifest.webmanifest",
  robots: "/robots.txt",
  sitemap: "/sitemap.xml",
  ogDefault: "/og/default.png",
} as const;

/** 文章的分享卡路径（构建期由 gen-og.ts 落盘）。 */
export function ogImagePath(slug: string): string {
  return `/og/${slug}.png`;
}

/** 站点级 JSON-LD。 */
export function websiteJsonLd(siteUrl: string | null): unknown {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: site.title,
    alternateName: site.alternateName,
    ...(siteUrl ? { url: siteUrl } : {}),
    description: site.description,
    inLanguage: "zh-CN",
  };
}

/** 文章级 JSON-LD。 */
export function postJsonLd(siteUrl: string | null, post: Post): unknown {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description ?? site.description,
    datePublished: toISO(post.date),
    inLanguage: "zh-CN",
    author: {
      "@type": "Person",
      name: site.title,
      ...(siteUrl ? { url: siteUrl } : {}),
    },
    ...(post.image ? { image: absoluteUrl(siteUrl, post.image) } : {}),
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": absoluteUrl(siteUrl, `/${post.slug}`),
    },
  };
}

export function buildHomeMeta(siteUrl: string | null): PageMeta {
  return {
    title: site.title,
    description: site.description,
    canonical: siteUrl ? absoluteUrl(siteUrl, SITE_PATH.home) : null,
    ogImage: absoluteUrl(siteUrl, SITE_PATH.ogDefault),
    jsonLd: [websiteJsonLd(siteUrl)],
    extra: {},
  };
}

export function buildTagsMeta(siteUrl: string | null): PageMeta {
  const description = `浏览${site.title}的全部标签与相关文章。`;
  return {
    title: `标签 | ${site.title}`,
    description,
    canonical: siteUrl ? absoluteUrl(siteUrl, SITE_PATH.tags) : null,
    ogImage: absoluteUrl(siteUrl, SITE_PATH.ogDefault),
    jsonLd: [websiteJsonLd(siteUrl)],
    extra: {},
  };
}

export function buildPostMeta(siteUrl: string | null, post: Post): PageMeta {
  const description = post.description ?? site.description;
  return {
    title: `${post.title} | ${site.title}`,
    description,
    canonical: siteUrl ? absoluteUrl(siteUrl, `/${post.slug}`) : null,
    ogImage: absoluteUrl(siteUrl, ogImagePath(post.slug)),
    jsonLd: [websiteJsonLd(siteUrl), postJsonLd(siteUrl, post)],
    extra: {
      // Slack / Telegram / Discord 的富字段
      "twitter:label1": "阅读时长",
      "twitter:value1": `约 ${readingMinutes(post.content)} 分钟`,
      "twitter:label2": "发布日期",
      "twitter:value2": formatDate(post.date),
    },
  };
}

export function buildNotFoundMeta(siteUrl: string | null): PageMeta {
  return {
    title: `404 | ${site.title}`,
    description: site.description,
    canonical: null,
    ogImage: absoluteUrl(siteUrl, SITE_PATH.ogDefault),
    jsonLd: [],
    extra: {},
  };
}

/* ------------------------------------------------------------------ *
 * robots.txt / sitemap.xml / manifest.webmanifest
 * ------------------------------------------------------------------ */

export function buildRobotsTxt(siteUrl: string | null): string {
  const lines = ["User-agent: *", "Allow: /"];
  if (siteUrl) {
    lines.push(`Host: ${toDisplayDomain(siteUrl)}`);
    lines.push(`Sitemap: ${absoluteUrl(siteUrl, SITE_PATH.sitemap)}`);
  }
  return `${lines.join("\n")}\n`;
}

export interface SitemapEntry {
  path: string;
  lastModified: Date;
  changeFrequency: "daily" | "weekly" | "monthly" | "yearly";
  priority: number;
}

export function buildSitemapXml(siteUrl: string | null, entries: SitemapEntry[]): string {
  // 站点地址未知时无法给出绝对 URL，返回空集合（而不是把 localhost 写进 sitemap）
  if (!siteUrl) return "";

  const urls = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(absoluteUrl(siteUrl, entry.path))}</loc>
    <lastmod>${toISO(entry.lastModified)}</lastmod>
    <changefreq>${entry.changeFrequency}</changefreq>
    <priority>${entry.priority.toFixed(1)}</priority>
  </url>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

export function buildManifestJson(): unknown {
  return {
    name: site.title,
    short_name: site.title,
    description: site.description,
    lang: "zh-CN",
    start_url: "/",
    display: "standalone",
    background_color: site.colors.background,
    theme_color: site.colors.brand,
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}

export function escapeXml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
