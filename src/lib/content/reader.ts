import fs from "node:fs";
import path from "node:path";
import { parseMarkdownDocument } from "./markdown";
import type { Post } from "../types";
import { readContentSnapshot } from "../../../server/integrations/feishu/snapshot";

export const POSTS_DIR = path.join(process.cwd(), "content");

function normalizeImage(value?: string): string | undefined {
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value) || value.startsWith("data:")) return value;
  return value.startsWith("/") ? value : "/" + value;
}

function normalizeTags(raw: unknown): string[] {
  if (!raw) return [];
  const values = Array.isArray(raw) ? raw : String(raw).split(",");
  return values.map((tag) => String(tag).trim()).filter(Boolean);
}

function slugFromFilename(file: string): string {
  return file.replace(/\.md$/i, "").replace(/^\d{4}-\d{1,2}-\d{1,2}-/, "");
}

function parseDate(raw: unknown, file: string): Date {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
  const value = String(raw ?? "").trim();
  if (value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})-/.exec(file);
  if (match) {
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (!Number.isNaN(date.getTime())) return date;
  }
  throw new Error("Invalid post date in " + file + ". Add a valid date field or use a YYYY-M-D- filename prefix.");
}

interface CacheEntry { signature: string; post: Post }
const cache = new Map<string, CacheEntry>();

function readOne(file: string): Post {
  const fullPath = path.join(POSTS_DIR, file);
  const stat = fs.statSync(fullPath);
  const signature = String(stat.mtimeMs) + ":" + String(stat.size);
  const cached = cache.get(file);
  if (cached?.signature === signature) return cached.post;

  const parsed = parseMarkdownDocument(fs.readFileSync(fullPath, "utf8"));
  const metadata = parsed.metadata;
  const slug = slugFromFilename(file);
  const post: Post = {
    slug,
    title: String(metadata.title ?? slug),
    date: parseDate(metadata.date, file),
    description: metadata.description ? String(metadata.description) : undefined,
    image: normalizeImage(metadata.image ? String(metadata.image) : undefined),
    tags: normalizeTags(metadata.tags ?? metadata.category),
    category: metadata.category ? String(metadata.category) : undefined,
    videoEmbed: metadata.video_embed ? String(metadata.video_embed) : undefined,
    content: parsed.body,
  };
  cache.set(file, { signature, post });
  return post;
}

/** 文件系统边界：查找 Markdown 文件并读取已缓存的文章实体。 */
export function readAllPosts(): Post[] {
  if (process.env.FEISHU_CONTENT_SOURCE !== "markdown") {
    const snapshot = readContentSnapshot();
    if (snapshot?.length) return snapshot.sort((a, b) => b.date.getTime() - a.date.getTime());
  }
  if (!fs.existsSync(POSTS_DIR)) return [];
  return fs.readdirSync(POSTS_DIR)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map(readOne)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}
