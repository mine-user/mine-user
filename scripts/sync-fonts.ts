/**
 * 把生成 OG 分享卡所需的字体复制到 assets/fonts/。
 *
 * 为什么要这一步：
 * 早期实现直接读 node_modules/@fontsource/noto-serif-sc/files/ 下的文件，
 * 依赖的是第三方包的 **内部目录结构** —— 包一改版就断。
 * 现在先把字体复制到项目内的 assets/fonts/，构建脚本只认这个稳定路径。
 *
 * 自 2026-11-30 起，全站字体改为抖音美好体（Douyin Sans Bold）：
 * 源文件 fonts/DouyinSansBold.otf 随仓库入库（构建机无需联网、无需 Python）。
 *
 * 该目录已在 .gitignore 中（字体文件体积大，按需同步）。
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "fonts");
const OUT = path.join(ROOT, "assets", "fonts");

const FILES = ["DouyinSansBold.otf"];

function main() {
  if (!fs.existsSync(SRC)) {
    throw new Error(`未找到字体源目录 ${SRC}，请确认仓库内容完整。`);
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
    throw new Error(`以下字体缺失：${missing.join(", ")}`);
  }
  console.log(`已同步 ${copied} 个 OG 字体文件到 assets/fonts/`);
}

main();
