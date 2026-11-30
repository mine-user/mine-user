import matter from "gray-matter";

/** Markdown/front matter 解析边界，不负责文件 IO 或页面载荷转换。 */
export interface MarkdownDocument {
  metadata: Record<string, unknown>;
  body: string;
}

export function parseMarkdownDocument(source: string): MarkdownDocument {
  const parsed = matter(source);
  return { metadata: parsed.data as Record<string, unknown>, body: parsed.content };
}
