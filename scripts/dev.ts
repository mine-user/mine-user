/**
 * 开发模式：
 *   1. 生成开发期的静态数据（public/search.json、public/feed.xml、public/__route-data.json）；
 *   2. 监听 content/ 目录，内容变化时重新生成；
 *   3. 启动 Rsbuild 开发服务器（HMR）。
 *
 * 与生产环境的差别：生产是构建期把 HTML 与数据一起烘进每个页面；
 * 开发没有预渲染步骤，客户端改为读取 /__route-data.json 取到当前路由的数据。
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { buildRoutes } from "./routes.ts";
import { generateStaticFiles } from "./gen-static.ts";
import { detectSiteUrl } from "../src/lib/site-url";
import type { RoutePayload } from "../src/lib/types";

const ROOT = process.cwd();
const PUBLIC = path.join(ROOT, "public");
const CONTENT = path.join(ROOT, "content");

function writeRouteData(): void {
  const routes = buildRoutes(detectSiteUrl());
  const data: Record<string, RoutePayload> = {};
  for (const route of routes) data[route.path] = route.payload;
  fs.mkdirSync(PUBLIC, { recursive: true });
  fs.writeFileSync(path.join(PUBLIC, "__route-data.json"), JSON.stringify(data), "utf8");
}

function regenerate(): void {
  try {
    generateStaticFiles(PUBLIC, detectSiteUrl());
    writeRouteData();
  } catch (error) {
    console.error("生成开发数据失败：", error instanceof Error ? error.message : error);
  }
}

function main() {
  regenerate();

  // 内容变化 → 重新生成数据（防抖，避免连续保存时反复写盘）
  let timer: NodeJS.Timeout | undefined;
  if (fs.existsSync(CONTENT)) {
    fs.watch(CONTENT, { recursive: true }, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(regenerate, 200);
    });
  }

  const bin = path.join(
    ROOT,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "rsbuild.cmd" : "rsbuild"
  );
  const child = spawn(bin, ["dev"], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
  });

  const stop = () => {
    child.kill("SIGTERM");
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  child.on("exit", (code) => process.exit(code ?? 0));
}

main();
