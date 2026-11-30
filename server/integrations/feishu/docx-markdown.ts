import type { FeishuDocumentBlock } from "./docx";
type Obj = Record<string, unknown>;
const BLOCK_TYPES: Record<number, string> = {
  1: "page", 2: "text", 3: "heading1", 4: "heading2", 5: "heading3",
  6: "heading4", 7: "heading5", 8: "heading6", 9: "heading7", 10: "heading8",
  11: "heading9", 12: "bullet", 13: "ordered", 14: "code", 15: "quote",
  17: "todo", 18: "bitable", 19: "callout", 20: "chat_card", 21: "diagram",
  22: "divider", 23: "file", 24: "grid", 25: "grid_column", 26: "iframe",
  27: "image", 28: "isv", 29: "mindnote", 30: "sheet", 31: "table",
  32: "table_cell", 33: "view", 34: "quote_container",
};
const blockType = (b: FeishuDocumentBlock): string => {
  const raw = b.block_type ?? b.type ?? "";
  return typeof raw === "number" ? (BLOCK_TYPES[raw] ?? String(raw)) : String(raw);
};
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
  const type = blockType(b);
  return obj(b[type] ?? b[type.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())]);
}
function render(b: FeishuDocumentBlock, byId: Map<string,FeishuDocumentBlock>, depth=0): string {
  const type = blockType(b); const data = body(b);
  const nested = childIds(b).map(id => { const child=byId.get(id); return child ? render(child,byId,depth+1) : ""; }).filter(Boolean).join("\n");
  const value = richText(data.elements ?? data.runs); const content = value || nested;
  switch(type) {
    case "heading1": return `# ${content}`; case "heading2": return `## ${content}`; case "heading3": return `### ${content}`;
    case "heading4": return `#### ${content}`; case "heading5": return `##### ${content}`; case "heading6": case "heading7": case "heading8": case "heading9": return `###### ${content}`;
    case "bullet": return `${"  ".repeat(Math.max(0,depth-1))}- ${content}`;
    case "ordered": return `${"  ".repeat(Math.max(0,depth-1))}1. ${content}`;
    case "todo": return `- [${obj(data.style).done ? "x" : " "}] ${content}`;
    case "quote": case "quote_container": return content.split("\n").map(x=>`> ${x}`).join("\n");
    case "code": return `\`\`\`${String(obj(data.style).language ?? "")}\n${value}\n\`\`\``;
    case "divider": return "---";
    case "image": { const t=String(data.token ?? data.file_token ?? ""); return t ? `![image](feishu-media:${t})` : ""; }
    case "file": { const t=String(data.token ?? data.file_token ?? ""); return t ? `[${String(data.name ?? "附件")}](feishu-media:${t})` : String(data.name ?? ""); }
    case "callout": return `> **提示**：${content}`;
    case "table": {
      const property = obj(data.property);
      const columns = Number(property.column_size ?? 0);
      const rows = Number(property.row_size ?? 0);
      const cells = childIds(b).map(id => {
        const cell = byId.get(id);
        return cell ? render(cell, byId, depth + 1).replace(/\|/g, "\\|").replace(/\n/g, "<br>") : "";
      });
      if (columns > 0 && rows > 0 && cells.length >= columns * rows) {
        const lines: string[] = [];
        for (let row = 0; row < rows; row++) {
          lines.push("| " + cells.slice(row * columns, (row + 1) * columns).join(" | ") + " |");
        }
        if (lines.length) lines.splice(1, 0, "| " + Array(columns).fill("---").join(" | ") + " |");
        return lines.join("\n");
      }
      return nested || content;
    }
    case "table_cell": return nested || content;
    case "text": return content;
    default: return content;
  }
}
export function documentBlocksToMarkdown(blocks: FeishuDocumentBlock[]): string {
  const byId=new Map(blocks.map(b=>[b.block_id,b])); const children=new Set(blocks.flatMap(childIds));
  return blocks.filter(b=>!children.has(b.block_id)).map(b=>render(b,byId)).filter(Boolean).join("\n\n").replace(/\n{3,}/g,"\n\n").trim();
}
