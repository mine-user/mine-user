import { useCallback, useEffect, useState, type ComponentType } from "react";
import { Menu, Search as SearchIcon, X } from "lucide-react";
import { site } from "@/lib/site";
import { usePathname } from "@/lib/router";
import { lockScroll, unlockScroll } from "@/lib/scroll-lock";
import { Link } from "@/components/ui/Link";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

type SearchPanelComponent = ComponentType<{ onClose: () => void }>;

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [SearchPanel, setSearchPanel] = useState<SearchPanelComponent | null>(null);
  const pathname = usePathname();

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    if (SearchPanel) return;

    void import("@/components/ui/Search")
      .then((module) => {
        setSearchPanel(() => module.SearchPanel);
      })
      .catch(() => {
        setSearchOpen(false);
      });
  }, [SearchPanel]);

  // 路由变化时收起移动端菜单（多页站点下仅首次挂载生效，保留以兼容后续可能的客户端跳转）
  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openSearch]);

  useEffect(() => {
    if (!menuOpen) return;
    // 滚动锁改为引用计数：与搜索面板同时打开时，先关掉的那个不会误解锁
    lockScroll();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      unlockScroll();
    };
  }, [menuOpen]);

  return (
    <header className="header" id="top">
      <div className="container">
        <div className="row">
          <div className="header__inner col col-12">
            <div className="logo">
              <Link className="logo__link" href="/">
                {/* 印章刊头：品牌蓝方章内取名字核心字（site.sealChar），白色衬线呈现印感 */}
                <span className="logo__seal" aria-hidden="true">
                  {site.sealChar}
                </span>
                <span className="logo__text">
                  <span className="logo__name">{site.title}</span>
                  <span className="logo__sub" aria-hidden="true">
                    {site.alternateName}
                  </span>
                </span>
              </Link>
            </div>

            <nav className={`main-nav${menuOpen ? " is-open" : ""}`} aria-label="主导航">
              <div className="main-nav__box">
                <button
                  className="nav__icon-close"
                  onClick={() => setMenuOpen(false)}
                  aria-label="关闭菜单"
                  tabIndex={menuOpen ? 0 : -1}
                >
                  <X aria-hidden="true" strokeWidth={1.75} />
                </button>
                <div className="nav__title">菜单</div>
                <ul className="nav__list list-reset">
                  {site.nav.map((item) => (
                    <li className="nav__item" key={item.href}>
                      <Link href={item.href} className="nav__link">
                        {item.label}
                      </Link>
                    </li>
                  ))}
                  <li className="nav__item nav__item-icon">
                    <ThemeToggle />
                  </li>
                </ul>
              </div>
            </nav>

            <div className="nav-button">
              <button
                className="nav__icon icon__menu"
                onClick={() => setMenuOpen(true)}
                aria-label="打开菜单"
                aria-expanded={menuOpen}
              >
                <Menu aria-hidden="true" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={openSearch}
                aria-label="搜索"
                className="nav__icon icon__search"
                aria-expanded={searchOpen}
                aria-controls="site-search-panel"
              >
                <SearchIcon aria-hidden="true" strokeWidth={1.75} />
              </button>
              {searchOpen && SearchPanel ? (
                <SearchPanel onClose={() => setSearchOpen(false)} />
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
