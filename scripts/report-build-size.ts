/**
 * 构建产物体积报告。
 *
 * 读取 Rsbuild 的 index.html 区分首屏入口资源与异步 chunk，
 * 输出原始 / gzip 体积，为页面级分包提供真实数据；不修改构建产物。
 */
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const ROOT = path.join(process.cwd(), "dist", "client");
const INDEX_HTML = path.join(ROOT, "index.html");
const TARGET_EXTENSIONS = new Set([".js", ".css"]);

interface AssetSize {
  file: string;
  bytes: number;
  gzipBytes: number;
}

function collectFiles(dir: string, result: string[] = []): string[] {
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, result);
    else if (TARGET_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) result.push(full);
  }
  return result;
}

function format(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

function readInitialAssets(): Set<string> {
  if (!fs.existsSync(INDEX_HTML)) {
    throw new Error("未找到 dist/client/index.html，请先运行 bun run build:client。");
  }

  const html = fs.readFileSync(INDEX_HTML, "utf8");
  const urls = [
    ...(html.match(/<script\\b[^>]*src="[^"]+"[^>]*>/g) ?? []),
    ...(html.match(/<link\\b[^>]*rel="stylesheet"[^>]*>/g) ?? []),
  ];
  const result = new Set<string>();

  for (const tag of urls) {
    const url = /(?:src|href)="([^"]+)"/.exec(tag)?.[1];
    if (!url) continue;
    const pathname = url.split(/[?#]/, 1)[0].replace(/^\\/+/, "");
    result.add(path.posix.normalize(pathname));
  }
  return result;
}

function main(): void {
  if (!fs.existsSync(ROOT)) {
    throw new Error("未找到 dist/client，请先运行 bun run build。");
  }

  const initialAssets = readInitialAssets();
  const assets: AssetSize[] = collectFiles(ROOT).map((file) => {
    const content = fs.readFileSync(file);
    return {
      file: path.relative(ROOT, file).replace(/\\\\/g, "/"),
      bytes: content.byteLength,
      gzipBytes: gzipSync(content, { level: 9 }).byteLength,
    };
  });

  assets.sort((a, b) => b.bytes - a.bytes);
  const sum = (items: AssetSize[]) =>
    items.reduce(
      (total, asset) => ({
        bytes: total.bytes + asset.bytes,
        gzipBytes: total.gzipBytes + asset.gzipBytes,
      }),
      { bytes: 0, gzipBytes: 0 }
    );
  const initial = assets.filter((asset) => initialAssets.has(asset.file));
  const deferred = assets.filter((asset) => !initialAssets.has(asset.file));
  const totalSize = sum(assets);
  const initialSize = sum(initial);
  const deferredSize = sum(deferred);

  console.log(`构建产物体积（${assets.length} 个 JS/CSS 文件）`);
  console.log(`全部资源：${format(totalSize.bytes)} / gzip ${format(totalSize.gzipBytes)}`);
  console.log(`首屏资源：${format(initialSize.bytes)} / gzip ${format(initialSize.gzipBytes)}（${initial.length} 个）`);
  console.log(`异步资源：${format(deferredSize.bytes)} / gzip ${format(deferredSize.gzipBytes)}（${deferred.length} 个）`);
  console.log("\\n按原始体积排序：");
  for (const asset of assets.slice(0, 30)) {
    const group = initialAssets.has(asset.file) ? "initial" : "async  ";
    console.log(
      `  [${group}] ${format(asset.bytes).padStart(10)}  gzip ${format(asset.gzipBytes).padStart(10)}  ${asset.file}`
    );
  }
}

main();
