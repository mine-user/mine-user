/**
 * 纯格式化工具（客户端与构建期共用，无副作用）。
 *
 * 修复记录：
 * - 旧实现用 `toLocaleDateString("zh-CN")` 格式化日期，服务端 Node 的 ICU 与
 *   浏览器 ICU 输出可能不一致（且跟随运行环境的时区），会造成 hydration 不一致。
 *   现在统一按 **UTC** 手动格式化，字符串在两端逐字节相同。
 */

import { site } from "./site";

/** 把任意日期输入规整成 Date；无法解析时返回 null。 */
export function toDate(input: Date | string | number): Date | null {
  const d = input instanceof Date ? input : new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 站点统一的日期显示格式：2025年11月15日（UTC）。 */
export function formatDate(input: Date | string | number): string {
  const d = toDate(input);
  if (!d) return "";
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

/** ISO 8601（UTC）；无法解析时返回空串。 */
export function toISO(input: Date | string | number): string {
  const d = toDate(input);
  return d ? d.toISOString() : "";
}

/**
 * Markdown → 纯文本。
 * 去掉图片、保留链接文字、去掉 HTML 标签与常见 Markdown 记号。
 */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // 图片
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // 链接保留文字
    .replace(/<[^>]+>/g, " ") // HTML 标签
    .replace(/^#{1,6}\s+/gm, " ") // 标题记号
    .replace(/[#>*_`~|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 按中文阅读速度（site.readingCharsPerMinute，默认 400 字/分钟）估算阅读时长（分钟）。 */
export function readingMinutes(
  markdown: string,
  charsPerMinute: number = site.readingCharsPerMinute
): number {
  const text = markdownToPlainText(markdown);
  return Math.max(1, Math.round(text.length / charsPerMinute));
}

/** 从 Markdown 正文生成纯文本摘要；中文无空格分词，按字符数截断。 */
export function makeExcerpt(
  markdown: string,
  maxChars: number = site.excerptChars
): string {
  const text = markdownToPlainText(markdown);
  if (!text) return "";
  return text.length > maxChars ? `${text.slice(0, maxChars).trimEnd()}…` : text;
}
