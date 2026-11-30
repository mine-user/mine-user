import { FeishuClient } from "../server/integrations/feishu/client";
import { getFeishuBitableConfig, getFeishuConfig } from "../server/integrations/feishu/config";
import { listBitableRecords } from "../server/integrations/feishu/bitable";
import { getDocumentInfo, listDocumentBlocks } from "../server/integrations/feishu/docx";
import { mapPublishedRecords } from "../server/integrations/feishu/content";
import { documentBlocksToMarkdown } from "../server/integrations/feishu/docx-markdown";
import { cacheDriveMedia } from "../server/integrations/feishu/media-cache";
import { readContentSnapshot, writeContentSnapshot } from "../server/integrations/feishu/snapshot";

function configured(): boolean {
  return Boolean(process.env.FEISHU_APP_ID && process.env.FEISHU_APP_SECRET
    && process.env.FEISHU_BITABLE_APP_TOKEN && process.env.FEISHU_BITABLE_TABLE_ID);
}

async function main() {
  if (!configured()) {
    if (process.env.FEISHU_SYNC_REQUIRED === "true") {
      throw new Error("FEISHU_SYNC_REQUIRED is true but Feishu credentials are incomplete.");
    }
    console.log("Feishu sync skipped: credentials missing; Markdown or the last local snapshot remains available.");
    return;
  }

  try {
    const config = getFeishuConfig();
    const bitable = getFeishuBitableConfig(config);
    const client = new FeishuClient(config);
    const records = await listBitableRecords(client, bitable.appToken, bitable.tableId);
    const mapped = mapPublishedRecords(records, config);
    const previous = readContentSnapshot() ?? [];
    const previousByRecord = new Map(previous.filter((post) => post.sourceRecordId)
      .map((post) => [post.sourceRecordId as string, post]));
    const media = new Map<string, string>();
    const posts = [];
    let reusedDocuments = 0;
    let fetchedDocuments = 0;

    for (const item of mapped) {
      const info = await getDocumentInfo(client, item.documentToken);
      const old = previousByRecord.get(item.sourceRecordId);
      const canReuse = Boolean(old
        && old.documentToken === item.documentToken
        && old.documentRevision === info.revision_id
        && old.sourceModifiedTime === item.sourceModifiedTime
        && Array.isArray(old.mediaTokens));

      let content: string;
      const mediaTokens = new Set<string>();
      if (canReuse && old) {
        content = old.content;
        for (const token of old.mediaTokens ?? []) mediaTokens.add(token);
        reusedDocuments += 1;
      } else {
        const blocks = await listDocumentBlocks(client, item.documentToken);
        content = documentBlocksToMarkdown(blocks);
        for (const match of content.matchAll(/feishu-media:([^\\s)]+)/g)) mediaTokens.add(match[1]);
        fetchedDocuments += 1;
      }

      if (item.coverToken) mediaTokens.add(item.coverToken);
      for (const fileToken of mediaTokens) {
        if (!media.has(fileToken)) {
          media.set(fileToken, (await cacheDriveMedia(client, fileToken)).url);
        }
      }
      if (!canReuse) {
        for (const [fileToken, url] of media) {
          content = content.replaceAll(`feishu-media:${fileToken}`, url);
        }
      }

      posts.push({
        ...item,
        image: item.coverToken ? media.get(item.coverToken) : item.image,
        content,
        documentRevision: info.revision_id,
        mediaTokens: [...mediaTokens],
      });
    }

    writeContentSnapshot(posts, records.length);
    console.log(`Feishu sync successful: ${posts.length} published posts from ${records.length} records; ${reusedDocuments} documents reused, ${fetchedDocuments} fetched.`);
  } catch (error) {
    const snapshot = readContentSnapshot();
    const reason = error instanceof Error ? error.message : "Unknown Feishu sync error.";
    if (snapshot) {
      console.warn(`Feishu sync failed; retaining last successful snapshot (${snapshot.length} posts). ${reason}`);
    } else {
      console.warn(`Feishu sync failed and no snapshot exists; using Markdown fallback. ${reason}`);
    }
    if (process.env.FEISHU_SYNC_REQUIRED === "true") process.exitCode = 1;
  }
}

main();
