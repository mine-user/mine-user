/**
 * 生产预览服务器（bun server/index.ts / node server/index.ts）。
 *
 * 本项目是纯静态站点，这个服务仅用于本地验证构建产物与微信签名接口。
 * 静态文件映射与响应细节位于 server/static-files.ts。
 */
import http from "node:http";
import path from "node:path";
import { handleWechatSign } from "./api/wechat-sign.ts";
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

  const file = staticFiles.resolveFile(url.pathname);
  if (file) {
    staticFiles.sendFile(res, file);
    return;
  }
  staticFiles.sendNotFound(res);
});

server.listen(PORT, HOSTNAME, () => {
  console.log(`预览服务器已启动：http://localhost:${PORT}（静态目录 ${DIST}）`);
});
