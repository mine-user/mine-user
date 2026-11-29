import { Tags as TagsIcon } from "lucide-react";
import type { PostSummary, TagInfo } from "@/lib/types";
import { ArticleCard } from "@/components/post/ArticleCard";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * 标签页：标签索引 + 每个标签下的文章列表。
 *
 * 修复记录：
 * 旧实现用 `<a href="#标签">` 做锚点跳转，标签 id 是中文原文，
 * 而浏览器会把 href 里的中文做百分号编码，导致 HashScrollFix 之前常常滚不到位。
 * 现在锚点用 `<a href="#...">` 保留原文（不再编码），由 HashScrollFix 统一解码匹配。
 */
export function TagsPage({
  tags,
  postsByTag,
}: {
  tags: TagInfo[];
  postsByTag: Record<string, PostSummary[]>;
}) {
  if (tags.length === 0) {
    return (
      <div className="container">
        <EmptyState
          title="暂无标签"
          subtitle="还没有标签，文章发布后会自动归类到这里。"
          icon={<TagsIcon className="h-12 w-12" strokeWidth={1.75} aria-hidden="true" />}
        />
      </div>
    );
  }

  return (
    <section className="tags">
      <div className="tag__head animate">
        <div className="container">
          <div className="row">
            <div className="col col-12">
              <h1 className="tag__title">标签</h1>
              <ul className="tag__list list-reset">
                {tags.map(({ tag }) => (
                  <li className="tag__item" key={tag}>
                    <a href={`#${tag}`} className="tag__link">
                      {tag}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
      {tags.map(({ tag, count }) => {
        const posts = postsByTag[tag] ?? [];
        return (
          <div className="tags__inner animate" key={tag}>
            <div className="container">
              <div className="row">
                <div className="col col-12">
                  <div className="tag__info">
                    <div className="tag__info-box">
                      <div className="tag__counter">
                        <span>{count}</span>
                        <small>篇文章</small>
                      </div>
                      <h2 className="tag__name" id={tag}>
                        {tag}
                      </h2>
                    </div>
                    <a className="top__link" href="#top">
                      回到顶部
                    </a>
                  </div>
                </div>
              </div>
            </div>
            <div className="container">
              <div className="row">
                <div className="col col-12">
                  <div className="row">
                    {posts.map((post) => (
                      <ArticleCard key={post.slug} post={post} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
