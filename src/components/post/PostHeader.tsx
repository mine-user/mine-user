import { Clock, Image as ImageIcon, Play } from "lucide-react";
import type { PostDetail } from "@/lib/types";
import { Link } from "@/components/ui/Link";

/** 文章元信息：标签、标题、日期与预计阅读时间。 */
export function PostHeader({ post }: { post: Pick<PostDetail, "title" | "date" | "dateLabel" | "tags" | "videoEmbed" | "readingMinutes"> }) {
  return (
    <div className="post-head animate">
      <div className="container">
        <div className="post__info">
          <span className="post__badge">
            {post.videoEmbed ? (
              <Play aria-hidden="true" strokeWidth={2} />
            ) : (
              <ImageIcon aria-hidden="true" strokeWidth={1.75} />
            )}
            {post.videoEmbed ? "视频" : "图文"}
          </span>
          {post.tags.length > 0 ? (
            <div className="post__tags">
              {post.tags.map((tag) => (
                <Link href={`/tags#${tag}`} className="post__tag" key={tag}>
                  {tag}
                </Link>
              ))}
            </div>
          ) : null}
          <h1 className="post__title">{post.title}</h1>
          <div className="post__meta">
            <div className="post__meta-bottom">
              <time className="post__date" dateTime={post.date}>
                {post.dateLabel}
              </time>
              <span className="post__reading">
                <Clock aria-hidden="true" strokeWidth={1.75} />
                约 {post.readingMinutes} 分钟读完
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
