/**
 * 飞书知识库 → 博客文章。
 *
 * 编排流程：
 *   1. 列出父节点下的直接子节点，只保留 docx；
 *   2. 逐篇读取文档块，收集图片并下载；
 *   3. 块结构转 Markdown（图片链接改写为本地站点路径）；
 *   4. 组装 Post：slug/标题/日期来自节点，摘要截断自正文，封面取正文首图。
 */

import { makeExcerpt } from "../../../src/lib/format";
import type { Post } from "../../../src/lib/types";
import type { FeishuClient } from "./client";
import type { FeishuConfig } from "./config";
import { collectImageTokens, listDocumentBlocks } from "./docx";
import { downloadMedia } from "./media";
import { renderDocxMarkdown } from "./markdown";
import { listWikiChildNodes, type WikiNode } from "./wiki";

export interface FeishuMediaFile {
  token: string;
  data: Buffer;
  contentType: string;
  ext: string;
}

export interface FeishuContentSourceOptions {
  /** 把下载到的图片落盘，返回站点内可访问路径（如 /media/feishu/xxx.png）。 */
  writeMedia: (file: FeishuMediaFile) => string | Promise<string>;
  /** 文档之间的间隔（毫秒），避免触发文档接口 5 次/秒 的频率限制。 */
  requestDelayMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseNodeDate(node: WikiNode): Date {
  const raw = node.objCreateTime ?? node.nodeCreateTime;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(`飞书节点「${node.title || node.nodeToken}」缺少有效的创建时间，无法生成文章日期。`);
  }
  return new Date(seconds * 1000);
}

/** 拉取知识库中的全部文章（按日期倒序）。 */
export async function fetchFeishuPosts(
  client: FeishuClient,
  config: FeishuConfig,
  options: FeishuContentSourceOptions
): Promise<Post[]> {
  const nodes = await listWikiChildNodes(client, {
    spaceId: config.spaceId,
    parentNodeToken: config.parentNodeToken,
  });

  const seenDocuments = new Set<string>();
  const documents = nodes.filter((node) => {
    if (node.objType.toLowerCase() !== "docx") return false;
    if (seenDocuments.has(node.objToken)) return false;
    seenDocuments.add(node.objToken);
    return true;
  });

  const delay = options.requestDelayMs ?? 200;
  const posts: Post[] = [];

  for (let index = 0; index < documents.length; index += 1) {
    const node = documents[index];
    if (index > 0 && delay > 0) await sleep(delay);

    const blocks = await listDocumentBlocks(client, node.objToken);
    const imageTokens = collectImageTokens(blocks);

    const imageUrls = new Map<string, string>();
    for (const token of imageTokens) {
      const media = await downloadMedia(client, token);
      const url = await options.writeMedia({
        token,
        data: media.data,
        contentType: media.contentType,
        ext: media.ext,
      });
      imageUrls.set(token, url);
    }

    const content = renderDocxMarkdown(blocks, {
      imageUrl: (token) => imageUrls.get(token),
    });
    const description = makeExcerpt(content, 120) || undefined;

    posts.push({
      slug: node.nodeToken,
      title: node.title.trim() || node.nodeToken,
      date: parseNodeDate(node),
      ...(description ? { description } : {}),
      ...(imageTokens[0] ? { image: imageUrls.get(imageTokens[0]) } : {}),
      tags: [],
      content,
    });
  }

  return posts.sort((a, b) => b.date.getTime() - a.date.getTime());
}
