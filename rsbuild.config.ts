import path from "node:path";
import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";
import UnoCSS from "@unocss/postcss";
import { themeInitScript } from "./src/lib/theme-script";

const root = process.cwd();

export default defineConfig({
  plugins: [pluginReact()],

  source: {
    resolve: {
      alias: {
        "@": path.resolve(root, "src"),
      },
    },
    entry: {
      // 入口名决定产物 HTML 的文件名：index → dist/client/index.html
      index: "./src/entry-client.tsx",
    },
  },

  html: {
    // 开发期用的 HTML 模板；生产环境的 HTML 由 scripts/build-ssg.ts 按路由生成
    template: "./src/index.html",
    inject: "body",
    tags: [
      {
        tag: "script",
        children: themeInitScript,
        head: true,
        append: true,
      },
    ],
  },

  output: {
    distPath: { root: "dist/client" },
    filename: {
      js: "[name].[contenthash:8].js",
      css: "[name].[contenthash:8].css",
    },
    inlineScripts: false,
    inlineStyles: false,
    cleanDistPath: true,
  },

  tools: {
    // Rsbuild 2.x：postcss 配置通过 addPlugins 挂载额外插件
    postcss: (_config, { addPlugins }) => {
      addPlugins(UnoCSS({ cwd: root, configOrPath: "uno.config.ts" }), {
        order: "post",
      });
    },
    cssLoader: {
      /**
       * 字体表（src/styles/fonts.css）里的 url() 是站点绝对路径 /fonts/...，
       * 指向 public/ 下的静态文件，不是构建期资源。
       * 默认 css-loader 会把它们当成模块去解析并报错，
       * 这里过滤掉以 / 开头的 URL，原样保留。
       */
      url: {
        filter: (url: string) => !url.startsWith("/"),
      },
    },
  },

  server: {
    port: 3000,
    historyApiFallback: true,
  },

  performance: {
    chunkSplit: {
      strategy: "split-by-experience",
    },
  },
});
