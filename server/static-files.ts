/**
 * 静态文件服务。
 *
 * 只负责 URL 路径到构建产物的安全映射、MIME 与缓存头、文件响应；
 * API 路由和 HTTP 服务生命周期由 server/index.ts 负责。
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

function cacheControl(file: string): string {
  if (/[/\\]static[/\\]/.test(file) || /[/\\]fonts[/\\]/.test(file)) {
    return "public, max-age=31536000, immutable";
  }
  if (file.endsWith(".html")) return "no-cache";
  return "public, max-age=3600";
}

function safeDecode(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

export function createStaticFileService(distDir: string) {
  const root = path.resolve(distDir);

  function resolveFile(pathname: string): string | null {
    const decoded = safeDecode(pathname);
    if (decoded === null || decoded.includes("\\0")) return null;

    const relative = decoded.replace(/^\\/+/, "");
    const candidate = path.resolve(root, relative);
    if (candidate !== root && !candidate.startsWith(root + path.sep)) return null;

    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
      if (stat.isDirectory()) {
        const index = path.join(candidate, "index.html");
        if (fs.existsSync(index)) return index;
      }
    } catch {
      // 未命中静态文件，交给 404 响应
    }
    return null;
  }

  function sendFile(res: http.ServerResponse, file: string, status = 200): void {
    const ext = path.extname(file).toLowerCase();
    const body = fs.readFileSync(file);
    res.writeHead(status, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "cache-control": cacheControl(file),
      "x-content-type-options": "nosniff",
      "content-length": String(body.byteLength),
    });
    res.end(body);
  }

  function sendNotFound(res: http.ServerResponse): void {
    const page = path.join(root, "404.html");
    if (fs.existsSync(page)) {
      sendFile(res, page, 404);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("404 Not Found");
  }

  return { resolveFile, sendFile, sendNotFound };
}
