import { Clock, Image as ImageIcon, Play } from "lucide-react";
import type { PostDetail } from "@/lib/types";
import { Link } from "@/components/ui/Link";
import { Markdown } from "@/components/ui/Markdown";
import { MencaImage } from "@/components/ui/MencaImage";

/**
 * 文章页。
 *
 * 修复记录：
 * - 旧实现用 `next/link` 的客户端导航，在多页静态站点里会走 SPA 路由；
 *   现在统一用普通 <a>，每个 URL 都是一份独立 HTML，行为与 Next 静态导出一致，
 *   但少了一层路由与预取逻辑，也避免了 hydration 后路由状态与 HTML 不一致的问题。
 * - 日期与阅读时长都在构建期算好（dateLabel / readingMinutes），组件里不再做本地化格式化。
 */
export function PostPage({ post }: { post: PostDetail }) {
  return (
    <>
      <div className="post-hero animate">
        <div className="post-hero__inner">
          {post.videoEmbed ? (
            <div className="post-video">
              <div className="post-video__wrap">
                <iframe
                  src={post.videoEmbed}
                  loading="lazy"
                  width="640"
                  height="360"
                  title={post.title}
                  allowFullScreen
                />
              </div>
            </div>
          ) : post.image ? (
            <div className="post-image">
              <MencaImage src={post.image} alt={post.title} eager />
            </div>
          ) : null}
        </div>
      </div>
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
      <div className="container animate">
        <article className="post">
          <Markdown>{post.content}</Markdown>
        </article>
      </div>
    </>
  );
}
