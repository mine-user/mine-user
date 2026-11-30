import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { FeishuClient } from "./client";
import { downloadDriveMedia } from "./drive";

function extension(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return ".png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return ".jpg";
  if (String.fromCharCode(...bytes.slice(0, 3)) === "GIF") return ".gif";
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return ".webp";
  if (String.fromCharCode(...bytes.slice(0, 4)) === "%PDF") return ".pdf";
  return ".bin";
}

export async function cacheDriveMedia(
  client: FeishuClient,
  fileToken: string,
  publicDir = path.join(process.cwd(), "public", "feishu-media")
): Promise<{ url: string; filePath: string }> {
  const hash = createHash("sha256").update(fileToken).digest("hex");
  fs.mkdirSync(publicDir, { recursive: true });
  const existing = fs.readdirSync(publicDir).find((name) => name.startsWith(hash + "."));
  if (existing) return { url: `/feishu-media/${existing}`, filePath: path.join(publicDir, existing) };

  const bytes = new Uint8Array(await downloadDriveMedia(client, fileToken));
  if (!bytes.length) throw new Error("Feishu returned an empty media file.");
  const filename = hash + extension(bytes);
  const filePath = path.join(publicDir, filename);
  fs.writeFileSync(filePath, bytes);
  return { url: `/feishu-media/${filename}`, filePath };
}
