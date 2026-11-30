/**
 * 纯静态站点预览服务器。
 *
 * 只负责将请求映射到 dist/client 文件，不承载业务 API。
 * 线上部署仍由 Vercel 静态托管；本服务仅用于本地预览构建产物。
 */
import http from "node:http";
import path from "node:path";
import { createStaticFileService } from "./static-files.ts";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist", "client");
const PORT = Number(process.env.PORT ?? 3000);
const HOSTNAME = process.env.HOST ?? "0.0.0.0";
const staticFiles = createStaticFileService(DIST);

const server = http.createServer((req, res) => {
  const host = req.headers.host ?? `localhost:${PORT}`;
  let url: URL;
  try {
    url = new URL(req.url ?? "/", `http://${host}`);
  } catch {
    staticFiles.sendNotFound(res);
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  const file = staticFiles.resolveFile(url.pathname);
  if (file) {
    staticFiles.sendFile(res, file, 200, req.method === "HEAD");
    return;
  }
  staticFiles.sendNotFound(res);
});

server.listen(PORT, HOSTNAME, () => {
  console.log(`预览服务器已启动：http://localhost:${PORT}（静态目录 ${DIST}）`);
});
