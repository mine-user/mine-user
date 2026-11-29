import { useEffect, useRef, useState } from "react";
import { site } from "@/lib/site";
import type { PostSummary } from "@/lib/types";
import { ArticleCard } from "./ArticleCard";

/**
 * 首页文章信息流：服务端渲染首批卡片，滚动到底部附近自动加载下一批
 * （无独立分页路由，URL 保持干净）。
 *
 * 修复记录：
 * 旧实现把 visibleCount 放进 IntersectionObserver 的依赖里，每加载一批就重建一次观察器
 * （目的：哨兵仍在视口内时能续载下一批）。重建观察器意味着反复解绑 / 绑定，
 * 且在快速滚动时容易漏掉触发。
 * 现在观察器只创建一次（依赖稳定），另外用一个轻量的「哨兵是否仍在视口内」检查
 * 负责续载，两条路径都不会重复触发同一批。
 */
export function PostFeed({ posts }: { posts: PostSummary[] }) {
  const batch: number = site.feedBatchSize;
  const [visibleCount, setVisibleCount] = useState<number>(batch);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const hasMore = visibleCount < posts.length;

  // 滚动到底部附近时加载下一批（提前 400px 开始加载）
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setVisibleCount((count) => Math.min(posts.length, count + batch));
      },
      { rootMargin: "400px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, posts.length, batch]);

  // 哨兵仍在视口内时（例如首屏就能装下全部内容）继续加载下一批
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;
    const rect = sentinel.getBoundingClientRect();
    if (rect.top <= window.innerHeight + 400) {
      setVisibleCount((count) => Math.min(posts.length, count + batch));
    }
  }, [visibleCount, hasMore, posts.length, batch]);

  const batches = Array.from(
    { length: Math.ceil(visibleCount / batch) },
    (_, index) => posts.slice(index * batch, (index + 1) * batch)
  );

  return (
    <div className="container">
      {batches.map((group, index) => (
        <div className="row animate" key={index}>
          {group.map((post) => (
            <ArticleCard key={post.slug} post={post} />
          ))}
        </div>
      ))}
      {hasMore ? <div ref={sentinelRef} aria-hidden="true" /> : null}
    </div>
  );
}
