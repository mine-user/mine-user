import { formatDate, makeExcerpt, readingMinutes, toISO } from "../format";
import type { Post, PostDetail, PostSummary } from "../types";

/** 将服务端文章实体转换为可 JSON 序列化的列表载荷。 */
export function toPostSummary(post: Post): PostSummary {
  return {
    slug: post.slug,
    title: post.title,
    date: toISO(post.date),
    dateLabel: formatDate(post.date),
    excerpt: post.description ?? makeExcerpt(post.content),
    ...(post.description ? { description: post.description } : {}),
    ...(post.image ? { image: post.image } : {}),
    tags: post.tags,
    ...(post.category ? { category: post.category } : {}),
    ...(post.videoEmbed ? { videoEmbed: post.videoEmbed } : {}),
  };
}

/** 将服务端文章实体转换为文章详情载荷。 */
export function toPostDetail(post: Post): PostDetail {
  return {
    ...toPostSummary(post),
    content: post.content,
    readingMinutes: readingMinutes(post.content),
  };
}
