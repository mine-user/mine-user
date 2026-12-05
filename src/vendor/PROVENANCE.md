# 内置依赖登记表（PROVENANCE）

这里记录所有「不再通过包管理器安装、改为随仓库分发」的第三方代码：来源、版本、许可证、
以及本项目对上游内容做过哪些改动。目的有两个——供应链可控（不会因上游发版或镜像源变化而
被动改动），以及随时能与原始发布物做逐字节比对。

## 内置源码

| 位置 | 上游包 | 版本 | 许可证 | 状态 |
| --- | --- | --- | --- | --- |
| `src/vendor/tailwind-merge/lib/` | tailwind-merge（`src/` 目录，TypeScript 源码） | 3.7.1 | MIT（见同目录 `LICENSE.md`） | 与上游逐字节一致 |
| `src/vendor/tailwind-merge/index.ts` | 同上 | — | — | **本项目改写**：只导出 `twMerge`，见文件头注释 |
| `src/styles/normalize.css` | normalize.css | 8.0.1 | MIT | 仅加 3 行来源注释，正文逐字节一致 |
| `src/styles/tw-animate.css` | tw-animate-css | 1.3.8 | MIT | 同上 |
| `src/vendor/radix/` | Radix UI 六组件所需的 38 包闭包（Radix + Floating UI + 滚动锁） | 逐包见 `radix/manifest.json` | MIT / 0BSD（各包 `LICENSE`） | 运行文件原样保留，仅重写包间导入 |
| `src/vendor/pixi/` | PixiJS 6 的 11 个包，以及 `url` / `earcut` / `eventemitter3` 的运行时和类型闭包，共 36 包 | 逐包见 `pixi/manifest.json` | MIT / ISC / BSD-3-Clause（各包 `LICENSE`） | 保留 ESM、根类型与运行可达的 CJS 文件，重写包间导入 |
| `src/vendor/motion/` | motion、framer-motion、motion-dom、motion-utils | 逐包见 `motion/manifest.json` | MIT | 只复制 `react` / `react-m` 可达的 ESM 与类型，重写包间导入 |
| `src/vendor/qrcode/` | qrcode、dijkstrajs、@types/qrcode | 逐包见 `qrcode/manifest.json` | MIT | 只复制浏览器入口可达的 CJS 与类型，不带入 PNG/CLI 的 Node 分支 |
| `src/vendor/react-hook-form/` | react-hook-form | 7.92.0 | MIT | 保留 ESM 与完整类型图 |
| `src/vendor/hookform-resolvers/` | @hookform/resolvers | 7.0.9 | MIT | 只保留根运行入口和 Zod resolver，引用独立内置的 React Hook Form 与 Zod 类型 |
| `src/vendor/zod/` | zod | 4.6.7 | MIT | 保留根运行入口、根类型以及 resolver 需要的 `v3` / `v4/core` 类型入口 |
| `src/vendor/vercel-analytics/` | @vercel/analytics | 2.0.1 | MIT | 只保留 Next.js 运行入口与类型 |
| `src/vendor/vercel-speed-insights/` | @vercel/speed-insights | 2.1.1 | Apache-2.0 | 只保留 Next.js 运行入口与类型 |
| `src/vendor/meting/` | @meting/core | 1.6.2 | MIT | 保留 ESM 服务端入口；手写类型声明随本地入口分发 |
| `src/vendor/parallax/` | parallax-js | 3.1.0 | MIT | 保留可读 Browserify bundle；**本项目改写**：移除永远用不到的外部 `require` 回退，内部模块表不变 |
| `src/features/avatar/live2d/` | pixi-live2d-display（Cubism 4 构建） | 0.4.0 | MIT（见同目录 `LICENSE`） | 原样内置运行入口与类型，由本地 PixiJS 闭包提供渲染依赖 |
| `src/vendor/live2d/assets/live2dcubismcore.min.js` | Live2D Cubism Core | 版本由 Core 启动时上报 | Live2D Proprietary Software License Agreement（链接见文件头） | 原样内置；作为带 hash 的同源脚本加载 |
| `src/vendor/live2d/assets/character/` | 项目 Live2D 角色模型 | — | 内容许可见 `licenses/CONTENT-LICENSE.txt` | 原样内置；模型 JSON 引用在构建期映射到各资源的 hash URL |

项目首帧兼容脚本位于 `src/scripts/`，不是上游包；它们通过 Turbopack 的 `?url` asset 规则进入
`/_next/static/*`，保持原有的同步、defer 执行时机。Live2D Core 与模型资源使用同一规则，
不再从 `public/live2d/` 或 `public/scripts/` 路径请求。

### Radix 同步器与校验

- `tooling/vendor/sync-radix.ts`：从临时安装的上游包复制 `dist/`、`esm/`、`modules/`、
  嵌套 `package.json` 与许可证；用 TypeScript AST 把包间裸导入改成相对路径，**不会误改注释里的示例**。
- `src/vendor/radix/primitive/is-development.mjs`：**本项目改写**。上游这个子路径按
  `development` / `production` 条件导出，内置后改成等价的 `process.env.NODE_ENV` 常量，
  保留开发环境提示。
- 五个直接入口的 `index.mjs` / `index.d.ts` / `index.d.mts`：**本项目生成的薄壳**，
  业务代码不依赖各包 `dist/` 的具体布局。
- `react` / `react-dom` / `react/jsx-runtime` 仍作为框架依赖保留，其余 38 包均随仓库分发。

