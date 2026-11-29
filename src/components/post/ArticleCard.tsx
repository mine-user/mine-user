import type { PostSummary } from "@/lib/types";
import { Link } from "@/components/ui/Link";
import { MencaImage } from "@/components/ui/MencaImage";

export function ArticleCard({ post }: { post: PostSummary }) {
  return (
    <article className="article col col-4 col-d-6 col-t-6 col-m-12">
      <div className="article__inner">
        <div className="article__head">
          <time className="article__date" dateTime={post.date}>
            {post.dateLabel}
          </time>
          {post.videoEmbed ? (
            <div className="video-icon" aria-hidden="true">
              <div className="circle pulse" />
              <div className="circle">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
                  <polygon points="40,30 65,50 40,70" />
                </svg>
              </div>
            </div>
          ) : null}
          {post.image ? (
            <Link className="article__image" href={`/${post.slug}`}>
              <MencaImage src={post.image} alt={post.title} />
            </Link>
          ) : null}
        </div>
        <div className="article__content">
          <h2 className="article__title">
            <Link href={`/${post.slug}`}>{post.title}</Link>
          </h2>
          <p className="article__excerpt">{post.excerpt}</p>
        </div>
      </div>
    </article>
  );
}
