/**
 * 生成 Open Graph / Twitter 分享卡（静态 PNG）。
 *
 * 迁移说明：
 * 旧实现在 Next.js 里用 app/opengraph-image.tsx + next/og 的 ImageResponse，
 * 每次抓取都要实时渲染一遍字体与图形（首字节慢、并发一高就吃 CPU）。
 * 现在改为 **构建期一次性渲染成 PNG**，落盘到 /og/<slug>.png：
 * - 抓取时由 CDN 直接返回图片，零运行时开销；
 * - 渲染管线从 next/og 换成 satori + @resvg/resvg-js（两者都是 Next 官方同款方案）。
 *
 * 依赖：satori 支持 ttf / otf / woff，但不支持 woff2；
 * 抖音美好体（Douyin Sans Bold）是 CFF 轮廓的 OTF，satori 可直接使用，无需解压。
 */

import fs from "node:fs";
import path from "node:path";
import React from "react";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { getAllPosts, toSummary } from "../src/lib/content";
import { site } from "../src/lib/site";
import { formatDate } from "../src/lib/format";
import { readingMinutes } from "../src/lib/format";

const ROOT = process.cwd();
const FONT_DIR = path.join(ROOT, "public", "fonts");
const OUT_DIR = path.join(ROOT, "dist", "client", "og");

/**
 * 全站只有一个字体文件 public/fonts/DouyinSansBold.otf，网页与 OG 共用。
 * 抖音美好体只有一个字重（Bold），这里把同一份字体注册到 400/700/900，
 * 让 satori 的每一次 fontWeight 请求都能精确命中，避免回退到默认字体。
 */
const FONT_FILES = [
  { file: "DouyinSansBold.otf", weight: 400 },
  { file: "DouyinSansBold.otf", weight: 700 },
  { file: "DouyinSansBold.otf", weight: 900 },
] as const;

const fontCache = new Map<string, Buffer>();

async function loadFonts() {
  const fonts = [];
  for (const { file, weight } of FONT_FILES) {
    const full = path.join(FONT_DIR, file);
    if (!fs.existsSync(full)) {
      throw new Error(
        `缺少 OG 字体 ${file}，请确认 public/fonts/ 下的字体文件完整。`
      );
    }
    let data = fontCache.get(file);
    if (!data) {
      data = fs.readFileSync(full);
      fontCache.set(file, data);
    }
    fonts.push({ name: "Douyin Sans", data, weight, style: "normal" as const });
  }
  return fonts;
}

/** 按字符数截断（中文无空格分词，按字符数最稳）。 */
function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

const C = {
  brand: site.colors.brand,
  heading: site.colors.heading,
  muted: site.colors.muted,
  white: "#ffffff",
  ink: "#0f1524",
};

interface CardProps {
  title: string;
  subtitle?: string;
  footerLeft: string;
  footerRight?: string;
  tag?: string;
}

function Card({ title, subtitle, footerLeft, footerRight, tag }: CardProps) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: "72px 80px",
        backgroundColor: C.ink,
        backgroundImage: `linear-gradient(135deg, ${C.ink} 0%, #16233d 62%, #1c3f6e 100%)`,
        fontFamily: "Douyin Sans",
        color: C.white,
      }}
    >
      {/* 顶部：印章 + 站名 */}
      <div style={{ display: "flex", alignItems: "center" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "72px",
            height: "72px",
            borderRadius: "10px",
            backgroundColor: C.brand,
            color: C.white,
            fontSize: "44px",
            fontWeight: 900,
          }}
        >
          {site.sealChar}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginLeft: "22px" }}>
          <div style={{ fontSize: "34px", fontWeight: 700, letterSpacing: "2px" }}>
            {site.title}
          </div>
          <div style={{ fontSize: "20px", color: "#9fb4d4", letterSpacing: "4px", marginTop: "6px" }}>
            {site.alternateName.toUpperCase()}
          </div>
        </div>
      </div>

      {/* 中部：标题 */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {tag ? (
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              padding: "6px 16px",
              borderRadius: "999px",
              backgroundColor: "rgba(0,115,236,0.18)",
              color: "#7db4ff",
              fontSize: "22px",
              marginBottom: "22px",
            }}
          >
            {tag}
          </div>
        ) : null}
        <div style={{ fontSize: "60px", fontWeight: 900, lineHeight: 1.28, letterSpacing: "1px" }}>
          {title}
        </div>
        {subtitle ? (
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.6,
              color: "#b9c8de",
              marginTop: "26px",
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>

      {/* 底部：元信息 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1px solid rgba(255,255,255,0.16)",
          paddingTop: "28px",
          fontSize: "24px",
          color: "#8ea3c2",
        }}
      >
        <div>{footerLeft}</div>
        {footerRight ? <div>{footerRight}</div> : null}
      </div>
    </div>
  );
}

async function renderPng(element: React.ReactElement, width: number, height: number): Promise<Buffer> {
  const fonts = await loadFonts();
  const svg = await satori(element, { width, height, fonts });
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: width } });
  return Buffer.from(resvg.render().asPng());
}

async function main() {
  const { width, height } = site.og;
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const written: string[] = [];

  /* 默认卡（首页 / 标签页 / 404 共用） */
  const defaultPng = await renderPng(
    <Card
      title={site.title}
      subtitle={`${site.description}\n${site.tagline}`}
      footerLeft={site.tagline}
      footerRight="zhang-wentao.tech"
    />,
    width,
    height
  );
  fs.writeFileSync(path.join(OUT_DIR, "default.png"), defaultPng);
  written.push("/og/default.png");

  /* 每篇文章一张卡 */
  for (const post of getAllPosts()) {
    const summary = toSummary(post);
    const png = await renderPng(
      <Card
        title={truncate(summary.title, 36)}
        subtitle={truncate(summary.excerpt, 64)}
        tag={summary.tags[0]}
        footerLeft={`${formatDate(post.date)} · 约 ${readingMinutes(post.content)} 分钟`}
        footerRight={site.title}
      />,
      width,
      height
    );
    fs.writeFileSync(path.join(OUT_DIR, `${post.slug}.png`), png);
    written.push(`/og/${post.slug}.png`);
  }

  console.log(`已生成 ${written.length} 张分享卡 → dist/client/og/`);
}

await main();
