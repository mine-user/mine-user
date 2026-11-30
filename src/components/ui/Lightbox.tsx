import { useEffect } from "react";

/**
 * 使用 Menca 原版 Lightense：图片平滑缩放、背景模糊、滚动/ESC 关闭。
 *
 * Lightense 只服务正文图片；无正文图片的首页/标签页不应下载它。
 * 通过动态 import 把库推迟到检测到可放大的正文图片之后加载。
 */
export function Lightbox() {
  useEffect(() => {
    const linkedImages = document.querySelectorAll<HTMLImageElement>(
      ".page__content a img, .post__content a img, .gallery__image a img"
    );
    linkedImages.forEach((image) => {
      image.parentElement?.classList.add("image-link");
      image.classList.add("no-lightense");
    });

    const targets = Array.from(
      document.querySelectorAll<HTMLImageElement>(
        ".page__content img:not(.no-lightense), .post__content img:not(.no-lightense), .gallery__image img:not(.no-lightense)"
      )
    ).filter((image) => !image.dataset.lightense);

    if (targets.length === 0) return;

    let cancelled = false;
    const initialize = async () => {
      try {
        // @ts-expect-error lightense-images 未提供 TypeScript 类型声明
        const { default: Lightense } = await import("lightense-images");
        if (cancelled) return;

        targets.forEach((image) => {
          image.dataset.lightense = "1";
        });
        Lightense(targets, { padding: 60, offset: 30 });
      } catch {
        // 灯箱是增强功能；加载失败时保留图片原始链接，不影响正文阅读。
      }
    };

    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
