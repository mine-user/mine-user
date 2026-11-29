import { site } from "@/lib/site";
import { Link } from "@/components/ui/Link";
import { BackToTop } from "./BackToTop";

/**
 * 页脚。
 * 年份与文章数都在构建期确定（通过 props 传入），
 * 避免旧实现里 `new Date().getFullYear()` 在 SSR / CSR 两端取到不同年份导致的 hydration 报错。
 */
export function Footer({ year, postCount }: { year: number; postCount: number }) {
  return (
    <footer className="footer">
      <div className="footer__info">
        <div className="container">
          <div className="row">
            <div className="col col-12">
              <div className="footer__info-box">
                <div className="copyright">
                  <span className="copyright__row">
                    &copy; {year} <Link href="/">{site.title}</Link>
                  </span>
                  <a
                    className="copyright__icp"
                    href="https://beian.miit.gov.cn/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    晋ICP备2026019630号
                  </a>
                </div>
                <p className="footer__count">共 {postCount} 篇文章 · 已全部加载</p>
                <BackToTop />
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
