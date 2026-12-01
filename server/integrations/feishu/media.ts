/**
 * 素材下载与图片扩展名推断。
 *
 * 飞书下载接口常返回 application/octet-stream，因此不能只看 Content-Type，
 * 需要结合文件头识别 PNG / JPEG / GIF / WEBP / BMP / SVG。
 */

import type { FeishuClient } from "./client";

const EXT_BY_CONTENT_TYPE: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/bmp": ".bmp",
  "image/tiff": ".tiff",
  "image/avif": ".avif",
};

function sniffImageExtension(data: Buffer): string | undefined {
  if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) {
    return ".png";
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return ".jpg";
  }
  if (data.length >= 6) {
    const header = data.subarray(0, 6).toString("ascii");
    if (header === "GIF87a" || header === "GIF89a") return ".gif";
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }
  if (data.length >= 2 && data[0] === 0x42 && data[1] === 0x4d) {
    return ".bmp";
  }
  const head = data.subarray(0, 256).toString("utf8").trimStart();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) {
    return ".svg";
  }
  return undefined;
}

export function inferImageExtension(contentType: string | null | undefined, data: Buffer): string {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return EXT_BY_CONTENT_TYPE[type] ?? sniffImageExtension(data) ?? ".bin";
}

export interface DownloadedMedia {
  data: Buffer;
  contentType: string;
  ext: string;
}

export async function downloadMedia(
  client: FeishuClient,
  fileToken: string
): Promise<DownloadedMedia> {
  const media = await client.download(fileToken);
  return {
    ...media,
    ext: inferImageExtension(media.contentType, media.data),
  };
}
