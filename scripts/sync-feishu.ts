/**
 * 从飞书知识库同步文章。
 *
 * 流程：
 *   1. 读取 FEISHU_* 环境变量（缺失直接失败）；
 *   2. 拉取指定父节点下的直接 docx 子节点；
 *   3. 下载正文图片到 public/media/feishu/；
 *   4. 把文章写成快照 .feishu-cache/posts.json，供后续构建步骤同步读取。
 *
 * 每次运行都会先清空 public/media/feishu/，避免留下不再引用的旧图片。
 * 任何请求失败都会让进程以非 0 退出，从而中断构建。
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createFeishuClient } from "../server/integrations/feishu/client";
import { readFeishuConfig } from "../server/integrations/feishu/config";
import { fetchFeishuPosts } from "../server/integrations/feishu/content-source";
import {
  SNAPSHOT_DIR,
  SNAPSHOT_FILE_NAME,
  toPostSnapshot,
} from "../src/lib/content/snapshot";

const ROOT = process.cwd();
const MEDIA_DIR = path.join(ROOT, "public", "media", "feishu");
const CACHE_DIR = path.join(ROOT, SNAPSHOT_DIR);
const SNAPSHOT_FILE = path.join(CACHE_DIR, SNAPSHOT_FILE_NAME);

/** 用 token 的哈希做文件名，既稳定又不暴露原始 token。 */
function mediaFileName(token: string, ext: string): string {
  return crypto.createHash("sha256").update(token).digest("hex").slice(0, 16) + ext;
}

async function main(): Promise<void> {
  const config = readFeishuConfig();
  const client = createFeishuClient(config);

  fs.rmSync(MEDIA_DIR, { recursive: true, force: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });

  const posts = await fetchFeishuPosts(client, config, {
    writeMedia: (file) => {
      const fileName = mediaFileName(file.token, file.ext);
      fs.writeFileSync(path.join(MEDIA_DIR, fileName), file.data);
      return `/media/feishu/${fileName}`;
    },
  });

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(
    SNAPSHOT_FILE,
    JSON.stringify(posts.map(toPostSnapshot), null, 2),
    "utf8"
  );

  if (posts.length === 0) {
    console.warn(
      `警告：知识库父节点下没有找到 docx 文档，已写入空快照（${path.relative(ROOT, SNAPSHOT_FILE)}）。`
    );
  }

  console.log(
    `已同步 ${posts.length} 篇飞书文章 → ${path.relative(ROOT, MEDIA_DIR)} / ${path.relative(ROOT, SNAPSHOT_FILE)}`
  );
}

main().catch((error: unknown) => {
  console.error("同步飞书内容失败：", error instanceof Error ? error.message : error);
  process.exit(1);
});
