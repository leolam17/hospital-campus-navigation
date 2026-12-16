import { useState } from "react";
import { Icon } from "./MapView";
import { PlaceGroups } from "./PlaceGroups";
import { type Directory, type Poi } from "./model";

type Props = {
  directory: Directory;
  origin?: Poi;
  places: Poi[];
  locationLabel: (poi: Poi) => string;
  onSelect: (poi: Poi) => void;
};

type OriginFilter = "常用起點" | "交通與入口" | "停車場" | "院內服務" | "全部";

const filters: OriginFilter[] = ["常用起點", "交通與入口", "停車場", "院內服務", "全部"];

function normalize(text: string) {
  // 統一全形字元與空白，讓常見輸入差異仍能比對。
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

/** 依類別和搜尋字詞挑選公眾起點，並按院區樓層分組顯示。 */
export function OriginPicker({ directory, origin, places, locationLabel, onSelect }: Props) {
  const [query, setQuery] = useState<string | null>(null);
  const [filter, setFilter] = useState<OriginFilter>("全部");
  const open = query !== null;
  const needle = normalize(query ?? "");
  const matches = places.filter(poi => {
    const matchesFilter = filter === "全部" ||
      (filter === "常用起點" ? poi.start : poi.origin_category === filter);
    const matchesSearch = [poi.name, ...poi.aliases, locationLabel(poi), locationLabel(poi) + poi.name]
      .some(term => normalize(term).includes(needle));
    return matchesFilter && matchesSearch;
  });
  // 尚未輸入搜尋字詞時，將預設常用起點排在前面。
  if (!needle) matches.sort((a, b) => Number(b.start) - Number(a.start));
  function selectFilter(next: OriginFilter) {
    setFilter(next);
    setQuery("");
  }

  function choose(poi: Poi) {
    onSelect(poi);
    setQuery(null);
  }

  return <div className="origin-field" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setQuery(null);
  }}>
    <label className="field-label" htmlFor="origin"><span className="dot origin-dot" />起點</label>
    <div className="search-input">
      <Icon name="search" size={18} />
      <input id="origin" autoComplete="off" placeholder="搜尋起點、科室或樓層"
        value={query ?? origin?.name ?? ""}
        aria-controls={open ? "origin-results" : undefined}
        onFocus={() => setQuery("")} onClick={() => { if (!open) setQuery(""); }}
        onChange={event => { setFilter("全部"); setQuery(event.target.value); }}
        onKeyDown={event => {
          if (event.key === "Escape") setQuery(null);
          if (event.key === "Enter" && open) {
            event.preventDefault();
            if (matches[0]) choose(matches[0]);
          }
          if (event.key === "ArrowDown" && open && matches.length) {
            event.preventDefault();
            event.currentTarget.closest(".origin-field")?.querySelector<HTMLElement>("#origin-results summary, #origin-results button")?.focus();
          }
        }} />
    </div>
    {open && <div className="result-menu origin-results" id="origin-results" aria-label="起點搜尋結果">
      <div className="origin-filters" role="group" aria-label="起點分類">
        {filters.map(item => {
          const count = places.filter(poi => item === "全部" ||
            (item === "常用起點" ? poi.start : poi.origin_category === item)).length;
          return <button type="button" key={item} aria-pressed={filter === item}
            onClick={() => selectFilter(item)}>{item}<span>{count}</span></button>;
        })}
      </div>
      <PlaceGroups directory={directory} places={matches} locationLabel={locationLabel}
        onSelect={choose} searchActive={Boolean(needle)} expandCampus />
      {!matches.length && <p role="status">找不到相符的地點。</p>}
    </div>}
  </div>;
}
