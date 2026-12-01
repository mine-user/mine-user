/**
 * 内容读取边界。
 *
 * 文章来自飞书知识库快照（由 `scripts/sync-feishu.ts` 构建期生成），
 * 本地不再维护 Markdown 文章。
 *
 * 保持同步 API，下游（路由、静态文件、SSG、OG）无需感知异步与远端请求。
 */

import fs from "node:fs";
import path from "node:path";
import { fromPostSnapshot, SNAPSHOT_DIR, SNAPSHOT_FILE_NAME, type PostSnapshot } from "./snapshot";
import type { Post } from "../types";

export const SNAPSHOT_FILE = path.join(process.cwd(), SNAPSHOT_DIR, SNAPSHOT_FILE_NAME);

interface CacheEntry {
  signature: string;
  posts: Post[];
}

let cache: CacheEntry | null = null;

function readSnapshot(): unknown {
  const raw = fs.readFileSync(SNAPSHOT_FILE, "utf8");
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error(
      `飞书内容快照不是合法的 JSON：${path.relative(process.cwd(), SNAPSHOT_FILE)}。` +
        `请重新执行 «bun run sync:feishu»。`
    );
  }
}

/** 读取构建期生成的飞书文章快照（按日期倒序）。 */
export function readAllPosts(): Post[] {
  if (!fs.existsSync(SNAPSHOT_FILE)) {
    throw new Error(
      `未找到飞书内容快照 ${path.relative(process.cwd(), SNAPSHOT_FILE)}。` +
        `请先执行 «bun run sync:feishu» 从知识库拉取文章。`
    );
  }

  const stat = fs.statSync(SNAPSHOT_FILE);
  const signature = `${stat.mtimeMs}:${stat.size}`;
  if (cache?.signature === signature) return cache.posts;

  const parsed = readSnapshot();
  if (!Array.isArray(parsed)) {
    throw new Error(
      `飞书内容快照格式不正确（应为文章数组）：${path.relative(process.cwd(), SNAPSHOT_FILE)}。`
    );
  }

  const posts = (parsed as PostSnapshot[])
    .map(fromPostSnapshot)
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  cache = { signature, posts };
  return posts;
}
