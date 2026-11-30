import { useEffect } from "react";

/**
 * Lightense image zoom enhancement.
 * The library is imported only when the current page contains eligible content images.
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
        // @ts-expect-error lightense-images has no TypeScript declarations
        const { default: Lightense } = await import("lightense-images");
        if (cancelled) return;

        targets.forEach((image) => {
          image.dataset.lightense = "1";
        });
        Lightense(targets, { padding: 60, offset: 30 });
      } catch {
        // Keep native image links usable if the optional enhancement fails to load.
      }
    };

    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
