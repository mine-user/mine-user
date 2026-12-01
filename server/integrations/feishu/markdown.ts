/**
 * 飞书 Docx Block → Markdown。
 *
 * 覆盖博客常用块：标题、正文、项目符号 / 有序列表、代码、引用、待办、
 * 分割线、图片、表格、高亮块、分栏。未知块若带 children 则递归展开，
 * 否则直接忽略，保证转换结果始终是合法 Markdown。
 */

import type { DocxBlock, DocxBlockText, DocxTextElement } from "./docx";

/** block_type → Markdown 标题级别（3 = heading1 … 11 = heading9）。 */
const HEADING_LEVELS: Record<number, number> = {
  3: 1,
  4: 2,
  5: 3,
  6: 4,
  7: 5,
  8: 6,
  9: 7,
  10: 8,
  11: 9,
};

/** 代码块语言枚举 → Markdown 语言标识。 */
const CODE_LANGUAGES: Record<number, string> = {
  1: "",
  2: "abap",
  7: "bash",
  8: "csharp",
  9: "cpp",
  10: "c",
  12: "css",
  15: "dart",
  18: "dockerfile",
  22: "go",
  24: "html",
  28: "json",
  29: "java",
  30: "javascript",
  32: "kotlin",
  39: "markdown",
  43: "php",
  44: "perl",
  48: "python",
  51: "ruby",
  52: "rust",
  55: "sql",
  56: "scala",
  59: "shell",
  60: "swift",
  62: "typescript",
  65: "xml",
  66: "yaml",
  68: "diff",
  70: "graphql",
  71: "glsl",
  73: "properties",
};

interface RenderContext {
  byId: Map<string, DocxBlock>;
  imageUrl: (token: string) => string | undefined;
}

export interface RenderDocxOptions {
  /** 图片 token → 站点内可访问地址；返回 undefined 时跳过该图片。 */
  imageUrl?: (token: string) => string | undefined;
}

function headingBlock(block: DocxBlock, type: number): DocxBlockText | undefined {
  switch (type) {
    case 3:
      return block.heading1;
    case 4:
      return block.heading2;
    case 5:
      return block.heading3;
    case 6:
      return block.heading4;
    case 7:
      return block.heading5;
    case 8:
      return block.heading6;
    case 9:
      return block.heading7;
    case 10:
      return block.heading8;
    case 11:
      return block.heading9;
    default:
      return undefined;
  }
}

