import { useEffect } from "react";
// @ts-expect-error lightense-images 未提供 TypeScript 类型声明
import Lightense from "lightense-images";

/**
 * 使用 Menca 原版 Lightense：图片平滑缩放、背景模糊、滚动/ESC 关闭。
 *
 * 修复记录：
 * 旧实现按路由变化重复调用 Lightense(...)。lightense 会给每个命中的图片绑定 click 监听，
 * 重复初始化会让同一张图被绑定多次（叠加监听、行为异常），且没有任何销毁接口。
 * 现在只初始化一次，并用 data-lightense 标记已处理过的图片，避免重复绑定。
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
    targets.forEach((image) => {
      image.dataset.lightense = "1";
    });

    Lightense(targets, { padding: 60, offset: 30 });
  }, []);

  return null;
}
