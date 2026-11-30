import type { FeishuClient } from "./client";

export interface FeishuDocumentBlock {
  block_id: string;
  parent_id?: string;
  children?: string[];
  [blockType: string]: unknown;
}

interface BlockPage {
  items?: FeishuDocumentBlock[];
  has_more?: boolean;
  page_token?: string;
}

/** Fetch the full Docx block tree in API order, following every page cursor. */
export async function listDocumentBlocks(
  client: FeishuClient,
  documentId: string,
  pageSize = 500
): Promise<FeishuDocumentBlock[]> {
  const blocks: FeishuDocumentBlock[] = [];
  let pageToken: string | undefined;

  do {
    const query = new URLSearchParams({ page_size: String(Math.min(Math.max(pageSize, 1), 500)) });
    if (pageToken) query.set("page_token", pageToken);
    const page = await client.request<BlockPage>(
      `/docx/v1/documents/${encodeURIComponent(documentId)}/blocks?${query}`
    );
    blocks.push(...(page.items ?? []));
    pageToken = page.has_more ? page.page_token : undefined;
    if (page.has_more && !pageToken) {
      throw new Error("Feishu Docx API indicated more blocks but returned no page_token.");
    }
  } while (pageToken);

  return blocks;
}


export interface FeishuDocumentInfo {
  document_id: string;
  revision_id: number;
  title?: string;
}

/** Read the current document revision so unchanged documents can skip block downloads. */
export async function getDocumentInfo(client: FeishuClient, documentId: string): Promise<FeishuDocumentInfo> {
  const response = await client.request<{ document?: FeishuDocumentInfo }>(
    `/docx/v1/documents/${encodeURIComponent(documentId)}`
  );
  if (!response.document || typeof response.document.revision_id !== "number") {
    throw new Error("Feishu Docx metadata response did not contain document.revision_id.");
  }
  return response.document;
}
