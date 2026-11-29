/**
 * 生成与内容相关的静态文件：
 *   search.json          客户端搜索索引
 *   feed.xml             RSS 2.0
 *   robots.txt           爬虫策略
 *   sitemap.xml          站点地图
 *   manifest.webmanifest PWA 清单
 *
 * 用法：
 *   bun scripts/gen-static.ts [输出目录]
 * 默认输出到 dist/client（构建产物）；开发模式传 public 目录，
 * 让 Rsbuild 开发服务器直接以静态资源方式提供。
 *
 * 修复记录：
 * - 旧实现把 feed.xml / search.json 提交进 public/，内容会随文章变动而过期，
 *   且 RSS 里的 <enclosure length="0"> 是无效长度。现在两者都改为构建期生成。
 * - 旧实现的 sitemap 直接写死 site.url（回退到 localhost:3000），
 *   现在站点地址识别不到时干脆不生成 sitemap.xml，而不是把示例域名发出去。
 */

import fs from "node:fs";
import path from "node:path";
import { getAllPosts } from "../src/lib/content";
import { site } from "../src/lib/site";
import { detectSiteUrl } from "../src/lib/site-url";
import { formatDate, makeExcerpt, toISO } from "../src/lib/format";
import {
  buildManifestJson,
  buildRobotsTxt,
  buildSitemapXml,
  escapeXml,
  SITE_PATH,
  type SitemapEntry,
} from "../src/lib/seo";
import type { SearchHit } from "../src/lib/types";

export function generateStaticFiles(outDir: string, siteUrl: string | null): void {
  fs.mkdirSync(outDir, { recursive: true });
  const posts = getAllPosts();

  /* --- search.json：客户端搜索索引 --- */
  const searchIndex: SearchHit[] = posts.map((post) => ({
    title: post.title,
    url: `/${post.slug}`,
    date: toISO(post.date),
    dateLabel: formatDate(post.date),
    ...(post.description ? { description: post.description } : {}),
    ...(post.image ? { image: post.image } : {}),
    tags: post.tags,
    ...(post.category ? { category: post.category } : {}),
    content: makeExcerpt(post.content, 4000),
  }));
  fs.writeFileSync(
    path.join(outDir, "search.json"),
    JSON.stringify(searchIndex, null, 2),
    "utf8"
  );

  /* --- feed.xml：RSS 2.0 --- */
  const selfLink = siteUrl ? `${siteUrl}${SITE_PATH.feed}` : SITE_PATH.feed;
  const channelLink = siteUrl ? `${siteUrl}/` : "/";
  const items = posts
    .map((post) => {
      const link = siteUrl ? `${siteUrl}/${post.slug}` : `/${post.slug}`;
      const categories = post.tags
        .map((tag) => `      <category>${escapeXml(tag)}</category>`)
        .join("\n");
      const summary = post.description ?? makeExcerpt(post.content, 280);
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <description>${escapeXml(summary)}</description>
      <pubDate>${post.date.toUTCString()}</pubDate>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
${categories}
    </item>`;
    })
    .join("\n");

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(site.title)}</title>
    <description>${escapeXml(site.description)}</description>
    <language>zh-CN</language>
    <link>${escapeXml(channelLink)}</link>
    <atom:link href="${escapeXml(selfLink)}" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
  fs.writeFileSync(path.join(outDir, "feed.xml"), rss, "utf8");

  /* --- robots.txt --- */
  fs.writeFileSync(path.join(outDir, "robots.txt"), buildRobotsTxt(siteUrl), "utf8");

  /* --- sitemap.xml（识别不到站点地址时不生成，避免发布示例域名） --- */
  const sitemapPath = path.join(outDir, "sitemap.xml");
  if (siteUrl) {
    const latest = posts[0]?.date ?? new Date();
    const entries: SitemapEntry[] = [
      { path: SITE_PATH.home, lastModified: latest, changeFrequency: "daily", priority: 1 },
      { path: SITE_PATH.tags, lastModified: latest, changeFrequency: "weekly", priority: 0.6 },
      ...posts.map((post) => ({
        path: `/${post.slug}`,
        lastModified: post.date,
        changeFrequency: "monthly" as const,
        priority: 0.8,
      })),
    ];
    fs.writeFileSync(sitemapPath, buildSitemapXml(siteUrl, entries), "utf8");
  } else if (fs.existsSync(sitemapPath)) {
    fs.rmSync(sitemapPath);
  }

  /* --- manifest.webmanifest --- */
  fs.writeFileSync(
    path.join(outDir, "manifest.webmanifest"),
    JSON.stringify(buildManifestJson(), null, 2),
    "utf8"
  );

  console.log(
    `静态文件已生成到 ${outDir}（${searchIndex.length} 篇文章 / feed.xml / robots.txt / sitemap.xml / manifest.webmanifest）`
  );
}

if (import.meta.main) {
  const arg = process.argv[2];
  const outDir = arg
    ? path.resolve(process.cwd(), arg)
    : path.join(process.cwd(), "dist", "client");
  generateStaticFiles(outDir, detectSiteUrl());
}
