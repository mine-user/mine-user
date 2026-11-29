import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";

type MencaImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "onLoad" | "loading"> & {
  eager?: boolean;
};

/**
 * 保留 Menca 的懒加载淡入效果，同时使用浏览器原生懒加载。
 *
 * 说明：Next.js 的 <Image> 在 images.unoptimized 下等价于原生 <img>，
 * 迁移到 Rspack 后直接使用原生标签，不引入额外的图片处理链路。
 */
export function MencaImage({ eager = false, className = "", ...props }: MencaImageProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // 图片可能已从缓存命中（complete 为 true），此时不会再触发 onLoad
    if (ref.current?.complete) setLoaded(true);
  }, []);

  return (
    <img
      {...props}
      ref={ref}
      loading={eager ? "eager" : "lazy"}
      className={`lazy${loaded ? " loaded" : ""}${className ? ` ${className}` : ""}`}
      onLoad={() => setLoaded(true)}
    />
  );
}
