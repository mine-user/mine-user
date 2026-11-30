import type { SearchHit } from "@/lib/types";
import { Link } from "./Link";
import { MencaImage } from "./MencaImage";

/** 单条搜索结果展示；不持有搜索状态。 */
export function SearchResultItem({
  hit,
  onNavigate,
}: {
  hit: SearchHit;
  onNavigate: () => void;
}) {
  return (
    <article className="article col col-4 col-d-6 col-t-6 col-m-6" key={hit.url}>
      <div className="article__inner">
        <div className="article__head">
          <time className="article__date" dateTime={hit.date}>{hit.dateLabel}</time>
          {hit.image ? (
            <Link className="article__image" href={hit.url} onClick={onNavigate}>
              <MencaImage src={hit.image} alt={hit.title} />
            </Link>
          ) : null}
        </div>
        <div className="article__content">
          <h2 className="article__title">
            <Link href={hit.url} onClick={onNavigate}>{hit.title}</Link>
          </h2>
          {hit.description ? <p className="article__excerpt">{hit.description}</p> : null}
        </div>
      </div>
    </article>
  );
}
