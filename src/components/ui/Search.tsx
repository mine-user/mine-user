import { useEffect, useMemo, useRef, useState } from "react";
import { Search as SearchIcon, SearchX, X } from "lucide-react";
import type { SearchHit } from "@/lib/types";
import { lockScroll, unlockScroll } from "@/lib/scroll-lock";
import { Link } from "./Link";
import { MencaImage } from "./MencaImage";

// 搜索索引在当前页面生命周期内只请求一次；失败时允许下次打开重试。
let searchIndexPromise: Promise<SearchHit[]> | null = null;

function loadSearchIndex(): Promise<SearchHit[]> {
  if (!searchIndexPromise) {
    searchIndexPromise = fetch("/search.json")
      .then((response) => {
        if (!response.ok) throw new Error(`搜索索引加载失败：HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((data) => (Array.isArray(data) ? (data as SearchHit[]) : []))
      .catch(() => {
        searchIndexPromise = null;
        return [];
      });
  }
  return searchIndexPromise!;
}

function normalizeSearchText(hit: SearchHit): string {
  return [
    hit.title,
    hit.description ?? "",
    hit.category ?? "",
    hit.content ?? "",
    ...(hit.tags ?? []),
  ]
    .join(" ")
    .toLowerCase();
}

export function Search() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<SearchHit[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;

    lockScroll();
    let active = true;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());

    void loadSearchIndex().then((data) => {
      if (active) setIndex(data);
    });

    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
      unlockScroll();
    };
  }, [open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const term = query.trim().toLowerCase();
  const searchableIndex = useMemo(
    () => index.map((hit) => ({ hit, text: normalizeSearchText(hit) })),
    [index]
  );
  const hits = useMemo(() => {
    if (!term) return [];
    const words = term.split(/\s+/);
    return searchableIndex
      .filter(({ text }) => words.every((word) => text.includes(word)))
      .slice(0, 10)
      .map(({ hit }) => hit);
  }, [searchableIndex, term]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="搜索"
        className="nav__icon icon__search"
        aria-expanded={open}
        aria-controls="site-search-panel"
      >
        <SearchIcon aria-hidden="true" strokeWidth={1.75} />
      </button>
      <div
        className={`search${open ? " is-visible" : ""}`}
        id="site-search-panel"
        role="dialog"
        aria-modal={open}
        aria-label="站内搜索"
        aria-hidden={!open}
      >
        <div className="container">
          <div className="row">
            <div className="col col-12">
              <div className="search__box">
                <div className="search__group">
                  <button
                    type="button"
                    className="search__close"
                    onClick={() => setOpen(false)}
                    aria-label="关闭搜索"
                    tabIndex={open ? 0 : -1}
                  >
                    <X aria-hidden="true" strokeWidth={1.75} />
                  </button>
                  <label htmlFor="js-search-input" className="screen-reader-text">
                    搜索文章
                  </label>
                  <input
                    ref={inputRef}
                    type="text"
                    id="js-search-input"
                    title="搜索文章"
                    className="search__text"
                    autoComplete="off"
                    placeholder="输入关键词搜索…"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    tabIndex={open ? 0 : -1}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="container">
          {term ? <p className="search__count">共 {hits.length} 篇结果</p> : null}
          <div className="row search-results-list" id="js-results-container" aria-live="polite">
            {term && hits.length === 0 ? (
              <div className="search__empty">
                <SearchX aria-hidden="true" strokeWidth={1.75} />
                <p>没有找到相关内容，换个关键词试试。</p>
              </div>
            ) : null}
            {hits.map((hit) => (
              <article className="article col col-4 col-d-6 col-t-6 col-m-6" key={hit.url}>
                <div className="article__inner">
                  <div className="article__head">
                    <time className="article__date" dateTime={hit.date}>
                      {hit.dateLabel}
                    </time>
                    {hit.image ? (
                      <Link className="article__image" href={hit.url} onClick={() => setOpen(false)}>
                        <MencaImage src={hit.image} alt={hit.title} />
                      </Link>
                    ) : null}
                  </div>
                  <div className="article__content">
                    <h2 className="article__title">
                      <Link href={hit.url} onClick={() => setOpen(false)}>
                        {hit.title}
                      </Link>
                    </h2>
                    {hit.description ? <p className="article__excerpt">{hit.description}</p> : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
