export function hasMarkdownCode(content: string): boolean {
  return /(^|\n)\s*(?:`{3,}|~{3,})/.test(content) || /<pre\b[\s\S]*?<code\b/i.test(content);
}
