/**
 * 把生成 OG 分享卡所需的字体从 node_modules 复制到 assets/fonts/。
 *
 * 为什么要这一步：
 * 旧实现（lib/og.ts）直接读 node_modules/@fontsource/noto-serif-sc/files/ 下的文件，
 * 依赖的是第三方包的 **内部目录结构** —— 包一改版就断。
 * 现在先把字体复制到项目内的 assets/fonts/，构建脚本只认这个稳定路径。
 *
 * 该目录已在 .gitignore 中（字体文件体积大，按需同步）。
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "node_modules", "@fontsource", "noto-serif-sc", "files");
const OUT = path.join(ROOT, "assets", "fonts");

const FILES = [
  "noto-serif-sc-chinese-simplified-400-normal.woff2",
  "noto-serif-sc-chinese-simplified-700-normal.woff2",
  "noto-serif-sc-chinese-simplified-900-normal.woff2",
  "noto-serif-sc-latin-400-normal.woff2",
  "noto-serif-sc-latin-700-normal.woff2",
  "noto-serif-sc-latin-900-normal.woff2",
];

function main() {
  if (!fs.existsSync(SRC)) {
    throw new Error(
      `未找到字体源目录 ${SRC}，请先安装依赖（bun install / npm install）。`
    );
  }
  fs.mkdirSync(OUT, { recursive: true });

  let copied = 0;
  const missing: string[] = [];
  for (const name of FILES) {
    const from = path.join(SRC, name);
    if (!fs.existsSync(from)) {
      missing.push(name);
      continue;
    }
    fs.copyFileSync(from, path.join(OUT, name));
    copied++;
  }

  if (missing.length > 0) {
    console.warn(`以下字体缺失，已跳过：${missing.join(", ")}`);
  }
  console.log(`已同步 ${copied} 个 OG 字体文件到 assets/fonts/`);
}

main();
