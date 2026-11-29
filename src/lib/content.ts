/**
 * 内容层 —— 仅构建期 / 服务端可读（依赖 node:fs）。
 *
 * 职责：
 * - 解析 content/*.md 的 front matter；
 * - 产出 **可 JSON 序列化** 的视图模型（PostSummary / PostDetail），
 *   浏览器包只消费这些纯数据，不再触碰文件系统。
 *
 * 修复记录：
 * - 旧实现对无法解析的日期静默回退 `new Date(0)`（1970-01-01），
 *   会让文章排序、Sitemap 的 lastModified、阅读页日期全部错乱，且无从排查。
 *   现在优先用 front matter，其次回退到文件名前缀的日期，仍然无效则 **构建直接报错**。
 * - 旧实现的缓存签名只用了 mtime + size，且每次访问都要重读全部文件；
 *   现在按文件粒度缓存（mtime + size），只在文件变动时重新解析。
 */

import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { formatDate, makeExcerpt, readingMinutes, toISO } from "./format";
import type { Post, PostDetail, PostSummary, TagInfo } from "./types";

export type { Post };

const ROOT = process.cwd();
/** 文章直接位于 content/ 目录 */
export const POSTS_DIR = path.join(ROOT, "content");

function normalizeImage(p?: string): string | undefined {
  if (!p) return undefined;
  if (/^https?:\/\//i.test(p) || p.startsWith("data:")) return p;
  return p.startsWith("/") ? p : `/${p}`;
}

function toTags(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
  return String(raw)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function slugFromFilename(file: string): string {
  const base = file.replace(/\.md$/i, "");
  // 去掉文件名前缀的日期 YYYY-M-D-（Jekyll 允许月/日不补零），对应原 permalink /:title
  return base.replace(/^\d{4}-\d{1,2}-\d{1,2}-/, "");
}

/**
 * 解析日期：
 * front matter 优先 → 文件名前缀 YYYY-M-D- 次之 → 都没有则抛错（不静默兜底成 1970）。
 */
function parseDate(raw: unknown, file: string): Date {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;

  const text = String(raw ?? "").trim();
  if (text) {
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  const named = /^(\d{4})-(\d{1,2})-(\d{1,2})-/.exec(file);
  if (named) {
    const fallback = new Date(
      Date.UTC(Number(named[1]), Number(named[2]) - 1, Number(named[3]))
    );
    if (!Number.isNaN(fallback.getTime())) return fallback;
  }

  throw new Error(
    `文章 ${file} 的日期无法解析（front matter: ${JSON.stringify(raw)}），请补充合法的 date 字段或用 YYYY-M-D- 前缀命名文件。`
  );
}

interface ParsedFile {
  stat: string;
  post: Post;
}

/** 按文件粒度的解析缓存：文件未变动就不重复读盘 / 解析 front matter。 */
const fileCache = new Map<string, ParsedFile>();

function readPostFile(file: string): Post {
  const full = path.join(POSTS_DIR, file);
  const stat = fs.statSync(full);
  const signature = `${stat.mtimeMs}:${stat.size}`;

  const cached = fileCache.get(file);
  if (cached && cached.stat === signature) return cached.post;

  const { data, content } = matter(fs.readFileSync(full, "utf8"));
  const slug = slugFromFilename(file);
  const post: Post = {
    slug,
    title: String(data.title ?? slug),
    date: parseDate(data.date, file),
    description: data.description ? String(data.description) : undefined,
    image: normalizeImage(data.image ? String(data.image) : undefined),
    tags: toTags(data.tags ?? data.category),
    category: data.category ? String(data.category) : undefined,
    videoEmbed: data.video_embed ? String(data.video_embed) : undefined,
    content,
  };
  fileCache.set(file, { stat: signature, post });
  return post;
}

function listPostFiles(): string[] {
  if (!fs.existsSync(POSTS_DIR)) return [];
  return fs
    .readdirSync(POSTS_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();
}

function loadAllPosts(): Post[] {
  return listPostFiles()
    .map(readPostFile)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function getAllPosts(): Post[] {
  return loadAllPosts();
}

export function getPostSlugs(): string[] {
  return loadAllPosts().map((p) => p.slug);
}

export function getPostBySlug(slug: string): Post | undefined {
  return loadAllPosts().find((p) => p.slug === slug);
}

export function getAllTags(): TagInfo[] {
  const map = new Map<string, number>();
  for (const p of loadAllPosts()) {
    for (const t of p.tags) map.set(t, (map.get(t) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag, "zh-Hans-CN"));
}

export function getPostsByTag(tag: string): Post[] {
  return loadAllPosts().filter((p) => p.tags.includes(tag));
}

/* ------------------------------------------------------------------ *
 * 视图模型：把内部结构转成可 JSON 序列化的纯数据
 * ------------------------------------------------------------------ */

export function toSummary(post: Post): PostSummary {
  return {
    slug: post.slug,
    title: post.title,
    date: toISO(post.date),
    dateLabel: formatDate(post.date),
    excerpt: post.description ?? makeExcerpt(post.content),
    ...(post.description ? { description: post.description } : {}),
    ...(post.image ? { image: post.image } : {}),
    tags: post.tags,
    ...(post.category ? { category: post.category } : {}),
    ...(post.videoEmbed ? { videoEmbed: post.videoEmbed } : {}),
  };
}

export function toDetail(post: Post): PostDetail {
  return {
    ...toSummary(post),
    content: post.content,
    readingMinutes: readingMinutes(post.content),
  };
}
