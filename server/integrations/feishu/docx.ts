/**
 * 飞书文档（Docx）块结构。
 *
 * `GET /open-apis/docx/v1/documents/:document_id/blocks` 返回的是扁平数组，
 * 每块通过 children（block_id 列表）描述层级；这里保留原始结构，
 * 由 markdown.ts 负责还原顺序并转换为 Markdown。
 */

import type { FeishuClient } from "./client";

export interface TextElementStyle {
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  inline_code?: boolean;
  underline?: boolean;
  link?: { url?: string };
}

export interface DocxTextElement {
  text_run?: {
    content?: string;
    text_element_style?: TextElementStyle;
  };
  mention_doc?: {
    token?: string;
    obj_type?: string;
    url?: string;
    title?: string;
  };
  mention_user?: {
    user_id?: string;
    name?: string;
  };
  equation?: {
    content?: string;
  };
}

export interface DocxBlockText {
  elements?: DocxTextElement[];
  style?: Record<string, unknown>;
}

export interface DocxBlock {
  block_id?: string;
  block_type?: number;
  parent_id?: string;
  children?: string[];
  text?: DocxBlockText;
  heading1?: DocxBlockText;
  heading2?: DocxBlockText;
  heading3?: DocxBlockText;
  heading4?: DocxBlockText;
  heading5?: DocxBlockText;
  heading6?: DocxBlockText;
  heading7?: DocxBlockText;
  heading8?: DocxBlockText;
  heading9?: DocxBlockText;
  bullet?: DocxBlockText;
  ordered?: DocxBlockText;
  code?: DocxBlockText & { style?: { language?: number } };
  quote?: DocxBlockText;
  todo?: DocxBlockText & { style?: { done?: boolean } };
  image?: { token?: string; width?: number; height?: number };
  file?: { token?: string; name?: string };
  table?: {
    cells?: string[];
    property?: { row_size?: number; column_size?: number; header_row?: boolean };
  };
  table_cell?: Record<string, unknown>;
  callout?: Record<string, unknown>;
  quote_container?: Record<string, unknown>;
  grid?: Record<string, unknown>;
  grid_column?: Record<string, unknown>;
}

interface DocxBlockListData {
  items?: DocxBlock[];
  has_more?: boolean;
  page_token?: string;
}

/** 分页读取一篇文档的全部块。 */
export async function listDocumentBlocks(
  client: FeishuClient,
  documentId: string
): Promise<DocxBlock[]> {
  const blocks: DocxBlock[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  do {
    const data = await client.request<DocxBlockListData>(
      `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}/blocks`,
      {
        page_size: 500,
        document_revision_id: -1,
        page_token: pageToken,
      }
    );

    blocks.push(...(data.items ?? []));

    pageCount += 1;
    const nextToken = data.has_more ? data.page_token : undefined;
    if (!nextToken || nextToken === pageToken || pageCount >= 1000) break;
    pageToken = nextToken;
  } while (pageToken);

  return blocks;
}

/** 按文档中的视觉顺序收集图片 token（用于封面与下载去重）。 */
export function collectImageTokens(blocks: DocxBlock[]): string[] {
  const byId = new Map<string, DocxBlock>();
  for (const block of blocks) {
    if (block.block_id) byId.set(block.block_id, block);
  }

  const tokens: string[] = [];
  const seen = new Set<string>();

  const visit = (block: DocxBlock): void => {
    for (const childId of block.children ?? []) {
      const child = byId.get(childId);
      if (!child) continue;
      const token = child.block_type === 27 ? child.image?.token : undefined;
      if (token && !seen.has(token)) {
        seen.add(token);
        tokens.push(token);
      }
      visit(child);
    }
  };

  const root = blocks.find((block) => block.block_type === 1);
  if (root) {
    visit(root);
    return tokens;
  }

  // 极端情况下没有 page 根块时，退回扁平顺序。
  for (const block of blocks) {
    const token = block.block_type === 27 ? block.image?.token : undefined;
    if (token && !seen.has(token)) {
      seen.add(token);
      tokens.push(token);
    }
  }
  return tokens;
}
