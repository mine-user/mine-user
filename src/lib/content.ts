/**
 * 内容数据层公共门面。
 *
 * 文件读取、Markdown/front matter 解析、页面载荷转换各自独立；
 * 本模块只保留既有 API，避免一次重构引发全仓库导入路径变更。
 */
import { readAllPosts } from "./content/reader";
import { toPostDetail, toPostSummary } from "./content/transform";
import type { Post, PostDetail, PostSummary, TagInfo } from "./types";

export type { Post };
export { POSTS_DIR } from "./content/reader";

export function getAllPosts(): Post[] {
  return readAllPosts();
}

export function getPostSlugs(): string[] {
  return readAllPosts().map((post) => post.slug);
}

export function getPostBySlug(slug: string): Post | undefined {
  return readAllPosts().find((post) => post.slug === slug);
}

export function getAllTags(): TagInfo[] {
  const counts = new Map<string, number>();
  for (const post of readAllPosts()) {
    for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag, "zh-Hans-CN"));
}

export function getPostsByTag(tag: string): Post[] {
  return readAllPosts().filter((post) => post.tags.includes(tag));
}

export function toSummary(post: Post): PostSummary {
  return toPostSummary(post);
}

export function toDetail(post: Post): PostDetail {
  return toPostDetail(post);
}
