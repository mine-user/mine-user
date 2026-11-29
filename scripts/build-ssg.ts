/**
 * SSG：为每个路由生成一份静态 HTML。
 *
 * 架构说明（与 Next.js 的根本差异）：
 * Next.js 的 App Router 在 **请求时** 渲染（RSC + 流式 SSR），产出 .next/server 产物；
 * 这里改成 **构建时** 渲染，每个 URL 对应一份完整 HTML（目录式 index.html）。
 * 好处：
 * - 部署到任意静态托管即可，不需要 Node 运行时；
 * - 首屏无 JS 参与，CLS / LCP 表现更好；
 * - 构建期就能把标题、摘要、日期等全部算好，浏览器端不做任何格式化。
 */

import fs from "node:fs";
import path from "node:path";
import { renderPage } from "../src/entry-server";
import { renderDocument, type AssetRef } from "../src/lib/html";
import { detectSiteUrl } from "../src/lib/site-url";
import { buildRoutes, routeToOutputFile } from "./routes.ts";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist", "client");

/**
 * 从 Rsbuild 产出的 index.html 里提取 CSS / JS 资源地址。
 * Rsbuild 会做代码分割，产物里的 <link rel="stylesheet"> 与 <script src> 就是首屏需要的全部资源。
 */
function readAssets(): AssetRef {
  const indexPath = path.join(DIST, "index.html");
  if (!fs.existsSync(indexPath)) {
    throw new Error(
      "未找到 dist/client/index.html，请先执行「bun run build:client」。"
    );
  }
  const html = fs.readFileSync(indexPath, "utf8");

  const css: string[] = [];
  for (const tag of html.match(/<link\b[^>]*>/g) ?? []) {
    if (!/rel="stylesheet"/.test(tag)) continue;
    const href = /href="([^"]+)"/.exec(tag)?.[1];
    if (href) css.push(href);
  }

  const js: string[] = [];
  for (const tag of html.match(/<script\b[^>]*>/g) ?? []) {
    const src = /src="([^"]+)"/.exec(tag)?.[1];
    if (src) js.push(src);
  }

  return { css: [...new Set(css)], js: [...new Set(js)] };
}

function main() {
  const assets = readAssets();
  const siteUrl = detectSiteUrl();
  const routes = buildRoutes(siteUrl);

  for (const route of routes) {
    const bodyHtml = renderPage(route.payload);
    const html = renderDocument({
      meta: route.meta,
      payload: route.payload,
      bodyHtml,
      assets,
    });

    const outFile = path.join(DIST, routeToOutputFile(route.path));
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, html, "utf8");
  }

  console.log(
    `已生成 ${routes.length} 个静态页面 → dist/client/（站点地址：${siteUrl ?? "未配置，canonical/sitemap 留空"}）`
  );
}

main();
