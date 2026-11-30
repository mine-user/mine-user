/**
 * 生产预览服务器（bun server/index.ts / node server/index.ts）。
 *
 * 本项目是纯静态站点，部署时不需要这个服务；
 * 它的用途是：本地验证构建产物（路由、404、缓存头、微信签名接口）。
 *
 * 路由规则与主流静态托管一致：
 *   /            → dist/client/index.html
 *   /tags        → dist/client/tags/index.html
 *   /<slug>      → dist/client/<slug>/index.html
 *   未命中        → dist/client/404.html（HTTP 404）
 *
 * 实现基于 node:http，不依赖 Bun 专有 API，
 * 因此 bun / node 两个运行时都能直接跑起来。
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { handleWechatSign } from "./api/wechat-sign.ts";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist", "client");
const PORT = Number(process.env.PORT ?? 3000);
const HOSTNAME = process.env.HOST ?? "0.0.0.0";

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

/** 带内容哈希的资源可以长期缓存，HTML 与数据文件不缓存。 */
function cacheControl(file: string): string {
  // /static/ 与 /fonts/ 的文件名都带内容哈希，内容一变文件名就变 → 可以长期缓存
  if (/\/static\//.test(file) || /\/fonts\//.test(file)) {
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

/** 把 URL 路径映射到构建产物里的文件；未命中返回 null。 */
function resolveFile(pathname: string): string | null {
  const decoded = safeDecode(pathname);
  if (decoded === null) return null;
  if (decoded.includes("\0")) return null;

  const relative = decoded.replace(/^\/+/, "");
  const candidate = path.resolve(DIST, relative);

  // 防目录穿越：解析后的路径必须仍在 dist/client 内
  if (candidate !== DIST && !candidate.startsWith(DIST + path.sep)) return null;

  try {
    const stat = fs.statSync(candidate);
    if (stat.isFile()) return candidate;
    if (stat.isDirectory()) {
      const index = path.join(candidate, "index.html");
      if (fs.existsSync(index)) return index;
    }
  } catch {
    // 不是实体文件，继续尝试回退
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
  const page = path.join(DIST, "404.html");
  if (fs.existsSync(page)) {
    sendFile(res, page, 404);
    return;
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("404 Not Found");
}

const server = http.createServer((req, res) => {
  const host = req.headers.host ?? `localhost:${PORT}`;
  let url: URL;
  try {
    url = new URL(req.url ?? "/", `http://${host}`);
  } catch {
    sendNotFound(res);
    return;
  }

  if (url.pathname === "/api/wechat-sign") {
    const request = new Request(url, {
      method: req.method ?? "GET",
      headers: req.headers as Record<string, string>,
    });
    handleWechatSign(request)
      .then(async (response) => {
        const body = Buffer.from(await response.arrayBuffer());
        const headers: Record<string, string> = {};
        response.headers.forEach((value, key) => {
          headers[key] = value;
        });
        res.writeHead(response.status, headers);
        res.end(body);
      })
      .catch(() => {
        res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ enabled: false, error: "sign_failed" }));
      });
    return;
  }

  const file = resolveFile(url.pathname);
  if (file) {
    sendFile(res, file);
    return;
  }
  sendNotFound(res);
});

server.listen(PORT, HOSTNAME, () => {
  console.log(`预览服务器已启动：http://localhost:${PORT}（静态目录 ${DIST}）`);
});
