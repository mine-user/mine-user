import type { PostDetail } from "@/lib/types";
import { PostContent } from "@/components/post/PostContent";
import { PostHeader } from "@/components/post/PostHeader";
import { PostHero } from "@/components/post/PostHero";

/** 文章页只负责组合媒体、元信息与正文三个独立区域。 */
export function PostPage({ post }: { post: PostDetail }) {
  return (
    <>
      <PostHero post={post} />
      <PostHeader post={post} />
      <PostContent content={post.content} />
    </>
  );
}
