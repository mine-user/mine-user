import type { FeishuDocumentBlock } from "./docx";
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === "object" ? v as Obj : {};
function richText(v: unknown): string {
  if (!Array.isArray(v)) return "";
  return v.map(entry => {
    const item = obj(entry); const run = obj(item.text_run ?? item.mention_user ?? item.mention_doc ?? item.equation);
    const content = String(run.content ?? run.name ?? run.text ?? "");
    const style = obj(run.text_element_style); const link = obj(style.link).url;
    return typeof link === "string" && link ? `[${content}](${link})` : content;
  }).join("");
}
const childIds = (b: FeishuDocumentBlock): string[] => Array.isArray(b.children) ? b.children : [];
function body(b: FeishuDocumentBlock): Obj {
  const type = String(b.block_type ?? b.type ?? "");
  return obj(b[type] ?? b[type.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())]);
}
function render(b: FeishuDocumentBlock, byId: Map<string,FeishuDocumentBlock>, depth=0): string {
  const type = String(b.block_type ?? b.type ?? ""); const data = body(b);
  const nested = childIds(b).map(id => { const child=byId.get(id); return child ? render(child,byId,depth+1) : ""; }).filter(Boolean).join("\n");
  const value = richText(data.elements ?? data.runs); const content = value || nested;
  switch(type) {
    case "heading1": return `# ${content}`; case "heading2": return `## ${content}`; case "heading3": return `### ${content}`;
    case "heading4": return `#### ${content}`; case "heading5": return `##### ${content}`; case "heading6": return `###### ${content}`;
    case "bullet": return `${"  ".repeat(Math.max(0,depth-1))}- ${content}`;
    case "ordered": return `${"  ".repeat(Math.max(0,depth-1))}1. ${content}`;
    case "todo": return `- [${obj(data.style).done ? "x" : " "}] ${content}`;
    case "quote": return content.split("\n").map(x=>`> ${x}`).join("\n");
    case "code": return `\`\`\`${String(obj(data.style).language ?? "")}\n${value}\n\`\`\``;
    case "divider": return "---";
    case "image": { const t=String(data.token ?? data.file_token ?? ""); return t ? `![image](feishu-media:${t})` : ""; }
    case "file": { const t=String(data.token ?? data.file_token ?? ""); return t ? `[${String(data.name ?? "附件")}](feishu-media:${t})` : String(data.name ?? ""); }
    case "callout": return `> **提示**：${content}`;
    case "table": case "table_row": case "table_cell": return nested || content;
    default: return content;
  }
}
export function documentBlocksToMarkdown(blocks: FeishuDocumentBlock[]): string {
  const byId=new Map(blocks.map(b=>[b.block_id,b])); const children=new Set(blocks.flatMap(childIds));
  return blocks.filter(b=>!children.has(b.block_id)).map(b=>render(b,byId)).filter(Boolean).join("\n\n").replace(/\n{3,}/g,"\n\n").trim();
}