```bash
bun run tooling/vendor/check-radix.ts      # 400 个文件、561 个相对导入全部可解析，仅允许 React 裸导入
bun run tooling/vendor/sync-radix.ts       # 升级时临时装回 Radix 包后重同步
```

### Pixi 同步器与校验

- `tooling/vendor/sync-pixi.ts`：从 7 个直接入口同时合并 `dependencies` 与 `peerDependencies`，重算
  36 包闭包；只复制 Pixi ESM、根类型声明和 CJS 运行可达文件，不复制 sourcemap、测试与压缩重复产物。
- 11 个 Pixi 包各自生成 `index.mjs` / `index.d.ts` / `index.d.mts` 薄壳；ESM、CJS `require`、
  `import('@pixi/...')` 类型查询和 `global.d.ts` 都改写成相对路径。
- `eventemitter3`、`earcut`、`url` 保留 CJS 实现并生成 ESM 适配入口；`object-inspect` 的上游
  `browser: false` 映射改成本地空模块，避免把 Node `util` 带进客户端。
- `@types/earcut` 与 `@types/offscreencanvas` 也随仓库分发；React 仍作为框架依赖保留。

```bash
bun run tooling/vendor/check-pixi.ts      # 119 个文件、221 个相对导入与类型引用全部可解析
bun run tooling/vendor/sync-pixi.ts       # 升级时临时装回 Pixi 包后重同步
```

### 各应用库的独立同步器与校验器

这些库不设统一 runtime 目录，也不设统一同步器；每个目录、同步器和校验器只负责自己的闭包。

| 库 | 独立同步器 | 独立校验器 |
| --- | --- | --- |
| Motion | `tooling/vendor/sync-motion.ts` | `tooling/vendor/check-motion.ts` |
| 二维码 | `tooling/vendor/sync-qrcode.ts` | `tooling/vendor/check-qrcode.ts` |
| React Hook Form | `tooling/vendor/sync-react-hook-form.ts` | `tooling/vendor/check-react-hook-form.ts` |
| Hook Form Zod resolver | `tooling/vendor/sync-hookform-resolvers.ts` | `tooling/vendor/check-hookform-resolvers.ts` |
| Zod | `tooling/vendor/sync-zod.ts` | `tooling/vendor/check-zod.ts` |
| Vercel Analytics | `tooling/vendor/sync-vercel-analytics.ts` | `tooling/vendor/check-vercel-analytics.ts` |
| Vercel Speed Insights | `tooling/vendor/sync-vercel-speed-insights.ts` | `tooling/vendor/check-vercel-speed-insights.ts` |
| Meting | `tooling/vendor/sync-meting.ts` | `tooling/vendor/check-meting.ts` |
| Parallax | `tooling/vendor/sync-parallax.ts` | `tooling/vendor/check-parallax.ts` |

- Motion 只复制 `react` 与 `react-m` 的运行/类型可达图，不带入未使用的 Remix 入口。
- 二维码按上游 `browser` 映射选择 `lib/browser.js`，只带入 `dijkstrajs`；ESM 薄壳显式暴露
  `create`、`toCanvas`、`toDataURL`、`toString`。
- React Hook Form 先独立同步；Zod 先独立同步；Hook Form resolver 最后同步并通过相对路径引用前两者。
- Parallax 的上游文件是 Browserify 自包含 bundle，内部 `require` 由 bundle 自己的模块表解析，
  因此同步器和校验器都把它视为不透明产物，不按普通 CJS 改写；只移除外层未使用的外部
  `require` 回退，避免 Turbopack 对自包含 bundle 报动态依赖警告。
- React、React DOM、Next.js 与 Node 内建模块仍属于框架/平台依赖；其余应用运行库均随仓库分发。

## 自研替代（行为对齐，非拷贝）

| 位置 | 替代的上游包 | 版本 | 上游许可证 |
| --- | --- | --- | --- |
| `src/lib/clsx.ts` | clsx | 2.1.1 | MIT |
| `src/lib/cva.ts` | class-variance-authority | 0.7.1 | Apache-2.0（类型契约沿用上游公开声明） |
| `src/components/icons/` | lucide-react / @icons-pack/react-simple-icons | — | ISC / CC0 |

自研部分不要求逐字节一致，但要求**行为一致**：`tooling/checks/vendor-contract.ts` 里冻结了
从上游实现现场采集的 51 条输入输出，其中包含 clsx 丢弃 `0` / 布尔值 / `bigint`、cva 的
`null` 变体与 `compoundVariants` 回落默认值这些反直觉边界。

```bash
bun run tooling/checks/vendor-contract.ts   # 零依赖，随时可跑
```

## 更新上游副本的做法

1. 临时装回对应包。Radix、Pixi 和各应用库都只在升级窗口内安装，完成后立即移除。
2. 分别运行对应的 `sync-*.ts`，不要用统一 runtime 同步器；每个脚本只更新自己的目录和
   `manifest.json`，并保留各包 `LICENSE`。Hook Form resolver 升级前先同步 React Hook Form 和 Zod。
3. 分别运行对应的 `check-*.ts`，再跑 `vendor-contract.ts`、`type:check`、`lint`、`build`，
   确认契约、导入图、样式产物哈希与浏览器交互无变化。
4. `bun remove <包>`，让 `bun.lock` 回到不含这些应用依赖的状态。

_最后更新：2026-11-27_
