# 张文涛 · 个人博客

基于 **Rspack（Rsbuild）** + React 19 的个人博客，内容为随笔、生活与影像。全站统一使用抖音美好体（本地化分片加载），支持深浅色主题、站内搜索、RSS 与构建期生成的 Open Graph 分享卡。

> 2026 年从 Next.js 16（App Router / RSC）迁移到 Rspack 静态站点方案，详见文末「迁移说明」。

## 技术栈

- **构建**：Rsbuild 2.3.5（Rspack 内核）+ @rsbuild/plugin-react
- **框架**：React 19 + TypeScript 7（无 RSC，纯客户端 hydration）
- **样式**：UnoCSS 66（PostCSS 插件）+ 手写设计令牌
- **渲染**：构建期 SSG —— 每个 URL 预渲染一份静态 HTML
- **分享卡**：satori + @resvg/resvg-js 构建期生成 PNG
- **运行环境**：bun（脚本）/ node ≥ 18（预览服务器），产出物是纯静态文件

## 目录结构

```
├── src/
│   ├── index.html            # 开发期 HTML 模板
│   ├── app.tsx               # 应用根组件（页面装配 + 全局交互组件）
│   ├── entry-client.tsx      # 浏览器入口：读载荷 → hydrate
│   ├── entry-server.tsx      # 构建期入口：renderToString
│   ├── pages/                # HomePage / TagsPage / PostPage / NotFoundPage
│   ├── components/
│   │   ├── layout/           # 页头页脚、主题初始化、锚点、滚动、微信分享
│   │   ├── post/             # 文章卡片、列表
│   │   └── ui/               # 搜索、Markdown、灯箱、主题切换等通用组件
│   ├── lib/                  # 内容读取、SEO、HTML 模板、路由载荷、主题、工具
│   ├── styles/               # uno.css（令牌 + 全局样式）、fonts.css（字体表）
│   └── types/                # 环境声明（CSS 模块、第三方库）
├── content/                  # 文章（Markdown + front matter）
├── scripts/
│   ├── dev.ts                # 开发服务器：生成路由数据 + 监听内容变更
│   ├── routes.ts             # 路由表与输出路径映射（构建期/开发期共用）
│   ├── build-ssg.ts          # 按路由预渲染 HTML
│   ├── gen-static.ts         # 生成 search.json / feed.xml / robots / sitemap / manifest
│   ├── gen-og.tsx            # 生成 OG 分享卡 PNG
│   ├── sync-fonts.ts         # 同步 OG 所需字体（fonts/ → assets/fonts/）
│   ├── check-tokens.ts       # 校验 UnoCSS 令牌与 site 配置一致
│   └── build-fonts.py        # 【作者工具】把 OTF 切成 unicode-range 分片并生成 fonts.css
├── fonts/                    # 字体源文件（DouyinSansBold.otf：分片切分与 OG 渲染的源头）
├── server/
│   ├── index.ts              # 本地预览服务器（node:http，bun/node 均可运行）
│   └── api/wechat-sign.ts    # 微信 JS-SDK 签名接口（可选启用）
├── public/                   # 静态资源：配图、字体分片、favicon、icon
├── uno.config.ts             # UnoCSS 主题与预设
├── rsbuild.config.ts         # Rsbuild 构建配置
└── vercel.json               # Vercel 部署配置（outputDirectory: dist/client）
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `bun run dev` | 开发服务器（Rsbuild dev + 路由数据热更新） |
| `bun run build` | 完整构建：客户端 → 静态数据 → 分享卡 → 预渲染 |
| `bun run build:client` | 仅打客户端包（`dist/client/`） |
| `bun run build:ssg` | 仅做预渲染（需先完成 build:client） |
| `bun run start` / `preview` | 启动预览服务器（默认 3000 端口） |
| `bun run typecheck` | TypeScript 全量类型检查 |
| `bun run check:tokens` | 校验设计令牌与配置一致性 |

构建产物全部落在 `dist/client/`，是纯静态文件，可直接部署到任意静态托管。

## 构建流程

```
bun run build
  ├─ prebuild → sync-fonts      同步 OG 字体到 assets/fonts/
  ├─ build:client → rsbuild     打包 JS/CSS + 复制 public/
  ├─ build:static → gen-static  search.json / feed.xml / robots / sitemap / manifest
  ├─ build:og → gen-og          /og/default.png + 每篇文章一张 PNG
  └─ build:ssg → build-ssg      按路由预渲染 index.html
