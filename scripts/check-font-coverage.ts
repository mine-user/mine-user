/**
 * 字体覆盖校验 —— 构建期跑一次，防止「文章里出现了字体子集没有的字」被静默发布。
 *
 * 为什么要它：
 * 字体是一个**按字符集裁过的子集**（见 scripts/build-fonts.py）。
 * 站点新增文章后，如果出现子集里没有的字，浏览器会拿系统中文字体顶上 ——
 * 页面看起来「有个别字不一样」，但构建不会报错，很容易漏到线上。
 *
 * 判定分两类：
 *   - 子集缺字、但源字体（fonts/DouyinSansBold.otf）有 → 重新裁一次子集即可修复，
 *     **构建直接失败**并给出修复命令；
 *   - 源字体自己就没有这个字形 → 裁多少次都没有，只能换字体，只告警不失败
 *     （浏览器会回退到 PingFang SC / 微软雅黑，不至于破版）。
 *
 * 扫描范围与裁子集的范围共用 scripts/font-sources.json，两边永远一致。
 *
 * 用法：bun scripts/check-font-coverage.ts
 * 跳过：SKIP_FONT_COVERAGE=1 bun run build
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SOURCES_JSON = path.join(ROOT, "scripts", "font-sources.json");
const CHARSET_JSON = path.join(ROOT, "scripts", "font-charset.json");
const SKIP_DIRS = new Set(["node_modules", "dist", ".git", "public"]);

function expand(patterns: string[]): string[] {
  const files = new Set<string>();

  const matches = (name: string, pattern: string): boolean => {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped.replace(/\*/g, ".*").replace(/\?/g, ".")}$`).test(name);
  };

  const walk = (dir: string, matcher: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full, matcher);
      } else if (matches(entry.name, matcher)) {
        files.add(full);
      }
    }
  };

  for (const pattern of patterns) {
    if (pattern.includes("**")) {
      const [rawBase, rawMatcher] = pattern.split("**", 2);
      const base = rawBase.replace(/\/+$/, "");
      const matcher = rawMatcher.replace(/^\/+/, "");
      const baseDir = path.join(ROOT, base);
      if (fs.existsSync(baseDir) && fs.statSync(baseDir).isDirectory()) {
        walk(baseDir, matcher);
      }
    } else {
      const full = path.join(ROOT, pattern);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        files.add(full);
      }
    }
  }

  return [...files].sort();
}

function parseRanges(text: string): Set<number> {
  const set = new Set<number>();
  for (const part of text.split(",")) {
    const item = part.trim();
    if (!item) continue;
    const [low, high] = item.split("-");
    const start = parseInt(low, 16);
    const end = high ? parseInt(high, 16) : start;
    for (let cp = start; cp <= end; cp += 1) set.add(cp);
  }
  return set;
}

function main(): number {
  if (process.env.SKIP_FONT_COVERAGE === "1") {
    console.log("⏭  已通过 SKIP_FONT_COVERAGE=1 跳过字体覆盖校验。");
    return 0;
  }

  const charset = JSON.parse(fs.readFileSync(CHARSET_JSON, "utf-8"));
  const subset = parseRanges(charset.subsetRanges as string);
  const source = parseRanges(charset.sourceRanges as string);

  const patterns = (JSON.parse(fs.readFileSync(SOURCES_JSON, "utf-8")) as { include: string[] })
    .include;
  const files = expand(patterns);

  const used = new Set<string>();
  const perFile = new Map<string, string[]>();
  for (const file of files) {
    const text = fs.readFileSync(file, "utf-8");
    const chars = [...new Set(text)].filter((c) => c.codePointAt(0)! >= 0x20);
    perFile.set(path.relative(ROOT, file), chars);
    for (const c of chars) used.add(c);
  }

  const missingFromSubset = [...used].filter((c) => !subset.has(c.codePointAt(0)!));
  const fixable = missingFromSubset.filter((c) => source.has(c.codePointAt(0)!));
  const unfixable = missingFromSubset.filter((c) => !source.has(c.codePointAt(0)!));

  console.log(
    `字体覆盖校验：扫描 ${files.length} 个源文件，站点用到 ${used.size} 个不同字符，` +
      `子集覆盖 ${subset.size} 个码位。`
  );

  if (unfixable.length > 0) {
    console.warn(
      `\n⚠️  源字体本身没有这些字形（会回退到系统字体，不影响构建）：\n   ` +
        unfixable
          .map((c) => `${c} (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})`)
          .join("、")
    );
  }

  if (fixable.length > 0) {
    console.error(`\n❌ 站点用字超出了已发布的字体子集（${fixable.length} 个）：`);
    for (const c of fixable) {
      const where = [...perFile.entries()]
        .filter(([, chars]) => chars.includes(c))
        .map(([file]) => file)
        .slice(0, 5);
      console.error(
        `   ${c} (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})  ${where.join(", ")}`
      );
    }
    console.error(
      "\n   修复：在仓库根目录执行 `python3 scripts/build-fonts.py`（会重新裁子集并更新哈希文件名），\n" +
        "        然后把 public/fonts/、src/styles/fonts.css、src/lib/font-assets.ts、scripts/font-charset.json 一起提交。\n" +
        "        确实想跳过：SKIP_FONT_COVERAGE=1 bun run build"
    );
    return 1;
  }

  console.log("✅ 站点用字全部落在字体子集内。");
  return 0;
}

process.exit(main());
