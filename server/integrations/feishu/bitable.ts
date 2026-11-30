import type { FeishuClient } from "./client";

export interface BitableRecord {
  record_id: string;
  fields: Record<string, unknown>;
  created_by?: { id?: string };
  created_time?: number;
  last_modified_by?: { id?: string };
  last_modified_time?: number;
}

interface RecordPage {
  items?: BitableRecord[];
  has_more?: boolean;
  page_token?: string;
  total?: number;
}

/** Read all records with cursor pagination; no assumptions about the user's field names. */
export async function listBitableRecords(
  client: FeishuClient,
  appToken: string,
  tableId: string,
  pageSize = 500
): Promise<BitableRecord[]> {
  const records: BitableRecord[] = [];
  let pageToken: string | undefined;

  do {
    const query = new URLSearchParams({ page_size: String(Math.min(Math.max(pageSize, 1), 500)) });
    if (pageToken) query.set("page_token", pageToken);
    const page = await client.request<RecordPage>(
      `/bitable/v1/apps/${encodeURIComponent(appToken)}/tables/${encodeURIComponent(tableId)}/records?${query}`
    );
    records.push(...(page.items ?? []));
    pageToken = page.has_more ? page.page_token : undefined;
    if (page.has_more && !pageToken) {
      throw new Error("Feishu Bitable indicated more records but returned no page_token.");
    }
  } while (pageToken);

  return records;
}
