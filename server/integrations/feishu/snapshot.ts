import fs from "node:fs";
import path from "node:path";
import type { Post } from "../../../src/lib/types";
export interface FeishuContentSnapshot {
  version: 1; generatedAt: string; recordCount: number;
  posts: Array<Omit<Post,"date"> & {date:string}>;
}
export function snapshotPath(): string {
  return process.env.FEISHU_SNAPSHOT_PATH?.trim() || path.join(process.cwd(),".cache","feishu","content.json");
}
export function writeContentSnapshot(posts: FeishuSnapshotPost[],recordCount:number): void {
  const target=snapshotPath(); fs.mkdirSync(path.dirname(target),{recursive:true});
  const snapshot:FeishuContentSnapshot={version:1,generatedAt:new Date().toISOString(),recordCount,posts:posts.map(p=>({...p,date:p.date.toISOString()}))};
  const tmp=target+".tmp"; fs.writeFileSync(tmp,JSON.stringify(snapshot),"utf8"); fs.renameSync(tmp,target);
}
export function readContentSnapshot(): FeishuSnapshotPost[] | undefined {
  const target=snapshotPath(); if(!fs.existsSync(target)) return undefined;
  try { const s=JSON.parse(fs.readFileSync(target,"utf8")) as FeishuContentSnapshot;
    if(s.version!==1 || !Array.isArray(s.posts)) return undefined;
    return s.posts.map(p=>({...p,date:new Date(p.date)}));
  } catch { return undefined; }
}
