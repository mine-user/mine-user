/**
 * 飞书内容快照。
 *
 * 构建期脚本 `scripts/sync-feishu.ts` 拉取知识库后写入 `.feishu-cache/posts.json`，
 * 其余所有构建步骤只读取这份快照，避免每个脚本都重复请求飞书。
 *
 * 快照是纯 JSON：日期用 ISO 字符串，结构稳定，便于排查与重新生成。
 */

import type { Post } from "../types";

export const SNAPSHOT_DIR = ".feishu-cache";
export const SNAPSHOT_FILE_NAME = "posts.json";

export interface PostSnapshot {
  slug: string;
  title: string;
  /** ISO 8601 */
  date: string;
  description?: string;
  image?: string;
  tags: string[];
  category?: string;
  videoEmbed?: string;
  content: string;
}

export function toPostSnapshot(post: Post): PostSnapshot {
  return {
    slug: post.slug,
    title: post.title,
    date: post.date.toISOString(),
    ...(post.description ? { description: post.description } : {}),
    ...(post.image ? { image: post.image } : {}),
    tags: [...post.tags],
    ...(post.category ? { category: post.category } : {}),
    ...(post.videoEmbed ? { videoEmbed: post.videoEmbed } : {}),
    content: post.content,
  };
}

export function fromPostSnapshot(snapshot: PostSnapshot): Post {
  const date = new Date(snapshot.date);
  if (Number.isNaN(date.getTime())) {
    throw new Error(
      `飞书内容快照中文章「${snapshot.slug}」的 date 无效：${String(snapshot.date)}`
    );
  }

  return {
    slug: String(snapshot.slug),
    title: String(snapshot.title || snapshot.slug),
    date,
    description: snapshot.description,
    image: snapshot.image,
    tags: Array.isArray(snapshot.tags) ? snapshot.tags.map(String) : [],
    category: snapshot.category,
    videoEmbed: snapshot.videoEmbed,
    content: String(snapshot.content ?? ""),
  };
}
