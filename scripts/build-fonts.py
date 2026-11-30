#!/usr/bin/env python3
"""
把抖音美好体（Douyin Sans Bold）裁成 **单文件** webfont，并生成配套的 CSS 与资源清单。

为什么不再分片
--------------
早先按 Google Fonts 的 unicode-range 把字体切成 98 片，实测一篇长文要发 21 个字体请求、
共 600 KB，浏览器还要等 CSS 解析完才能发现该下哪几片 —— 「进入页面后字体迟迟不出来」
的根因是 **发现延迟 + 多请求往返**，不是字体本身太大。
改成单文件后：<head> 里 preload 直接开一条连接，一个请求拿完，文字立刻可见
（font-display: swap），字体到位后整体替换。

字符集怎么定的
--------------
  默认（快）：
    站点实际用字（content/ + src/ + uno.config.ts + icon.svg）
    ∪ 源字体里所有非汉字字符（拉丁、标点、符号、数学、箭头……）
    ≈ 2200 字 → 约 244 KB

  --with-common（稳）：
    上面这套再 ∪ GB2312 一级汉字（3755 个常用字）
    ≈ 4700 字 → 约 607 KB

为什么默认选「快」：
  1. **首屏更快** —— 单文件要自己把整个字体下完，体积就是下载时间；
     244 KB 比 607 KB 少 2.5 倍，慢网下这一差距直接体现在「字体什么时候到位」。
  2. **站点用字 100% 覆盖** —— 站点里出现的字必然进子集（源字体有的前提下）。
  3. **哈希只在出现新字时才变** —— 子集只取决于「用到哪些字」，与字频无关；
     改写旧文章不会让字体变卦，只有文章里出现此前全站没用过的汉字才会变，
     这时 scripts/check-font-coverage.ts 会在构建阶段拦下来并给出修复命令。
  想换回「哈希永不变化」的稳妥模式，用 --with-common 重新裁一次即可。

产物
----
  public/fonts/douyin-sans/DouyinSansBold-<hash>.woff2   单文件 webfont（内容哈希命名）
  src/styles/fonts.css                                    单条 @font-face
  src/lib/font-assets.ts                                  字体 URL / 哈希 / 字节数
  scripts/font-charset.json                               已发布子集 & 源字体的覆盖码位

依赖：Python 3 + fonttools + brotli。**这是作者工具，不参与构建** ——
构建机上不需要 Python，裁好的字体已随仓库入库。

用法：
  python3 scripts/build-fonts.py                # 默认：站点用字 + 全部非汉字（≈244 KB，最快）
  python3 scripts/build-fonts.py --with-common  # 额外预置 GB2312 一级常用字（≈607 KB，哈希更稳定）
"""

import argparse
import fnmatch
import hashlib
import json
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_FONT = os.path.join(ROOT, "fonts", "DouyinSansBold.otf")
SOURCES_JSON = os.path.join(ROOT, "scripts", "font-sources.json")
OUT_DIR = os.path.join(ROOT, "public", "fonts", "douyin-sans")
CSS_OUT = os.path.join(ROOT, "src", "styles", "fonts.css")
ASSETS_OUT = os.path.join(ROOT, "src", "lib", "font-assets.ts")
CHARSET_OUT = os.path.join(ROOT, "scripts", "font-charset.json")

FAMILY = "Douyin Sans"
# 静态单字重字体用区间声明：让 400/700/900 的请求全部命中同一份字形，
# 避免浏览器做「伪加粗」，保证全站字形完全一致。
WEIGHT_DECL = "100 900"

SKIP_DIRS = {"node_modules", "dist", ".git", "public"}


def read_patterns():
    with open(SOURCES_JSON, encoding="utf-8") as fh:
        return json.load(fh)["include"]


def expand(patterns):
    """按 glob 列表展开成文件路径列表（** 表示递归，目录名精确匹配）。"""
    files = set()
    for pattern in patterns:
        if "**" in pattern:
            base, matcher = pattern.split("**", 1)
            base = base.rstrip("/")
            matcher = matcher.lstrip("/")
            base_dir = os.path.join(ROOT, base)
            if not os.path.isdir(base_dir):
                continue
            for dirpath, dirs, names in os.walk(base_dir):
                dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
                for name in names:
                    if fnmatch.fnmatch(name, matcher):
                        files.add(os.path.join(dirpath, name))
        else:
            path = os.path.join(ROOT, pattern)
            if os.path.isfile(path):
                files.add(path)
    return sorted(files)


def collect_site_chars():
    chars = set()
    files = expand(read_patterns())
    for path in files:
        with open(path, encoding="utf-8", errors="ignore") as fh:
            chars |= set(fh.read())
    # 换行/制表符这类控制字符不进子集（字体本来也没有）
    chars = {c for c in chars if ord(c) >= 0x20 or c in "\t"}
    chars.discard("\t")
    return chars, files


def gb2312_level1():
    """GB2312 一级汉字（区 16-55），即通用规范汉字表一级字表。"""
    out = set()
    for row in range(16, 56):
        for col in range(1, 95):
            try:
                out.add(bytes([0xA0 + row, 0xA0 + col]).decode("gb2312"))
            except UnicodeDecodeError:
                continue
    return out


def is_cjk(code_point):
    return 0x3400 <= code_point <= 0x9FFF or 0xF900 <= code_point <= 0xFAFF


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


def subset_to(code_points, out_path):
    options = make_options()
    font = subset.load_font(SRC_FONT, options)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=code_points)
    subsetter.subset(font)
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


