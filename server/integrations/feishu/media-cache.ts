import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { FeishuClient } from "./client";
import { downloadDriveMedia } from "./drive";
function extension(b: Uint8Array): string {
  if (b[0]===0x89 && b[1]===0x50 && b[2]===0x4e && b[3]===0x47) return ".png";
  if (b[0]===0xff && b[1]===0xd8 && b[2]===0xff) return ".jpg";
  if (String.fromCharCode(...b.slice(0,3))==="GIF") return ".gif";
  if (String.fromCharCode(...b.slice(0,4))==="RIFF" && String.fromCharCode(...b.slice(8,12))==="WEBP") return ".webp";
  if (String.fromCharCode(...b.slice(0,4))==="%PDF") return ".pdf";
  return ".bin";
}
export async function cacheDriveMedia(client: FeishuClient, fileToken: string, publicDir=path.join(process.cwd(),"public","feishu-media")): Promise<{url:string;filePath:string}> {
  const bytes=new Uint8Array(await downloadDriveMedia(client,fileToken));
  if (!bytes.length) throw new Error("Feishu returned an empty media file.");
  const name=createHash("sha256").update(fileToken).digest("hex")+extension(bytes);
  fs.mkdirSync(publicDir,{recursive:true}); const filePath=path.join(publicDir,name);
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath,bytes);
  return {url:`/feishu-media/${name}`,filePath};
}
