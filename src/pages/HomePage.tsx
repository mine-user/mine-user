import type { PostSummary } from "@/lib/types";
import { PostFeed } from "@/components/post/PostFeed";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * 首页：文章信息流。
 *
 * 数据来自构建期写入的路由载荷（RoutePayload.posts），
 * 组件本身不访问文件系统，因此可以在浏览器端原样复用。
 */
export function HomePage({ posts }: { posts: PostSummary[] }) {
  if (posts.length === 0) {
    return (
      <div className="container">
        <EmptyState title="暂无文章" subtitle="还没有文章，新内容很快就会到来。" />
      </div>
    );
  }

  return <PostFeed posts={posts} />;
}
