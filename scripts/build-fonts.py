#!/usr/bin/env python3
"""
把抖音美好体（Douyin Sans Bold）切分成与 Google Fonts 一致的 unicode-range 分片，
并生成 src/styles/fonts.css。

为什么要有这个脚本
------------------
站点原来用 @fontsource/noto-serif-sc 的 3 个字重 × 101 个 unicode-range 分片（303 个文件、18MB），
浏览器只会下载当前页面真正用到的分片。为了保持同一套「按需加载、零外部字体请求」的架构，
这里沿用 **同样的 unicode-range 边界**，把单字重的抖音美好体切成同构的分片：

  fonts/DouyinSansBold.otf
        │  subset（按 scripts/font-chunks.json 里的范围逐片切）
        ▼
  public/fonts/douyin-sans/douyin-sans-NNN.woff2   （切完是空的分片会被丢弃）
        │
        ▼
  src/styles/fonts.css                              （@font-face + unicode-range）

依赖：Python 3 + fonttools + brotli。**这是作者工具，不参与构建** ——
构建机上不需要 Python，切好的分片已经随仓库入库。

用法：
  python3 scripts/build-fonts.py
"""

import json
import os
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_FONT = os.path.join(ROOT, "fonts", "DouyinSansBold.otf")
CHUNKS_JSON = os.path.join(ROOT, "scripts", "font-chunks.json")
OUT_DIR = os.path.join(ROOT, "public", "fonts", "douyin-sans")
CSS_OUT = os.path.join(ROOT, "src", "styles", "fonts.css")

FAMILY = "Douyin Sans"
# 静态单字重字体用区间声明：让 400/700/900 的请求全部命中同一份字形，
# 避免浏览器做「伪加粗」，保证全站字形完全一致。
WEIGHT_DECL = "100 900"


def parse_unicode_range(text):
    """把 CSS 的 unicode-range 字符串解析成码位列表。"""
    code_points = set()
    for part in text.split(","):
        part = part.strip()
        if not part:
            continue
        if part.lower().startswith("u+"):
            part = part[2:]
        if "-" in part:
            low, high = part.split("-", 1)
            code_points.update(range(int(low, 16), int(high, 16) + 1))
        else:
            code_points.add(int(part, 16))
    return sorted(code_points)


def make_options():
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]      # 保留 GSUB（中日韩排版需要的 palt/kern 等）
    options.name_IDs = [1, 2, 3, 4, 6]    # 只留字体名相关记录
    options.name_legacy = True
    options.notdef_outline = True
    options.recalc_bounds = True
    options.recalc_timestamp = False
    options.drop_tables += ["DSIG"]
    options.canonical_order = True
    return options


def subset_to(src_font, code_points, out_path):
    options = make_options()
    font = subset.load_font(src_font, options)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=code_points)
    subsetter.subset(font)
    # 统一字体名，避免不同分片自称不同家族
    name = font["name"]
    for record in list(name.names):
        if record.nameID in (1, 16):
            name.setName(FAMILY, record.nameID, record.platformID, record.platEncID, record.langID)
        elif record.nameID == 2:
            name.setName("Bold", record.nameID, record.platformID, record.platEncID, record.langID)
        elif record.nameID == 4:
            name.setName("Douyin Sans Bold", record.nameID, record.platformID, record.platEncID, record.langID)
    subset.save_font(font, out_path, options)
    font.close()
    return os.path.getsize(out_path)


def main():
    if not os.path.exists(SRC_FONT):
        print(f"缺少字体源文件：{SRC_FONT}", file=sys.stderr)
        return 1
    with open(CHUNKS_JSON, encoding="utf-8") as fh:
        chunks = json.load(fh)

    os.makedirs(OUT_DIR, exist_ok=True)
    for stale in os.listdir(OUT_DIR):
        if stale.endswith(".woff2"):
            os.remove(os.path.join(OUT_DIR, stale))

    # 先把字体裁到「实际拥有的字符」，再按分片切，避免重复处理 7000+ 无用字形
    tmp_font = os.path.join(OUT_DIR, ".tmp-full.woff2")
    with TTFont(SRC_FONT, lazy=True) as font:
        available = set(font.getBestCmap().keys())
    all_cps = sorted(available)
    print(f"字体实际字符数：{len(all_cps)}")
    subset_to(SRC_FONT, all_cps, tmp_font)
    print(f"整字体 woff2：{os.path.getsize(tmp_font) / 1024:.0f} KB")

    blocks = []
    index = 0
    total = 0
    for chunk in chunks:
        code_points = parse_unicode_range(chunk)
        covered = [cp for cp in code_points if cp in available]
        if not covered:
            continue  # 该范围一个字符都没有 → 整个 @font-face 丢弃
        index += 1
        name = f"douyin-sans-{index:03d}.woff2"
        out_path = os.path.join(OUT_DIR, name)
        size = subset_to(tmp_font, covered, out_path)
        total += size
        blocks.append((name, chunk, size, len(covered)))
        print(f"  {name}  {size / 1024:7.1f} KB  {len(covered):5d} 字")

    os.remove(tmp_font)

    lines = [
        f"/* 抖音美好体（Douyin Sans Bold）：全站唯一字体。",
        f"   由 scripts/build-fonts.py 按 scripts/font-chunks.json 的 unicode-range 分片切分，",
        f"   文件位于 public/fonts/douyin-sans/，随仓库入库，构建机无需 Python。",
        f"   源字体：fonts/DouyinSansBold.otf */",
        "",
    ]
    for name, chunk, _size, _n in blocks:
        lines += [
            "@font-face {",
            f"  font-family: 'Douyin Sans';",
            "  font-style: normal;",
            f"  font-weight: {WEIGHT_DECL};",
            "  font-display: swap;",
            f"  src: url(/fonts/douyin-sans/{name}) format('woff2');",
            f"  unicode-range: {chunk};",
            "}",
            "",
        ]
    with open(CSS_OUT, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))

    print()
    print(f"分片数：{len(blocks)}  总体积：{total / 1024 / 1024:.2f} MB")
    print(f"已写入 {CSS_OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
