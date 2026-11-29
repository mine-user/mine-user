/**
 * 校验「TS 配置」与「CSS 设计令牌」是否一致。
 *
 * 背景：站点颜色同时出现在两个地方 —— src/lib/site.ts（给分享卡、manifest、
 * HTML meta 用）与 src/styles/uno.css 的 :root 令牌（给页面用）。
 * 旧实现两边各写一份，改了一边忘了另一边，就会出现
 * 「地址栏主题色和页面背景对不上」这类难查的问题。
 *
 * 本脚本把两边的值对齐检查一遍，有不一致就 **以非零退出码失败**，
 * 可以在 CI 里当门禁用。
 */

import fs from "node:fs";
import path from "node:path";
import { site } from "../src/lib/site";

const ROOT = process.cwd();
const CSS = path.join(ROOT, "src", "styles", "uno.css");

/** 从 CSS 的 :root 块里取出 --xxx: value; */
function readTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const rootBlock = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  for (const line of rootBlock.split("\n")) {
    const match = /--([\w-]+)\s*:\s*([^;]+);/.exec(line);
    if (match) tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

/** 解析 CSS 里可能出现的 var(--x) 引用（只处理一层）。 */
function resolve(tokens: Map<string, string>, name: string): string {
  const key = name.replace(/^--/, "");
  const raw = tokens.get(key) ?? name;
  const ref = /^var\(\s*--([\w-]+)\s*\)$/.exec(raw)?.[1];
  if (ref) return tokens.get(ref) ?? raw;
  return raw;
}

/** 归一化颜色：#fff → #ffffff，小写，便于与 TS 里的色值逐字比较。 */
function normalizeColor(value: string): string {
  let v = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short) v = `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return v;
}

function main() {
  if (!fs.existsSync(CSS)) {
    console.error(`未找到样式文件：${CSS}`);
    process.exit(1);
  }

  const tokens = readTokens(fs.readFileSync(CSS, "utf8"));
  const checks: { name: string; css: string; ts: string }[] = [
    {
      name: "品牌色",
      css: resolve(tokens, "--brand-color"),
      ts: site.colors.brand,
    },
    {
      name: "标题色",
      css: resolve(tokens, "--heading-font-color"),
      ts: site.colors.heading,
    },
    {
      name: "次要文字色",
      css: resolve(tokens, "--text-alt-color"),
      ts: site.colors.muted,
    },
    {
      name: "浅色背景",
      css: resolve(tokens, "--background-color"),
      ts: site.colors.background,
    },
    {
      name: "深色背景",
      css: resolve(tokens, "--dark"),
      ts: site.colors.backgroundDark,
    },
  ];

  const failures = checks.filter(
    (c) => normalizeColor(c.css) !== normalizeColor(c.ts)
  );

  for (const check of checks) {
    const ok = normalizeColor(check.css) === normalizeColor(check.ts);
    console.log(
      `${ok ? "✓" : "✗"} ${check.name}：CSS ${check.css} / TS ${check.ts}`
    );
  }

  if (failures.length > 0) {
    console.error(
      `\n设计令牌不一致（${failures.length} 项），请同步 src/lib/site.ts 与 src/styles/uno.css。`
    );
    process.exit(1);
  }

  console.log("\n设计令牌一致 ✓");
}

main();
