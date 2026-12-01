/**
 * 静态文件服务：安全路径映射、缓存验证与流式文件响应。
 * 仅在 stat 阶段同步读取元数据；文件正文由 ReadStream 按需传输。
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream";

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
  ".otf": "font/otf",
  ".ttf": "font/ttf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

function cacheControl(file: string): string {
  if (/(^|[\\/])static[\\/]/.test(file)) {
    return "public, max-age=31536000, immutable";
  }
  // 字体文件名不带内容哈希，用较短缓存，替换字体后能及时生效。
  if (/(^|[\\/])fonts[\\/]/.test(file)) return "public, max-age=604800";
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

function makeEtag(stat: fs.Stats): string {
  return 'W/"' + stat.size.toString(16) + "-" + Math.trunc(stat.mtimeMs).toString(16) + '"';
}

export function createStaticFileService(distDir: string) {
  const root = path.resolve(distDir);

  function resolveFile(pathname: string): string | null {
    const decoded = safeDecode(pathname);
    if (decoded === null || decoded.includes("\0") || decoded.includes("\\")) return null;

    const relative = decoded.replace(/^\/+/, "");
    const candidate = path.resolve(root, relative);
    if (candidate !== root && !candidate.startsWith(root + path.sep)) return null;

    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
      if (stat.isDirectory()) {
        const index = path.join(candidate, "index.html");
        if (fs.existsSync(index) && fs.statSync(index).isFile()) return index;
      }
    } catch {
      // 未命中静态文件，交给 404 响应
    }
    return null;
  }

  function sendFile(
    res: http.ServerResponse,
    file: string,
    status = 200,
    headOnly = false
  ): void {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(file);
      if (!stat.isFile()) throw new Error("Not a regular file");
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end(headOnly ? undefined : "404 Not Found");
      return;
    }

    const tag = makeEtag(stat);
    const headers: http.OutgoingHttpHeaders = {
      "content-type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "cache-control": cacheControl(file),
      "x-content-type-options": "nosniff",
      "content-length": stat.size,
      etag: tag,
      "last-modified": stat.mtime.toUTCString(),
      "accept-ranges": "bytes",
    };

    if (res.req.headers["if-none-match"] === tag) {
      res.writeHead(304, { etag: tag, "cache-control": headers["cache-control"] });
      res.end();
      return;
    }

    res.writeHead(status, headers);
    if (headOnly) {
      res.end();
      return;
    }

    pipeline(fs.createReadStream(file), res, (error) => {
      if (error && !res.destroyed) res.destroy(error);
    });
  }

  function sendNotFound(res: http.ServerResponse): void {
    const page = path.join(root, "404.html");
    if (fs.existsSync(page)) {
      sendFile(res, page, 404, res.req.method === "HEAD");
      return;
    }
    res.writeHead(404, {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(res.req.method === "HEAD" ? undefined : "404 Not Found");
  }

  return { resolveFile, sendFile, sendNotFound };
}
