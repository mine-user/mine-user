/**
 * 文章索引与汇总数据。
 *
 * 这里仅处理已读取的文章数据，不访问文件系统、不依赖构建脚本，
 * 可供路由生成、标签页与其他构建期数据消费者复用。
 */
import { toSummary } from "./content";
import type { Post, PostSummary, TagInfo } from "./types";

export interface TagPostIndex {
  tags: TagInfo[];
  postsByTag: Record<string, PostSummary[]>;
}

/** 一次遍历文章与标签，生成标签计数和标签文章索引。 */
export function groupPostsByTag(posts: readonly Post[]): TagPostIndex {
  const grouped = new Map<string, Post[]>();

  for (const post of posts) {
    for (const tag of post.tags) {
      const taggedPosts = grouped.get(tag);
      if (taggedPosts) taggedPosts.push(post);
      else grouped.set(tag, [post]);
    }
  }

  const tags = [...grouped.entries()]
    .map(([tag, taggedPosts]) => ({ tag, count: taggedPosts.length }))
    .sort((a, b) => a.tag.localeCompare(b.tag, "zh-Hans-CN"));

  const postsByTag: Record<string, PostSummary[]> = {};
  for (const [tag, taggedPosts] of grouped) {
    postsByTag[tag] = taggedPosts.map(toSummary);
  }

  return { tags, postsByTag };
}
