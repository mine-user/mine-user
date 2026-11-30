/**
 * 路由表 —— 构建期与开发期共用。
 *
 * 这里是「URL ↔ 页面 ↔ 路由载荷」的唯一映射来源：
 * - scripts/build-ssg.ts 用它生成每个 URL 的静态 HTML；
 * - scripts/dev.ts 用它生成开发期的 /__route-data.json。
 * 两边共用同一份定义，避免「构建能出页面、开发却是 404」这种偏差。
 */

import { getAllPosts, toDetail, toSummary } from "../src/lib/content";
import type { Post } from "../src/lib/types";
import {
  buildHomeMeta,
  buildNotFoundMeta,
  buildPostMeta,
  buildTagsMeta,
  type PageMeta,
} from "../src/lib/seo";
import type { RoutePayload, TagInfo } from "../src/lib/types";

export interface RouteDef {
  /** 站内路径（"/"、"/tags"、"/<slug>"） */
  path: string;
  /** 路由载荷（同时用于 SSR 数据与客户端 hydration） */
  payload: RoutePayload;
  /** 该页面的 SEO 元数据 */
  meta: PageMeta;
}

/** 为每篇文章的标签建立索引；整个构建过程只遍历文章与标签一次。 */
function groupPostsByTag(posts: Post[]): {
  tags: TagInfo[];
  postsByTag: Record<string, ReturnType<typeof toSummary>[]>;
} {
  const grouped = new Map<string, Post[]>();

  for (const post of posts) {
    for (const tag of post.tags) {
      const taggedPosts = grouped.get(tag);
      if (taggedPosts) taggedPosts.push(post);
      else grouped.set(tag, [post]);
    }
  }

  const tags = [...grouped.entries()]
    .map(([tag, taggedPosts]) => ({ tag, count: taggedPosts.length }))
    .sort((a, b) => a.tag.localeCompare(b.tag, "zh-Hans-CN"));

  const postsByTag: Record<string, ReturnType<typeof toSummary>[]> = {};
  for (const [tag, taggedPosts] of grouped) {
    postsByTag[tag] = taggedPosts.map(toSummary);
  }

  return { tags, postsByTag };
}

/** 生成全部路由（首页 / 标签页 / 每篇文章 / 404）。 */
export function buildRoutes(siteUrl: string | null): RouteDef[] {
  // 所有路由复用同一份已排序文章数据，避免反复扫描 content/ 与重复分组。
  const posts = getAllPosts();
  const common = {
    year: new Date().getUTCFullYear(),
    postCount: posts.length,
  };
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

  // 标签页：一次遍历完成标签计数与文章分组
  const { tags, postsByTag } = groupPostsByTag(posts);
  routes.push({
    path: "/tags",
    meta: buildTagsMeta(siteUrl),
    payload: {
      kind: "tags",
      pathname: "/tags",
      ...common,
      tags,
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
