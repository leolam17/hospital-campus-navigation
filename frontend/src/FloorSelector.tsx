import { useEffect, useState } from "react";
import { Icon } from "./MapView";
import { floorLabel, mapLabel, type Directory, type Poi, type PoiCategory, type Segment } from "./model";

type FloorSelectorProps = {
  directory: Directory;
  selectedId: string;
  segments: Segment[];
  start?: Poi;
  destination?: Poi;
  onFloor: (id: string) => void;
};

type FloorCategory = "全部" | PoiCategory;

const floorCategories: FloorCategory[] = [
  "全部", "診療科室", "門診", "檢查", "治療", "住院照護", "急症服務",
  "公共服務", "生活便利", "候診休息", "親子服務", "洗手間",
];

function floorOrder(level: string | null) {
  // 樓層順序固定為 B1、G，再按數字樓層遞增。
  if (level === "B1") return -1;
  if (level === "G") return 0;
  return Number(level) || 0;
}

function normalize(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, "");
}

function iconName(poi: Poi) {
  return poi.kind === "room" ? "entry" : poi.kind;
}

/** 顯示院區、大樓與樓層索引，並標示路線和起終點所在樓層。 */
export function FloorSelector({ directory, selectedId, segments, start, destination, onFloor }: FloorSelectorProps) {
  const plans = directory.maps.filter(plan => plan.building);
  const routeIds = new Set(segments.map(segment => segment.map_id));
  const endpointIds = new Set([start?.map_id, destination?.map_id].filter(Boolean));
  const selected = directory.maps.find(plan => plan.id === selectedId);
  const groups = directory.buildings.map(building => ({
    ...building,
    floors: plans
      .filter(plan => plan.building === building.id)
      .sort((a, b) => floorOrder(a.level) - floorOrder(b.level)),
  }));
  const selectedGroup = groups.find(group => group.id === selected?.building);
  const isOverview = !selectedGroup;

  function openBuilding(buildingId: string) {
    const group = groups.find(item => item.id === buildingId);
    // 優先從公眾地面層進入，沒有 G 樓時使用第一個已設定樓層。
    const floor = group?.floors.find(item => item.level === "G") ?? group?.floors[0];
    if (floor) onFloor(floor.id);
  }

  return <aside className="floor-selector" aria-label="院區及樓層導覽">
    <div className="floor-selector-heading">
      <div>
        <h3>{isOverview ? "院區樓層" : selectedGroup?.id + " 座樓層"}</h3>
        <span>{isOverview ? "選擇建築查看平面圖" : selectedGroup?.name}</span>
      </div>
      {!isOverview && <strong>{mapLabel(selected)}</strong>}
    </div>

    <button type="button" className={["floor-overview", isOverview && "selected"].filter(Boolean).join(" ")}
      aria-pressed={isOverview} onClick={() => onFloor("campus")}>
      <Icon name="layers" size={17} />院區總覽
    </button>

    {isOverview ? <div className="building-directory" aria-label="選擇大樓">
      {groups.map(group => <button type="button" key={group.id} className="building-option"
        onClick={() => openBuilding(group.id)}>
        <strong>{group.id} 座</strong>
        <span>{group.name}</span>
        <small>{group.floors.length} 個樓層</small>
        <Icon name="arrow" size={16} />
      </button>)}
    </div> : <>
      <div className="building-switcher" role="group" aria-label="切換大樓">
        {groups.map(group => <button type="button" key={group.id} aria-pressed={group.id === selectedGroup?.id}
          onClick={() => openBuilding(group.id)}>{group.id} 座</button>)}
      </div>

      <section className="floor-navigation" aria-labelledby="floor-navigation-title">
        <div className="floor-section-heading">
          <h4 id="floor-navigation-title">樓層簡介</h4>
          <span>{selectedGroup?.floors.length ?? 0} 層</span>
        </div>
        <div className="floor-list">
          {selectedGroup?.floors.map(floor => {
            const onRoute = routeIds.has(floor.id);
            const endpoint = endpointIds.has(floor.id);
            const state = [onRoute && "route", endpoint && "endpoint", floor.id === selectedId && "selected"]
              .filter(Boolean).join(" ");
            const context = [onRoute && "路線經過", endpoint && "起點或終點所在"].filter(Boolean).join("，");
            return <button type="button" key={floor.id}
              className={["floor-button", state].filter(Boolean).join(" ")}
              aria-pressed={floor.id === selectedId}
              aria-label={[mapLabel(floor), floor.name, context].filter(Boolean).join("，")}
              title={floor.name} onClick={() => onFloor(floor.id)}>
              <span className="floor-level">{floorLabel(floor.level)}</span>
              <span className="floor-name">{floor.name}</span>
              {(onRoute || endpoint) && <span className="floor-status-dot" aria-hidden="true" />}
            </button>;
          })}
        </div>
      </section>
    </>}
  </aside>;
}

type FacilityDirectoryProps = {
  directory: Directory;
  selectedId: string;
  destination?: Poi;
  onPlace: (poi: Poi) => void;
};

/** 提供目前樓層的公眾設施搜尋、分類與目的地選擇。 */
export function FacilityDirectory({ directory, selectedId, destination, onPlace }: FacilityDirectoryProps) {
  const plan = directory.maps.find(item => item.id === selectedId);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FloorCategory>("全部");
  const places = directory.pois.filter(poi => poi.map_id === plan?.id && poi.public);
  const search = normalize(query.trim());
  const visiblePlaces = places.filter(poi => {
    const matchesCategory = category === "全部" || poi.category === category;
    const matchesQuery = !search || [poi.name, ...poi.aliases].some(value => normalize(value).includes(search));
    return matchesCategory && matchesQuery;
  });
  const availableCategories = floorCategories.filter(item =>
    item === "全部" || places.some(poi => poi.category === item));

  useEffect(() => {
    // 搜尋與類別篩選只適用於目前樓層，換層時一併重設。
    setQuery("");
    setCategory("全部");
  }, [selectedId]);

  if (!plan?.building) return null;

  return <section className="facility-directory" aria-labelledby="facility-directory-title">
    <div className="facility-directory-heading">
      <div>
        <h3 id="facility-directory-title">本層設施</h3>
        <span>{plan.building} 座 · {floorLabel(plan.level)} · {visiblePlaces.length} 項</span>
      </div>
      <div className="facility-directory-controls">
        <label className="sr-only" htmlFor="floor-facility-search">搜尋本層設施</label>
        <input id="floor-facility-search" className="facility-search" type="search"
          placeholder="搜尋本層設施" value={query} onChange={event => setQuery(event.target.value)} />
        <label className="sr-only" htmlFor="floor-facility-category">設施類別</label>
        <select id="floor-facility-category" className="facility-category" value={category}
          onChange={event => setCategory(event.target.value as FloorCategory)}>
          {availableCategories.map(item => <option key={item} value={item}>{item === "全部" ? "全部類別" : item}</option>)}
        </select>
      </div>
    </div>
    <div className="facility-list" aria-live="polite">
      {visiblePlaces.map(poi => <button type="button" key={poi.id}
        className={destination?.id === poi.id ? "facility-entry selected" : "facility-entry"}
        aria-pressed={destination?.id === poi.id} onClick={() => onPlace(poi)}>
        <span className="facility-entry-icon"><Icon name={iconName(poi)} size={17} /></span>
        <span className="facility-entry-copy"><strong>{poi.name}</strong><small>{poi.category}</small></span>
      </button>)}
      {!visiblePlaces.length && <p className="facility-empty">這層沒有符合的設施。</p>}
    </div>
  </section>;
}
