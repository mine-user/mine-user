/**
 * GitHub Pages 部署常量（唯一部署目标）。
 *
 * SITE_BASE_PATH：Pages 项目站点前缀（如 /mine-user），由 CI 注入
 * NEXT_PUBLIC_BASE_PATH（客户端 bundle 内联）或由 GITHUB_REPOSITORY 推导
 * （见 next.config.ts）。主站 / 本地构建为空串（basePath 不设）。
 *
 * 音乐快照（public/music-data/*.json，由 music-snapshot.yml 定时刷新）
 * 是歌单与播放直链的数据源 —— QQ 的歌单/播放接口对游客浏览器 JSONP
 * 关闭（Referer/签名校验），必须经 Actions 构建期服务端拉取；
 * 歌词走 musicu.fcg PlayLyricInfo 的 JSONP 实时获取（见 client-qq-music.ts）。
 */
export const SITE_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
