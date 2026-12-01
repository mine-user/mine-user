/**
 * 知识空间（Wiki）节点。
 *
 * 只读取指定父节点下的直接子节点；下一篇文档由 obj_type === "docx" 判定。
 */

import type { FeishuClient } from "./client";

export interface WikiNode {
  nodeToken: string;
  /** 节点指向的文档 Token，docx 时即 document_id */
  objToken: string;
  objType: string;
  title: string;
  /** 秒级时间戳字符串 */
  objCreateTime?: string;
  nodeCreateTime?: string;
  hasChild?: boolean;
}

interface WikiNodeItem {
  space_id?: string;
  node_token?: string;
  obj_token?: string;
  obj_type?: string;
  parent_node_token?: string;
  title?: string;
  obj_create_time?: string;
  node_create_time?: string;
  has_child?: boolean;
}

interface WikiNodeListData {
  items?: WikiNodeItem[];
  has_more?: boolean;
  page_token?: string;
}

export interface WikiChildNodesParams {
  spaceId: string;
  parentNodeToken: string;
}

/** 分页拉取父节点下的全部直接子节点。 */
export async function listWikiChildNodes(
  client: FeishuClient,
  params: WikiChildNodesParams
): Promise<WikiNode[]> {
  const nodes: WikiNode[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  do {
    const data = await client.request<WikiNodeListData>(
      `/open-apis/wiki/v2/spaces/${encodeURIComponent(params.spaceId)}/nodes`,
      {
        parent_node_token: params.parentNodeToken,
        page_size: 50,
        page_token: pageToken,
      }
    );

    for (const item of data.items ?? []) {
      if (!item.node_token || !item.obj_token) continue;
      nodes.push({
        nodeToken: item.node_token,
        objToken: item.obj_token,
        objType: item.obj_type ?? "",
        title: item.title ?? "",
        objCreateTime: item.obj_create_time,
        nodeCreateTime: item.node_create_time,
        hasChild: item.has_child,
      });
    }

    pageCount += 1;
    const nextToken = data.has_more ? data.page_token : undefined;
    // 飞书在权限过滤时可能返回空列表但 has_more=true，这里靠 page_token 继续翻页；
    // 若 page_token 不再变化或页数异常，立即停止，避免死循环。
    if (!nextToken || nextToken === pageToken || pageCount >= 1000) break;
    pageToken = nextToken;
  } while (pageToken);

  return nodes;
}
