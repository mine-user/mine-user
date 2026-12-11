# GitHub Pages 部署指南

本文档说明如何使用 GitHub Actions 将本项目构建为静态站点并托管到 GitHub Pages。
主站（Vercel + DCDN）部署方式完全不受影响，两条链路相互独立。

## 工作流概述

`.github/workflows/main.yml` 在推送到 `main`（或手动触发 `workflow_dispatch`）时执行：

1. **安装 Bun**（`oven-sh/setup-bun@v2`，版本 1.4.5，与本地验证及 `vercel.json` 的 `bunVersion` 对齐）
2. **安装依赖**：`bun install --frozen-lockfile`（与 `vercel.json` 的 `installCommand` 一致）
3. **构建期适配**（只发生在 CI 工作副本中，不改仓库源码）：
   - 移除 `src/app/api/` —— 该目录全部为 `force-dynamic` 路由，与 `output: 'export'` 不兼容，且 Pages 无法运行服务端逻辑；
   - 用 `tooling/pages-export/pay.page.tsx` 替换 `src/app/pay/page.tsx` —— 静态导出要求路由配置为静态字符串，且构建期没有请求上下文（不能调用 `headers()`），因此收银台页面在 Pages 版本中导出为静态壳。
4. **构建**：`bun run build`（即 `bun run --bun next build`），由环境变量 `NEXT_STATIC_EXPORT=1` 触发 `next.config.ts` 的静态导出开关（`output: 'export'` + `trailingSlash` + `basePath`）；`BUILD_ID` 使用提交号，便于把线上版本与提交对应
5. **部署**：`touch out/.nojekyll` 后经官方 `actions/upload-pages-artifact` + `actions/deploy-pages` 发布

## 一次性配置

仓库 **Settings → Pages → Build and deployment → Source** 必须选择 **「GitHub Actions」**，
否则 deploy 阶段会报错（该设置不会自动生效）。

部署成功后站点地址为：

```
https://<owner>.github.io/<repo>/
```

## basePath 的推导

GitHub Pages 项目站点托管在 `/<repo>/` 子路径下。`next.config.ts` 会自动推导：

- CI 中由 `GITHUB_REPOSITORY`（`owner/repo`）推导出 `basePath = /repo`；
- 需要覆盖时设置 `NEXT_PUBLIC_BASE_PATH`（例如自定义域名部署到根路径时留空即可）。

普通本地 / Vercel 构建不设置 `NEXT_STATIC_EXPORT`，此开关不生效。

## 本地验证（模拟 CI 构建）

```bash
bun install --frozen-lockfile
rm -rf src/app/api
cp tooling/pages-export/pay.page.tsx src/app/pay/page.tsx
NEXT_STATIC_EXPORT=1 GITHUB_REPOSITORY=owner/repo BUILD_ID=verify bun run build
# 产物在 out/，验证完成后：git checkout -- src/app/api src/app/pay/page.tsx
```

## Pages 版本的已知限制

GitHub Pages 是纯静态托管，以下能力在 Pages 版本中不可用（主站不受影响）：

| 能力 | 原因 | 表现 |
| --- | --- | --- |
| 支付 / 留言 / 音乐 API | 无服务端运行时，`/api/*` 已移除 | 相关请求 404，收银台停留在占位状态 |
| `src/proxy.ts`（UA 拦截、裸域跳转） | proxy 与 `output: 'export'` 不兼容 | 不生效，直接渲染页面 |
| PWA 离线 | SW 的 precache 清单与注册路径未适配 `/repo/` 前缀；manifest 的 `scope/start_url` 仍为 `/` | SW 注册 / 预缓存失败，网页浏览不受影响 |
| `next.config.ts` 的 `headers()`（CSP、HSTS 等） | 静态托管无法自定义响应头 | 安全头与缓存策略不生效 |
| `preconnect` 等指向 `/` 的链接 | basePath 前缀仅由 Next 应用于资源与路由 | 预连接目标偏离子路径 |

若后续需要把 Pages 版本从「镜像备份」升级为「完整体验」，需要为上述项做
basePath 感知改造（manifest 字段、Serwist precache 前缀、客户端 UA 检测兜底等）。
