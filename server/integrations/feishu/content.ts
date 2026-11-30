import type { BitableRecord } from "./bitable";
import type { FeishuConfig } from "./config";
import type { Post } from "../../../src/lib/types";

export interface FeishuFieldMap {
  title: string; slug: string; status: string; document: string; date: string;
  description: string; category: string; tags: string; cover: string; videoEmbed: string;
}
function field(name: string, fallback: string): string { return process.env[name]?.trim() || fallback; }
export function getFeishuFieldMap(config: FeishuConfig): FeishuFieldMap {
  return {
    title: field("FEISHU_FIELD_TITLE", "标题"), slug: field("FEISHU_FIELD_SLUG", "Slug"),
    status: field("FEISHU_STATUS_FIELD", "状态"), document: config.documentField ?? "doc_token",
    date: field("FEISHU_FIELD_DATE", "发布时间"), description: field("FEISHU_FIELD_DESCRIPTION", "摘要"),
    category: field("FEISHU_FIELD_CATEGORY", "分类"), tags: field("FEISHU_FIELD_TAGS", "标签"),
    cover: field("FEISHU_FIELD_COVER", "封面"), videoEmbed: field("FEISHU_FIELD_VIDEO", "video_embed"),
  };
}
function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(", ");
  if (value && typeof value === "object") {
    const item = value as Record<string, unknown>;
    for (const key of ["text", "name", "value", "label", "option_name", "display_name", "url"]) {
      const nested = text(item[key]);
      if (nested) return nested;
    }
  }
  return "";
}
function token(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) { for (const item of value) { const found = token(item); if (found) return found; } }
  if (value && typeof value === "object") {
    const item = value as Record<string, unknown>;
    for (const key of ["file_token", "token", "url", "text"]) { const found = token(item[key]); if (found) return found; }
  }
  return "";
}
function parseDate(value: unknown, record: BitableRecord): Date {
  const raw = value && typeof value === "object" && "timestamp" in value ? (value as {timestamp: unknown}).timestamp : value;
  if (typeof raw === "number" || (typeof raw === "string" && /^\d{10,13}$/.test(raw))) {
    const n = Number(raw); const d = new Date(n < 10_000_000_000 ? n * 1000 : n); if (!Number.isNaN(d.getTime())) return d;
  }
  if (raw) { const d = new Date(String(raw)); if (!Number.isNaN(d.getTime())) return d; }
  if (record.last_modified_time) return new Date(record.last_modified_time);
  throw new Error(`Bitable record ${record.record_id} has no valid publish date; configure FEISHU_FIELD_DATE.`);
}
function slugify(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
}
function tags(value: unknown): string[] {
  return (Array.isArray(value) ? value.map(text).join(",") : text(value)).split(/[,，;；]/).map(x => x.trim()).filter(Boolean);
}
export interface MappedFeishuPost extends Post { sourceRecordId: string; documentToken: string; sourceModifiedTime?: number; coverToken?: string; }
export function mapPublishedRecords(records: BitableRecord[], config: FeishuConfig, map = getFeishuFieldMap(config)): MappedFeishuPost[] {
  const posts: MappedFeishuPost[] = [];
  for (const record of records) {
    const values = record.fields ?? {};
    if (text(values[map.status]) !== config.publishedStatus) continue;
    const title = text(values[map.title]); const documentToken = token(values[map.document]);
    if (!title || !documentToken) throw new Error(`Published record ${record.record_id} is missing title or document token (fields: ${map.title}, ${map.document}).`);
    const slug = text(values[map.slug]) || slugify(title);
    if (!slug) throw new Error(`Published record ${record.record_id} has an empty slug.`);
    const category = text(values[map.category]) || undefined;
    const coverToken = token(values[map.cover]) || undefined;
    posts.push({
      slug, title, date: parseDate(values[map.date], record),
      description: text(values[map.description]) || undefined,
      image: coverToken ? `feishu-media:${coverToken}` : undefined,
      tags: tags(values[map.tags] ?? category), category,
      videoEmbed: text(values[map.videoEmbed]) || undefined, content: "",
      sourceRecordId: record.record_id, documentToken, sourceModifiedTime: record.last_modified_time, coverToken,
    });
  }
  const seen = new Set<string>();
  for (const post of posts) { if (seen.has(post.slug)) throw new Error(`Duplicate published article slug: ${post.slug}`); seen.add(post.slug); }
  return posts.sort((a,b) => b.date.getTime()-a.date.getTime());
}
