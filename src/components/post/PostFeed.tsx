import { useEffect, useRef, useState } from "react";
import type { PostSummary } from "@/lib/types";
import { ArticleCard } from "./ArticleCard";

const INITIAL_VISIBLE_COUNT = 9;
const LOAD_MORE_COUNT = 6;

/**
 * 首页文章信息流：首屏展示部分文章，滚动到列表末尾附近时自动追加文章。
 * 不使用分页路由，也不按页拆分卡片。
 */
export function PostFeed({ posts }: { posts: PostSummary[] }) {
  const [visibleCount, setVisibleCount] = useState<number>(
    INITIAL_VISIBLE_COUNT
  );
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const hasMore = visibleCount < posts.length;

  // 提前 400px 触发，避免用户滚动到末尾后等待加载
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setVisibleCount((count) =>
          Math.min(posts.length, count + LOAD_MORE_COUNT)
        );
      },
      { rootMargin: "400px 0px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, posts.length]);

  // 如果追加后哨兵仍在预加载区域内，继续追加，填满可视区域
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;

    if (sentinel.getBoundingClientRect().top <= window.innerHeight + 400) {
      setVisibleCount((count) =>
        Math.min(posts.length, count + LOAD_MORE_COUNT)
      );
    }
  }, [visibleCount, hasMore, posts.length]);

  return (
    <div className="container">
      <div className="row animate">
        {posts.slice(0, visibleCount).map((post) => (
          <ArticleCard key={post.slug} post={post} />
        ))}
      </div>
      {hasMore ? <div ref={sentinelRef} aria-hidden="true" /> : null}
    </div>
  );
}