/** 渲染行内文本元素，应用粗体 / 斜体 / 删除线 / 行内代码 / 链接。 */
function renderElements(elements: DocxTextElement[] | undefined): string {
  if (!elements?.length) return "";
  let output = "";

  for (const element of elements) {
    if (element.text_run) {
      const content = element.text_run.content ?? "";
      if (!content) continue;
      const style = element.text_run.text_element_style ?? {};
      let text = content;

      if (style.inline_code) {
        text = "`" + text.replace(/`/g, "\\`") + "`";
      } else {
        if (style.bold) text = `**${text}**`;
        if (style.italic) text = `*${text}*`;
        if (style.strikethrough) text = `~~${text}~~`;
      }
      if (style.link?.url) text = `[${text}](${style.link.url})`;
      output += text;
      continue;
    }

    if (element.mention_doc) {
      const title = element.mention_doc.title ?? "文档";
      output += element.mention_doc.url
        ? `[${title}](${element.mention_doc.url})`
        : title;
      continue;
    }

    if (element.mention_user) {
      output += element.mention_user.name ?? "@用户";
      continue;
    }

    if (element.equation) {
      output += `$${element.equation.content ?? ""}$`;
    }
  }

  return output;
}

/** 只取纯文本，用于代码块等不接受 Markdown 记号的场景。 */
function renderRawElements(elements: DocxTextElement[] | undefined): string {
  if (!elements?.length) return "";
  let output = "";
  for (const element of elements) {
    if (element.text_run) output += element.text_run.content ?? "";
    else if (element.equation) output += element.equation.content ?? "";
  }
  return output;
}

function indentOf(depth: number): string {
  return "  ".repeat(depth);
}

function prefixQuote(text: string): string {
  if (!text.trim()) return "";
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function renderChildren(block: DocxBlock, depth: number, ctx: RenderContext): string {
  const parts: string[] = [];
  let previousWasList = false;
  let orderedCounter = 0;

  for (const childId of block.children ?? []) {
    const child = ctx.byId.get(childId);
    if (!child) continue;

    const isList = child.block_type === 12 || child.block_type === 13;
    if (child.block_type === 13) orderedCounter += 1;
    else orderedCounter = 0;

    const rendered = renderBlock(
      child,
      depth,
      ctx,
      child.block_type === 13 ? orderedCounter : undefined
    );
    if (!rendered) {
      previousWasList = false;
      continue;
    }

    if (parts.length > 0) parts.push(previousWasList && isList ? "\n" : "\n\n");
    parts.push(rendered);
    previousWasList = isList;
  }

  return parts.join("");
}

function appendChildren(line: string, block: DocxBlock, depth: number, ctx: RenderContext): string {
  const children = renderChildren(block, depth + 1, ctx);
  return children ? `${line}\n${children}` : line;
}

function renderImage(block: DocxBlock, ctx: RenderContext): string {
  const token = block.image?.token;
  if (!token) return "";
  const url = ctx.imageUrl(token);
  return url ? `![图片](${url})` : "";
}

function renderCode(block: DocxBlock): string {
  const language = CODE_LANGUAGES[block.code?.style?.language ?? 0] ?? "";
  const content = renderRawElements(block.code?.elements).replace(/\n+$/, "");
  return ["```" + language, content, "```"].join("\n");
}

function renderTable(block: DocxBlock, ctx: RenderContext): string {
  const cells = block.table?.cells ?? [];
  const property = block.table?.property ?? {};
  const columns =
    property.column_size ??
    (property.row_size && property.row_size > 0
      ? Math.ceil(cells.length / property.row_size)
      : 1);
  const rows =
    property.row_size ??
    (columns > 0 ? Math.ceil(cells.length / columns) : 0);

  if (cells.length === 0 || columns <= 0 || rows <= 0) return "";

  const lines: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    const renderedCells: string[] = [];
    for (let column = 0; column < columns; column += 1) {
      const cellId = cells[row * columns + column];
      const cell = cellId ? ctx.byId.get(cellId) : undefined;
      const text = cell ? renderChildren(cell, 0, ctx) : "";
      const inline = text
        .replace(/\n+/g, "<br>")
        .replace(/\|/g, "\\|")
        .trim();
      renderedCells.push(inline || " ");
    }

    lines.push(`| ${renderedCells.join(" | ")} |`);
    if (row === 0) {
      lines.push(`| ${renderedCells.map(() => "---").join(" | ")} |`);
    }
  }

  return lines.join("\n");
}

function renderBlock(
  block: DocxBlock,
  depth: number,
  ctx: RenderContext,
  ordinal?: number
): string {
  const type = block.block_type ?? 0;
  const indent = indentOf(depth);
  const headingLevel = HEADING_LEVELS[type];

  if (headingLevel) {
    const text = renderElements(headingBlock(block, type)?.elements);
    return text ? `${indent}${"#".repeat(Math.min(headingLevel, 6))} ${text}` : "";
  }

  switch (type) {
    case 1: // page
      return renderChildren(block, depth, ctx);

    case 2: {
      const text = renderElements(block.text?.elements);
      return text ? `${indent}${text}` : "";
    }

    case 12: {
      const text = renderElements(block.bullet?.elements);
      return appendChildren(`${indent}- ${text}`, block, depth, ctx);
    }

    case 13: {
      const text = renderElements(block.ordered?.elements);
      return appendChildren(`${indent}${ordinal ?? 1}. ${text}`, block, depth, ctx);
    }

    case 14:
      return renderCode(block);

    case 15:
      return prefixQuote(renderElements(block.quote?.elements));

    case 17: {
      const done = block.todo?.style?.done === true;
      const text = renderElements(block.todo?.elements);
      return appendChildren(`${indent}- [${done ? "x" : " "}] ${text}`, block, depth, ctx);
    }

    case 22:
      return `${indent}---`;

    case 23: {
      const name = block.file?.name ?? "附件";
      return `${indent}附件：${name}`;
    }

    case 27:
      return renderImage(block, ctx);

    case 31:
      return renderTable(block, ctx);

    case 19: // callout（高亮块）
    case 34: // quote_container
      return prefixQuote(renderChildren(block, depth, ctx));

    case 24: // grid
    case 25: // grid_column
    case 32: // table_cell
      return renderChildren(block, depth, ctx);

    default: {
      if ((block.children?.length ?? 0) > 0) return renderChildren(block, depth, ctx);
      return "";
    }
  }
}

/** 将一篇文档的全部块转换为 Markdown 正文。 */
export function renderDocxMarkdown(
  blocks: DocxBlock[],
  options: RenderDocxOptions = {}
): string {
  const byId = new Map<string, DocxBlock>();
  for (const block of blocks) {
    if (block.block_id) byId.set(block.block_id, block);
  }

  const root =
    blocks.find((block) => block.block_type === 1) ??
    blocks.find((block) => (block.children?.length ?? 0) > 0);

  const ctx: RenderContext = {
    byId,
    imageUrl: options.imageUrl ?? (() => undefined),
  };

  const markdown = root ? renderChildren(root, 0, ctx) : "";

  return markdown
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
