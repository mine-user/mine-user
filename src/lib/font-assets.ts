/**
 * 字体资源清单。
 *
 * 全站只维护一个字体文件：public/fonts/DouyinSansBold.otf，
 * 网页 @font-face 与构建期 OG 渲染都读取它，不再有 woff2 子集或 assets 副本。
 */

export const FONT_FAMILY = "Douyin Sans";

/** 字体文件的站点绝对路径（由 public/ 原样复制到 dist/client） */
export const FONT_URL = "/fonts/DouyinSansBold.otf";
