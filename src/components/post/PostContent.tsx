import type { PostDetail } from "@/lib/types";
import { Markdown } from "@/components/ui/Markdown";

/** 文章正文：隔离 Markdown 渲染，避免页面编排组件承担内容渲染细节。 */
export function PostContent({ content }: { content: PostDetail["content"] }) {
  return (
    <div className="container animate">
      <article className="post">
        <Markdown>{content}</Markdown>
      </article>
    </div>
  );
}
