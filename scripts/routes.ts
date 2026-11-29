/**
 * 路由表 —— 构建期与开发期共用。
 *
 * 这里是「URL ↔ 页面 ↔ 路由载荷」的唯一映射来源：
 * - scripts/build-ssg.ts 用它生成每个 URL 的静态 HTML；
 * - scripts/dev.ts 用它生成开发期的 /__route-data.json。
 * 两边共用同一份定义，避免「构建能出页面、开发却是 404」这种偏差。
 */

import {
  getAllPosts,
  getAllTags,
  getPostsByTag,
  toDetail,
  toSummary,
} from "../src/lib/content";
import {
  buildHomeMeta,
  buildNotFoundMeta,
  buildPostMeta,
  buildTagsMeta,
  type PageMeta,
} from "../src/lib/seo";
import type { RoutePayload } from "../src/lib/types";

export interface RouteDef {
  /** 站内路径（"/"、"/tags"、"/<slug>"） */
  path: string;
  /** 路由载荷（同时用于 SSR 数据与客户端 hydration） */
  payload: RoutePayload;
  /** 该页面的 SEO 元数据 */
  meta: PageMeta;
}

/** 版权年份与文章总数在构建期确定，避免 SSR / CSR 取值不同。 */
function buildCommon() {
  const posts = getAllPosts();
  return {
    year: new Date().getUTCFullYear(),
    postCount: posts.length,
  };
}

/** 生成全部路由（首页 / 标签页 / 每篇文章 / 404）。 */
export function buildRoutes(siteUrl: string | null): RouteDef[] {
  const posts = getAllPosts();
  const common = buildCommon();
  const routes: RouteDef[] = [];

  // 首页
  routes.push({
    path: "/",
    meta: buildHomeMeta(siteUrl),
    payload: {
      kind: "home",
      pathname: "/",
      ...common,
      posts: posts.map(toSummary),
    },
  });

  // 标签页
  const tagInfos = getAllTags();
  const postsByTag: Record<string, ReturnType<typeof toSummary>[]> = {};
  for (const { tag } of tagInfos) {
    postsByTag[tag] = getPostsByTag(tag).map(toSummary);
  }
  routes.push({
    path: "/tags",
    meta: buildTagsMeta(siteUrl),
    payload: {
      kind: "tags",
      pathname: "/tags",
      ...common,
      tags: tagInfos,
      postsByTag,
    },
  });

  // 文章页
  for (const post of posts) {
    routes.push({
      path: `/${post.slug}`,
      meta: buildPostMeta(siteUrl, post),
      payload: {
        kind: "post",
        pathname: `/${post.slug}`,
        ...common,
        post: toDetail(post),
      },
    });
  }

  // 404 页
  routes.push({
    path: "/404",
    meta: buildNotFoundMeta(siteUrl),
    payload: {
      kind: "not-found",
      pathname: "/404",
      ...common,
      posts: posts.slice(0, 3).map(toSummary),
    },
  });

  return routes;
}

/**
 * 路径 → 输出文件（相对 dist/client）。
 * 采用「目录 + index.html」形式，任何静态托管（Vercel / Netlify / Nginx / OSS）
 * 都能在不做 rewrite 的情况下直接命中 /tags、/<slug> 这类无扩展名 URL。
 */
export function routeToOutputFile(path: string): string {
  if (path === "/") return "index.html";
  if (path === "/404") return "404.html";
  return `${path.replace(/^\//, "").replace(/\/+$/, "")}/index.html`;
}
