import { MencaImage } from "@/components/ui/MencaImage";
import type { PostDetail } from "@/lib/types";

/** 文章封面与视频展示：只负责封面图片或视频，不处理标题与正文。 */
export function PostHero({ post }: { post: Pick<PostDetail, "title" | "image" | "videoEmbed"> }) {
  if (!post.videoEmbed && !post.image) return null;

  return (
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
  );
}
