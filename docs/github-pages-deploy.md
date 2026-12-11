# GitHub Pages 部署指南

本文档说明如何使用 GitHub Actions 将本项目构建为静态站点并托管到 GitHub Pages。
主站（Vercel + DCDN）部署方式完全不受影响，两条链路相互独立。

## 工作流概述

`.github/workflows/main.yml` 在推送到 `main`（或手动触发 `workflow_dispatch`）时执行：

1. **安装 Bun**（`oven-sh/setup-bun@v2`，版本 1.4.5，与本地验证及 `vercel.json` 的 `bunVersion` 对齐）
2. **安装依赖**：`bun install --frozen-lockfile`（与 `vercel.json` 的 `installCommand` 一致）
3. **构建期适配**（只发生在 CI 工作副本中，不改仓库源码）：
   - 移除 `src/app/api/` —— 该目录全部为 `force-dynamic` 路由，与 `output: 'export'` 不兼容；
   - 构建（`NEXT_STATIC_EXPORT=1` 触发静态导出 + `NEXT_PUBLIC_BASE_PATH` 注入站点前缀）；
   - 把 Serwist 产物复制到站点根（`out/sw.js`）—— 静态托管无法下发
     `Service-Worker-Allowed` 头，SW 必须位于作用域根目录才能覆盖整站。
4. **部署**：`touch out/.nojekyll` 后经官方 `actions/upload-pages-artifact` + `actions/deploy-pages` 发布

## 一次性配置

仓库 **Settings → Pages → Build and deployment → Source** 必须选择 **「GitHub Actions」**，
否则 deploy 阶段会报错（该设置不会自动生效）。

部署成功后站点地址为：

```
https://<owner>.github.io/<repo>/
```

## basePath 与部署信号的推导

- `next.config.ts` 的 `basePath`：CI 中由 `GITHUB_REPOSITORY`（`owner/repo` → `/repo`）
  推导，可用 `NEXT_PUBLIC_BASE_PATH` 显式覆盖；
- 客户端 bundle 只内联 `NEXT_PUBLIC_*` 变量（`NEXT_STATIC_EXPORT` 不会内联），
  因此运行时统一以 `SITE_BASE_PATH`（`src/config/site/export.ts`）作为「Pages 部署」信号：
  SW 注册路径、manifest 字段、CSP meta、跨域 API 基址都随它切换。

## Pages 版能力（与主站的差异）

| 能力 | Pages 版实现 |
| --- | --- |
| 音乐（歌单/歌词） | **项目自建**：CI 构建期复用服务端模块，把歌单与歌词预生成为 `out/api/**/*.json`（`tooling/pages-export/generate-static-api.ts`），前端同源 fetch |
| 音乐播放地址 | vkey 有时效无法静态化：前端走浏览器端 JSONP 直连 QQ（`client-qq-vkey.ts`，访客出口 IP，免费曲目可播；VIP 曲目无音源自动跳过） |
| 捐赠渠道开关 | 构建期预生成 `donate/config.json`（CI 无商户密钥，渠道为全关，与静态托管现实一致） |
| 支付下单 / 订单状态 / 留言 | **无法静态自建**（需要商户密钥、支付网关签名与服务端状态，放进 Pages 文件等同密钥公开泄露）：Pages 上这些请求 404，前端呈现错误态，功能请到主站使用 |
| PWA 离线 | 全链路 basePath 适配：manifest 的 `id/scope/start_url` 与图标、SW 注册（`/<repo>/sw.js`）、Serwist 预缓存清单、离线兜底页；静态 JSON 走运行时缓存可离线回读 |
| CSP | 以 `<meta http-equiv="Content-Security-Policy">` 下发（`src/lib/csp.ts` 与主站响应头共用同一拼装逻辑）；API 全部同源，无需放行跨域来源 |
| 收银台 `/pay` | 页面壳静态化（force-static），令牌（`?t=` / `?s=`）由 `useSearchParams` 客户端读取，UA 环境客户端探测 |

若需要在 Pages 版恢复支付/留言：自建独立后端（如自己的服务器）并以
`NEXT_PUBLIC_API_BASE_URL` 指向它即可，前端请求基址已按环境变量抽象。

## 平台硬限制（无法通过代码解决）

| 能力 | 原因 |
| --- | --- |
| 微信 JSAPI / 支付宝收银台完成支付 | 微信/支付宝要求支付域名白名单（备案主体域名），`github.io` 无法加入 |
| HSTS / X-Frame-Options / Referrer-Policy 等响应头 | GitHub Pages 不允许自定义响应头；CSP meta 也不支持 `frame-ancestors` |
| `src/proxy.ts`（UA 拦截、裸域补 www） | proxy 与 `output: 'export'` 不兼容，Pages 上无服务端；旧浏览器跳转由 `browser-check.js` 客户端兜底 |
| SEO canonical / sitemap 指向主站 | 刻意保留：避免 `github.io` 镜像与主站重复收录（SEO 最佳实践） |

## 本地验证（模拟 CI 构建）

```bash
bun install --frozen-lockfile
rm -rf src/app/api
NEXT_STATIC_EXPORT=1 NEXT_PUBLIC_BASE_PATH=/mine-user GITHUB_REPOSITORY=owner/repo BUILD_ID=verify \
  bun run build
bun tooling/pages-export/generate-static-api.ts
cp out/service-worker/sw.js out/sw.js
# 产物在 out/，验证完成后：git checkout -- src/app/api
```

主站 / 本地正常构建（`bun run build`）不设上述变量，路径完全不受影响；
`/pay` 在两种构建下均为静态页（客户端自足），无需区分。
