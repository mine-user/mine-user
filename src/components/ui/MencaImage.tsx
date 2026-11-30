import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";

type MencaImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "onLoad" | "loading"> & {
  eager?: boolean;
};

/**
 * 原生图片懒加载 + 异步解码 + 加载淡入。
 * 首屏关键图可通过 eager 提升请求优先级，其余图片交给浏览器延迟加载。
 */
export function MencaImage({ eager = false, className = "", ...props }: MencaImageProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // 缓存命中时不会再触发 load；损坏图片不应被标记为已加载。
    const image = ref.current;
    if (image?.complete && image.naturalWidth > 0) setLoaded(true);
  }, []);

  return (
    <img
      {...props}
      ref={ref}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={eager ? "high" : "auto"}
      className={`lazy${loaded ? " loaded" : ""}${className ? ` ${className}` : ""}`}
      onLoad={() => setLoaded(true)}
    />
  );
}
