import fs from "node:fs";
import path from "node:path";
import type { Post } from "../../../src/lib/types";

export interface FeishuSnapshotPost extends Post {
  sourceRecordId?: string;
  documentToken?: string;
  sourceModifiedTime?: number;
  documentRevision?: number;
  mediaTokens?: string[];
  coverToken?: string;
}
export interface FeishuContentSnapshot {
  version: 1;
  generatedAt: string;
  recordCount: number;
  posts: Array<Omit<FeishuSnapshotPost, "date"> & { date: string }>;
}

export function snapshotPath(): string {
  return process.env.FEISHU_SNAPSHOT_PATH?.trim()
    || path.join(process.cwd(), ".cache", "feishu", "content.json");
}

export function writeContentSnapshot(posts: FeishuSnapshotPost[], recordCount: number): void {
  const target = snapshotPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const snapshot: FeishuContentSnapshot = {
    version: 1,
    generatedAt: new Date().toISOString(),
    recordCount,
    posts: posts.map((post) => ({ ...post, date: post.date.toISOString() })),
  };
  const temporary = target + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(snapshot), "utf8");
  fs.renameSync(temporary, target);
}

export function readContentSnapshot(): FeishuSnapshotPost[] | undefined {
  const target = snapshotPath();
  if (!fs.existsSync(target)) return undefined;
  try {
    const snapshot = JSON.parse(fs.readFileSync(target, "utf8")) as FeishuContentSnapshot;
    if (snapshot.version !== 1 || !Array.isArray(snapshot.posts)) return undefined;
    return snapshot.posts.map((post) => ({ ...post, date: new Date(post.date) }));
  } catch {
    return undefined;
  }
}
