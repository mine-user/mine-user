/**
 * 构建产物体积报告。
 *
 * 在 build 完成后运行 `bun run analyze:build`，输出 JS/CSS 原始与 gzip 体积，
 * 为后续代码分割和依赖裁剪提供可比较的基线；不修改构建产物。
 */
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const ROOT = path.join(process.cwd(), "dist", "client");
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

function main(): void {
  if (!fs.existsSync(ROOT)) {
    throw new Error("未找到 dist/client，请先运行 bun run build。");
  }

  const assets: AssetSize[] = collectFiles(ROOT).map((file) => {
    const content = fs.readFileSync(file);
    return {
      file: path.relative(ROOT, file).replace(/\\/g, "/"),
      bytes: content.byteLength,
      gzipBytes: gzipSync(content, { level: 9 }).byteLength,
    };
  });

  assets.sort((a, b) => b.bytes - a.bytes);
  const totals = assets.reduce(
    (sum, asset) => ({
      bytes: sum.bytes + asset.bytes,
      gzipBytes: sum.gzipBytes + asset.gzipBytes,
    }),
    { bytes: 0, gzipBytes: 0 }
  );

  console.log(`构建产物体积（${assets.length} 个 JS/CSS 文件）`);
  console.log(`总计：${format(totals.bytes)} / gzip ${format(totals.gzipBytes)}`);
  console.log("\\n按原始体积排序：");
  for (const asset of assets.slice(0, 20)) {
    console.log(
      `  ${format(asset.bytes).padStart(10)}  gzip ${format(asset.gzipBytes).padStart(10)}  ${asset.file}`
    );
  }
}

main();