def to_ranges(code_points):
    """码位集合 → 紧凑区间串（十六进制，逗号分隔）。"""
    ranges = []
    start = prev = None
    for cp in sorted(code_points):
        if start is None:
            start = prev = cp
        elif cp == prev + 1:
            prev = cp
        else:
            ranges.append((start, prev))
            start = prev = cp
    if start is not None:
        ranges.append((start, prev))
    return ",".join(f"{a:x}" if a == b else f"{a:x}-{b:x}" for a, b in ranges)


def write_css(url):
    content = f"""/* 抖音美好体（Douyin Sans Bold）：全站唯一字体。
   由 scripts/build-fonts.py 生成 —— 源字体 fonts/DouyinSansBold.otf 裁成
   单文件 webfont（不分片），一个请求即可加载，配合 <head> 里的 preload 使用。
   重新生成：python3 scripts/build-fonts.py */

@font-face {{
  font-family: '{FAMILY}';
  font-style: normal;
  font-weight: {WEIGHT_DECL};
  font-display: swap;
  src: url({url}) format('woff2');
}}
"""
    with open(CSS_OUT, "w", encoding="utf-8") as fh:
        fh.write(content)


def write_assets(url, digest, size, char_count):
    content = f"""/**
 * 字体资源清单 —— 由 scripts/build-fonts.py 自动生成，**不要手改**。
 *
 * 重新生成：python3 scripts/build-fonts.py
 */

export const FONT_FAMILY = "{FAMILY}";

/** 字体文件的站点绝对路径（文件名带内容哈希，可长期 immutable 缓存） */
export const FONT_URL = "{url}";

/** 文件内容哈希前 8 位 */
export const FONT_HASH = "{digest}";

/** 文件字节数 */
export const FONT_BYTES = {size};

/** 子集覆盖的字符数 */
export const FONT_CHARS = {char_count};
"""
    with open(ASSETS_OUT, "w", encoding="utf-8") as fh:
        fh.write(content)


def main():
    parser = argparse.ArgumentParser(description="裁剪抖音美好体为单文件 webfont")
    parser.add_argument(
        "--with-common",
        action="store_true",
        help="额外预置 GB2312 一级常用字（3755 字），文件约 607 KB，新增汉字不再改变字体哈希",
    )
    args = parser.parse_args()

    if not os.path.exists(SRC_FONT):
        print(f"缺少字体源文件：{SRC_FONT}", file=sys.stderr)
        return 1

    with TTFont(SRC_FONT, lazy=True) as font:
        source_cmap = set(font.getBestCmap().keys())

    site_chars, files = collect_site_chars()
    print(f"扫描 {len(files)} 个源文件，站点用到 {len(site_chars)} 个不同字符")

    # 源字体里所有非汉字字符（拉丁 / 标点 / 符号 / 数学 / 箭头……）全收，
    # 它们数量有限（不足千个），但能让正文里的特殊符号不掉字。
    non_cjk = {cp for cp in source_cmap if not is_cjk(cp)}
    common_hanzi = {ord(ch) for ch in gb2312_level1()} if args.with_common else set()
    site_cps = {ord(ch) for ch in site_chars}

    wanted = (site_cps | common_hanzi | non_cjk) & source_cmap
    missing_from_font = sorted((site_cps | common_hanzi) - source_cmap)

    print(f"源字体字符 {len(source_cmap)} 个，其中非汉字 {len(non_cjk)} 个")
    print(f"子集目标 {len(wanted)} 个字符"
          f"（站点 {len(site_cps & source_cmap)}"
          + (f" + 常用字 {len(common_hanzi & source_cmap)}" if common_hanzi else "")
          + f" + 非汉字 {len(non_cjk)}）")
    if missing_from_font:
        preview = " ".join(f"U+{cp:04X}({chr(cp)})" for cp in missing_from_font[:40])
        print(f"注意：源字体本身缺 {len(missing_from_font)} 个字（正文里若出现会回退到系统中文字体）：{preview}")

    os.makedirs(OUT_DIR, exist_ok=True)
    tmp_path = os.path.join(OUT_DIR, ".tmp-subset.woff2")
    size = subset_to(sorted(wanted), tmp_path)

    with open(tmp_path, "rb") as fh:
        digest = hashlib.sha256(fh.read()).hexdigest()[:8]

    file_name = f"DouyinSansBold-{digest}.woff2"
    final_path = os.path.join(OUT_DIR, file_name)
    if os.path.exists(final_path):
        os.remove(final_path)
    os.rename(tmp_path, final_path)

    # 清掉旧版本留下的字体文件（文件名带哈希，不删会一直躺在仓库里）
    for stale in os.listdir(OUT_DIR):
        if stale.endswith(".woff2") and stale != file_name:
            os.remove(os.path.join(OUT_DIR, stale))

    url = f"/fonts/douyin-sans/{file_name}"

    # 读回成品，确认实际覆盖了哪些码位
    with TTFont(final_path, lazy=True) as font:
        shipped = set(font.getBestCmap().keys())

    write_css(url)
    write_assets(url, digest, size, len(shipped))
    with open(CHARSET_OUT, "w", encoding="utf-8") as fh:
        json.dump(
            {
                "note": "由 scripts/build-fonts.py 生成；scripts/check-font-coverage.ts 用它校验站点用字是否被子集覆盖",
                "subsetRanges": to_ranges(shipped),
                "sourceRanges": to_ranges(source_cmap),
            },
            fh,
            ensure_ascii=False,
            indent=2,
        )
        fh.write("\n")

    print()
    print(f"字体文件：{os.path.relpath(final_path, ROOT)}  {size / 1024:.1f} KB")
    print(f"字体地址：{url}")
    print(f"覆盖字符：{len(shipped)} 个（站点用字 100% 覆盖）")
    print(f"已写入 {os.path.relpath(CSS_OUT, ROOT)} / {os.path.relpath(ASSETS_OUT, ROOT)} / {os.path.relpath(CHARSET_OUT, ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
