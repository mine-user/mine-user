# GitHub Pages 部署指南

本项目**唯一的部署目标**是 GitHub Pages：Next.js 无条件静态导出
（`output: 'export'`，见 `next.config.ts`），不存在 Vercel/DCDN 等其他平台
的部署配置。动态路由（支付、留言、音乐代理 API）已从源码移除。

## 工作流

| Workflow | 触发 | 职责 |
| --- | --- | --- |
| `main.yml`（Deploy Next.js to GitHub Pages） | push 到 `main` / 手动 | bun 安装依赖 → `bun run build`（静态导出）→ SW 副本放站点根 → `actions/deploy-pages` 发布 |
| `music-snapshot.yml`（Music vkey snapshot） | 每 6 小时 cron / 手动 | 用 `QQ_MUSIC_COOKIE` Secret 拉取歌单与全量播放直链，写入 `public/music-data/*.json` 并自动提交（有变化才提交），推送触发 Pages 重建 |

前置配置（一次性）：仓库 **Settings → Pages → Source 选「GitHub Actions」**。

站点地址：`https://<owner>.github.io/<repo>/`

## basePath

Pages 项目站点托管在 `/<repo>/` 子路径下。`next.config.ts` 由
`GITHUB_REPOSITORY`（`owner/repo` → `/repo`）推导，CI 同时注入
`NEXT_PUBLIC_BASE_PATH`（客户端 bundle 内联，SW 注册/manifest/CSP/favicon
等运行时路径依赖它），可用其显式覆盖。

## Secrets（Environment secrets）

| Secret | Environment | 用途 |
| --- | --- | --- |
| `QQ_MUSIC_COOKIE` | `music-snapshot` | 快照 workflow 解析歌单/播放直链（VIP 音源必需）；配置方式见 `music-snapshot.yml` 头部注释 |

原捐赠渠道密钥（`WECHAT_*` / `ALIPAY_*`）已随动态路由移除而不再使用。

## 音乐播放架构

- **歌单 + 播放直链**：Actions 定时快照（`public/music-data/playlist.json`、
  `play-urls.json`），前端同源 fetch。QQ 的歌单/播放接口对游客浏览器 JSONP
  关闭（实测 `invalid referer` / `104009` / `1000`），必须经服务端（Actions
  构建期）拉取；直链 vkey 有时效，快照过期窗口内对应曲目自动跳过。
- **歌词**：前端 JSONP 直连 `u.y.qq.com` 的 `musicu.fcg PlayLyricInfo`
  （实测对 `github.io` Referer 宽松），运行时实时获取（`client-qq-music.ts`）。
  注意 JSONP 回调名不要以下划线开头 —— 部分接口会剥掉下划线导致
  `ReferenceError`。

## SW 更新

Serwist 配置为 `skipWaiting: true` + `clientsClaim: true` +
`updateViaCache: 'none'`（`src/config/site/pwa.ts`）：新 SW 发布后立即激活，
无需等待旧标签页关闭。DevTools Application 面板的
`Update on reload` 是**调试开关**：勾选后每次刷新都会强制更新 SW 并显示
`Service Worker was updated...` 提示 —— 属正常调试行为，取消勾选即消失。

## 功能边界（静态托管固有限制）

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 捐赠（收款码） | ✅ 可用 | 弹窗内 qrcode 本地渲染 |
| 音乐（歌单/播放/歌词） | ✅ 可用 | 快照 + JSONP，VIP 音源依赖 `QQ_MUSIC_COOKIE` 快照新鲜度 |
| 在线支付下单 / 订单状态 | ❌ | 需要商户密钥与网关回调，静态托管无法安全提供；`client.ts` 调用时抛出明确错误 |
| 留言表单 | ❌ | 需要 SMTP/Webhook 服务端；调用时抛出明确错误 |
| PWA 离线 | ✅ | manifest/SW/precache 全部 basePath 适配，SW 副本置于站点根 |
| CSP | ✅ meta 版 | `frame-ancestors`、HSTS、X-Frame-Options 等响应头类指令无法实现 |
| SEO canonical / sitemap | 指向主域名 | 刻意保留，避免镜像与源站重复收录 |

## 本地验证

```bash
bun install --frozen-lockfile
NEXT_PUBLIC_BASE_PATH=/mine-user GITHUB_REPOSITORY=owner/repo BUILD_ID=verify \
  bun run build
cp out/service-worker/sw.js out/sw.js   # 与 CI 一致
```

本地 dev（`bun run dev`）不设 basePath 时与线上路径有差异，联调音乐等
依赖 basePath 的功能请用上面的构建产物（或 dev 时同样注入
`NEXT_PUBLIC_BASE_PATH`）。