```

输出采用**目录式路径**（`/tags` → `dist/client/tags/index.html`），任何静态托管无需 rewrite 规则即可解析无扩展名 URL。

### 路由数据如何到达客户端

构建期把当前页面的数据序列化进 HTML：

```html
<script id="__ROUTE_PAYLOAD__" type="application/json">{ ... }</script>
```

客户端启动时优先读取内联载荷完成 hydration（**零额外请求**）；开发环境没有预渲染步骤，退化为读取 `/__route-data.json`。

## 字体

全站（正文、标题、导航、代码块以外的所有文本、OG 分享卡）统一使用 **抖音美好体 Bold（Douyin Sans Bold）**，
字体文件随仓库入库，**零外部字体请求**。

```
fonts/DouyinSansBold.otf                       源文件（CFF 轮廓，单字重 700）
   │  python3 scripts/build-fonts.py           （作者工具，构建机不需要 Python）
   ├─▶ public/fonts/douyin-sans/*.woff2        98 个 unicode-range 分片，约 1.4 MB
   │      └─▶ src/styles/fonts.css             自动生成的 @font-face 表
   └─▶ assets/fonts/DouyinSansBold.otf         （sync-fonts 复制，供 satori 渲染 OG）
```

要点：

- **按需加载**：沿用 Google Fonts 的分片边界（`scripts/font-chunks.json`），浏览器只下载当前页面用到的分片；
  实测一篇长文加载 21 个分片、约 600 KB。
- **单字重映射到全区间**：`@font-face` 声明 `font-weight: 100 900`，让 400/700/900 的请求全部命中同一份字形，
  避免浏览器伪加粗，保证全站字形一致。
- **字形覆盖率**：`scripts/build-fonts.py` 的覆盖率口径为**站点实际用字** —— 目前 29 篇文章 + 全部组件文案
  共 1395 个不同字符，字体全部覆盖（缺字时按字体栈回退到 PingFang SC / 微软雅黑）。
- **代码块保留等宽字体**：`pre/code/kbd/samp` 仍用 `monospace`，这是可读性刚需，不在「全站换字体」范围内。
- **重新切分**：换字体或换分片边界时，把新 OTF 放到 `fonts/`，改 `scripts/build-fonts.py` 里的 `SRC_FONT`，
  执行一次 `python3 scripts/build-fonts.py`，再提交 `public/fonts/` 与 `src/styles/fonts.css`。

## 环境变量

见 `.env.example`，全部可选：

- `PUBLIC_SITE_URL` —— 站点地址。**未配置时不再回退到 localhost**，此时不生成 `sitemap.xml`、canonical 留空。
- `WECHAT_APPID` / `WECHAT_APPSECRET` —— 微信 JS-SDK 分享签名（不配置则走微信默认抓取）。

## 部署

产物在 `dist/client/`，任意静态托管均可：

- **Vercel**：仓库已带 `vercel.json`（`outputDirectory: dist/client`，`cleanUrls: true`），直接部署即可。
- **Netlify / Cloudflare Pages / 对象存储**：上传 `dist/client/` 目录，索引文档设为 `index.html`。
- **Nginx**：把 `/` 指向 `dist/client`，并对 `/static/` 加 `immutable` 缓存头。

构建环境需要 bun（或用 node 跑 `scripts/*.ts` 需配 tsx）；构建命令为 `bun run build`，发布目录 `dist/client`。

> ⚠️ **`bun.lock` 会写死每个包的 tarball 直链，有两个必须避开的坑：**
>
> 1. **不要在镜像源下重建锁文件。** 国内镜像（`registry.npmmirror.com` 等）会把直链指向镜像，海外 CI / 服务器连不上，表现为 `FailedToOpenSocket downloading tarball`。
> 2. **registry 配置必须带尾斜杠。** 写成 `registry=https://registry.npmjs.org`（无尾斜杠）时，bun 会把前缀与包路径直接拼接，写出 `registry.npmjs.orgargparse/-/argparse-2.0.1.tgz` 这种**少一个斜杠**的畸形地址，同样下载失败。
>
> 提交前请自检：
>
> ```bash
> grep -c 'npmmirror\|aliyun\|taobao' bun.lock            # 期望 0
> grep -o 'https://registry[^"]*' bun.lock | head -3        # 形如 .../<包名>/-/<文件>.tgz
> ```
>
> 推荐本地 `.npmrc` 写 `registry=https://registry.npmjs.org/`（带尾斜杠）。

## 迁移说明（Next.js → Rspack）

| 维度 | Next.js 16 | 现在 |
| --- | --- | --- |
| 路由 | `app/` 目录约定 + RSC | `scripts/routes.ts` 显式路由表 |
| 渲染 | 按需 SSR / RSC 流式 | 构建期 SSG，静态 HTML |
| 数据 | 服务端组件直取 | 构建期注入内联 JSON 载荷 |
| 分享卡 | `next/og` 运行时 `ImageResponse` | satori + resvg 构建期生成 PNG |
| 样式 | `app/uno.css` | `src/styles/uno.css` + `src/styles/fonts.css` |
| 预览服务 | `next start` | `server/index.ts`（node:http） |

同时修掉的问题：站点地址回退到 localhost 污染 sitemap/RSS、日期解析失败静默取 0、滚动锁互相覆盖、灯箱重复初始化、列表每批重建 observer、`toLocaleDateString` 造成 SSR/CSR 水合不一致、Footer 使用运行时年份、Markdown 转纯文本逻辑重复三处、内容缓存签名过弱、RSS `enclosure length="0"` 非法、manifest 指向不存在的图标、OG 逻辑依赖 node_modules 内部目录结构、主题令牌两处定义不一致。
