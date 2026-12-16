import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Icon, MapView, roomZone, roomZones } from "./MapView";
import { Campus3D, INITIAL_OVERVIEW } from "./Campus3D";
import { FacilityDirectory, FloorSelector } from "./FloorSelector";
import { OriginPicker } from "./OriginPicker";
import { PlaceGroups } from "./PlaceGroups";
import { RouteGuide, routeStages } from "./RouteGuide";
import { floorLabel, mapLabel, type Directory, type Mode, type Poi, type Route, type RouteWaypoint, type TransferMarker } from "./model";
import "./style.css";

const suggestions = [
  ["c-g-triage", "急症分流"],
  ["a-2-imaging", "醫學影像"],
  ["a-g-pharmacy", "藥房"],
  ["b-8-visit", "兒科探訪"],
];

/** 將路線秒數格式化成訪客看到的分鐘與秒數。 */
function elapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes ? minutes + " 分 " + (seconds % 60) + " 秒" : seconds + " 秒";
}

/** 將示意地圖的距離估算圓整成十公尺級距。 */
function estimatedDistance(meters: number | null) {
  return meters === null ? "無可用估算" : "約 " + Math.max(10, Math.round(meters / 10) * 10) + " 公尺";
}

/** 合併改道路線相對基準行程的時間與距離差。 */
function routeChange(seconds: number, distance: number | null) {
  const time = seconds === 0 ? "用時相近" : "用時" + (seconds > 0 ? "多 " : "少 ") + elapsed(Math.abs(seconds));
  const meters = distance === null ? 0 : Math.round(Math.abs(distance) / 10) * 10;
  const length = meters < 10 ? "距離相近" : "距離" + (distance !== null && distance > 0 ? "多" : "少") + "約 " + meters + " 公尺";
  return time + " · " + length;
}

/** 協調資料載入、路線查詢、樓層選擇與地圖呈現。 */
function App() {
  const [campus, setCampus] = useState<Directory>();
  const [loadError, setLoadError] = useState(false);
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [mapId, setMapId] = useState("campus");
  const [mapView, setMapView] = useState<"3d" | "2d">("3d");
  const [overviewView, setOverviewView] = useState(INITIAL_OVERVIEW);
  const [startId, setStartId] = useState("bus");
  const [destinationId, setDestinationId] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("walk");
  const [closed, setClosed] = useState<string[]>([]);
  const [route, setRoute] = useState<Route>();
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [stageIndex, setStageIndex] = useState<number>();
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const currentRequest = useRef<AbortController>();
  const searchArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 重試或離開頁面時取消舊請求，避免舊回應覆蓋目前狀態。
    const controller = new AbortController();
    setLoadError(false);
    fetch("/api/campus", { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(setCampus)
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [directoryAttempt]);

  useEffect(() => {
    // 點擊搜尋欄以外的位置時收起目的地結果清單。
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !searchArea.current?.contains(event.target)) setSearchOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  const plan = campus?.maps.find(item => item.id === mapId);
  const getPoi = (id: string) => campus?.pois.find(item => item.id === id);
  const getMap = (id: string) => campus?.maps.find(item => item.id === id);
  const start = getPoi(startId);
  const destination = getPoi(destinationId);
  const publicPois = campus?.pois.filter(poi => poi.public) ?? [];
  const searchKey = query.toLowerCase().trim();
  const matching = publicPois.filter(poi =>
    [poi.name, ...poi.aliases, mapLabel(getMap(poi.map_id))].some(name => name.toLowerCase().includes(searchKey))
  );
  const sceneFacilities = campus?.facilities.filter(facility => facility.toggle) ?? [];
  // 路線階段決定目前樓層，也提供院區總覽所需的轉乘標示。
  const stages = route?.status === "ok" ? routeStages(route) : [];
  const stage = stageIndex === undefined ? undefined : stages[stageIndex];
  const outdoorStage = stage?.segment.map_id === "campus";
  const isOverview = mapId === "campus" && !outdoorStage;
  const show3D = mapView === "3d" && !outdoorStage;
  const mapSegments = stage ? [stage.segment] : route?.segments ?? [];
  const transferPoint = stage?.segment.points.at(-1);
  const transfer: TransferMarker | undefined = stage?.transfer && transferPoint
    ? { kind: stage.transfer.step.kind, point: transferPoint } : undefined;
  // 只有院區總覽顯示跨樓棟與樓層轉乘標示。
  const waypoints = isOverview ? stages.flatMap(({ segment, steps, transfer }): RouteWaypoint[] => {
    if (!transfer || !steps.includes(transfer.step)) return [];
    const { step, target } = transfer;
    const to = stages[target].segment;
    const outdoor = segment.map_id === "campus" ? segment.points.at(-1)
      : to.map_id === "campus" ? to.points[0] : undefined;
    const entrance = outdoor && publicPois.find(poi => poi.map_id === "campus" &&
      poi.x === outdoor[0] && poi.y === outdoor[1]);
    const name = campus?.facilities.find(item => item.id === step.facility_id)?.name;
    const label = step.kind === "entrance"
      ? (entrance?.name ?? "公眾入口") + " · " + (to.map_id === "campus" ? "往室外" : mapLabel(getMap(to.map_id)))
      : (name ?? "樓梯") + " · 往 " + mapLabel(getMap(to.map_id));
    return [{ kind: step.kind, label, from: segment, to }];
  }) : [];

  function openOverview() {
    setMapId("campus");
    setMapView("3d");
    setStageIndex(undefined);
  }

  function openMap(id: string) {
    setMapId(id);
    // 室內樓層以平面圖作為預設，讓使用者一進入樓層就能讀到房間與設施。
    // 院區總覽則保留 3D，維持建築與樓層之間的空間關係。
    setMapView(id === "campus" ? "3d" : "2d");
    const index = stages.findIndex(item => item.segment.map_id === id);
    setStageIndex(index < 0 || id === "campus" ? undefined : index);
  }

  function openRouteStage(index: number) {
    const nextMapId = stages[index].segment.map_id;
    setMapId(nextMapId);
    setMapView(nextMapId === "campus" ? "3d" : "2d");
    setStageIndex(index);
    // 等待新樓層標題完成渲染，再移動鍵盤焦點。
    requestAnimationFrame(() => {
      const title = document.getElementById("map-title");
      title?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 760px)").matches) title?.scrollIntoView({ block: "start" });
    });
  }

  function clearRoute() {
    // 清除路線前先取消請求，避免較晚回來的回應恢復舊路線。
    currentRequest.current?.abort();
    setRoute(undefined);
    setStageIndex(undefined);
    setStatus("idle");
  }

  function selectDestination(poi: Poi, showMap = true) {
    clearRoute();
    setDestinationId(poi.id);
    setQuery(poi.name);
    setSearchOpen(false);
    if (showMap) {
      setMapId(poi.map_id);
      setMapView(poi.map_id === "campus" ? "3d" : "2d");
    }
  }

  function selectOrigin(poi: Poi) {
    clearRoute();
    setStartId(poi.id);
    setMapId(poi.map_id);
    setMapView(poi.map_id === "campus" ? "3d" : "2d");
  }

  function swapEndpoints() {
    if (!start || !destination) return;
    const nextStart = destination;
    const nextDestination = start;
    setStartId(nextStart.id);
    setDestinationId(nextDestination.id);
    setMapId(nextStart.map_id);
    setMapView(nextStart.map_id === "campus" ? "3d" : "2d");
    setQuery(nextDestination.name);
    setSearchOpen(false);
    void calculate(nextStart.id, nextDestination.id, mode, closed, true);
  }

  function openBuilding(building: string) {
    openMap(building + "-G");
  }

  async function calculate(start: string, destination: string, travel: Mode, closures: string[], showPanel = false) {
    // 起終點或出行方式改變時只保留最新的路線請求。
    currentRequest.current?.abort();
    const controller = new AbortController();
    currentRequest.current = controller;
    setRoute(undefined);
    setStageIndex(undefined);
    setStatus("loading");
    try {
      const response = await fetch("/api/routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start_id: start, destination_id: destination, mode: travel, closed_facility_ids: closures }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const result: Route = await response.json();
      if (controller.signal.aborted) return;
      setRoute(result);
      if (result.status === "ok") openOverview();
      else if (result.status === "arrived") setMapId(result.start_map);
      setStatus("idle");
      if (showPanel && window.matchMedia("(max-width: 760px)").matches) {
        requestAnimationFrame(() => document.getElementById("map-title")?.scrollIntoView({ block: "start" }));
      }
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (destinationId) {
      setSearchOpen(false);
      void calculate(startId, destinationId, mode, closed, true);
    }
  }

  function updateFacilities(closures: string[]) {
    setClosed(closures);
    // 已有路線或正在計算時，設施狀態變更會觸發重新規劃。
    if (destinationId && (route || status === "loading" || status === "error")) {
      void calculate(startId, destinationId, mode, closures);
    }
  }

  function loadDemo() {
    const demoStart = "a-b1-parking";
    const demoDestination = getPoi("b-8-visit");
    if (!demoDestination) return;
    setStartId(demoStart);
    setDestinationId(demoDestination.id);
    setQuery(demoDestination.name);
    setSearchOpen(false);
    setMode("wheelchair");
    setClosed([]);
    setScenarioOpen(true);
    void calculate(demoStart, demoDestination.id, "wheelchair", [], true);
  }

  const hasRoute = route?.status === "ok";
  const noRoute = route?.status === "no_route";
  const blocked = route?.blocking_facility_ids?.length ? route.blocking_facility_ids : closed;
  const blockingNames = (blocked ?? []).map(id => campus?.facilities.find(facility => facility.id === id)?.name).filter(Boolean);
  const help = getPoi(route?.help_id ?? "");
  const visibleZones = plan?.building
    ? [...new Set(plan.rooms.filter(room => room.public).map(room => roomZone(plan, room)))]
    : [];

  return <>
    <header className="site-header">
      <div className="brand">
        <span className="hospital-sign" aria-hidden="true"><Icon name="plus" size={23} /></span>
        <div><h1>綜合醫院院區導航</h1><p className="site-note">虛構院區 · 面試原型</p></div>
      </div>
      <div className="header-actions">
        {campus && <button className="demo-button" type="button" onClick={loadDemo}>試跑輪椅改道 <Icon name="diagonal" size={17} /></button>}
      </div>
    </header>
    <main className="shell">
      {!campus && <div className="boot" role={loadError ? "alert" : "status"}>
        {loadError ? <><p>暫時無法載入院區資料。</p><button className="secondary" onClick={() => setDirectoryAttempt(directoryAttempt + 1)}>重試</button></> : "正在載入院區資料…"}
      </div>}
      {campus && plan && <div className="workspace">
        <aside className="planner panel" aria-labelledby="planner-title">
          <div className="panel-heading"><Icon name="route" /><h2 id="planner-title">規劃路線</h2></div>
          <form onSubmit={submit}>
            <OriginPicker key={startId} directory={campus} origin={start} places={publicPois}
              locationLabel={poi => mapLabel(getMap(poi.map_id))} onSelect={selectOrigin} />
            <div className="endpoint-action">
              <button className="swap-endpoints" type="button" aria-label="交換起點和目的地"
                disabled={!start || !destination || status === "loading"} onClick={swapEndpoints}>
                <Icon name="swap" size={15} /><span>交換起終點</span>
              </button>
            </div>
            <div ref={searchArea} className="search-field">
              <label className="field-label" htmlFor="destination"><span className="dot destination-dot" />目的地</label>
              <div className="search-input"><Icon name="search" size={18} />
                <input id="destination" autoComplete="off" placeholder="搜尋科室、設施或樓層" value={query}
                  aria-controls={searchOpen ? "search-results" : undefined}
                  onFocus={() => setSearchOpen(true)}
                  onChange={event => {
                    clearRoute();
                    setDestinationId("");
                    setQuery(event.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={event => {
                    if (event.key === "Escape") setSearchOpen(false);
                    if (event.key === "Enter" && !destinationId && searchOpen && matching[0]) {
                      event.preventDefault(); selectDestination(matching[0]);
                    }
                    if (event.key === "ArrowDown" && searchOpen && matching.length) {
                      event.preventDefault();
                      event.currentTarget.closest(".search-field")?.querySelector<HTMLElement>("#search-results summary, #search-results button")?.focus();
                    }
                  }} />
              </div>
              {searchOpen && <div className="result-menu" id="search-results">
                {matching.length ? <PlaceGroups directory={campus} places={matching}
                  locationLabel={poi => mapLabel(getMap(poi.map_id))} onSelect={poi => selectDestination(poi)}
                  searchActive={Boolean(searchKey)} /> : <p>找不到相符的地點。</p>}
              </div>}
            </div>
            <fieldset><legend>出行方式</legend>
              <div className="mode-picker">
                {(["walk", "wheelchair"] as Mode[]).map(item =>
                  <button key={item} type="button" aria-pressed={mode === item} onClick={() => {
                    if (item === mode) return;
                    setMode(item);
                    if (destinationId && (route || status === "loading")) {
                      void calculate(startId, destinationId, item, closed);
                    }
                  }}>
                    <Icon name={item} size={19} />{item === "walk" ? "步行" : "輪椅"}
                  </button>
                )}
              </div>
            </fieldset>
            <button className="primary" type="submit" disabled={!destinationId || status === "loading"}>計算路線 <Icon name="arrow" size={18} /></button>
          </form>
          <section className="popular"><h3>常用目的地</h3><div>
            {suggestions.map(([id, label]) => <button key={id} type="button" onClick={() => {
              const poi = getPoi(id);
              if (poi) selectDestination(poi);
            }}>{label}<Icon name="diagonal" size={13} /></button>)}
            <button type="button" onClick={() => {
              clearRoute();
              setDestinationId("");
              setQuery("洗手間");
              document.getElementById("destination")?.focus();
              setSearchOpen(true);
            }}>洗手間<Icon name="restroom" size={16} /></button>
          </div></section>
          <section className="scenario">
            <button type="button" className="scenario-title" aria-expanded={scenarioOpen} onClick={() => setScenarioOpen(!scenarioOpen)}>
              <span><Icon name="alert" size={17} />模擬設施停用</span><Icon name={scenarioOpen ? "minus" : "plus"} size={15} />
            </button>
            {scenarioOpen && <div className="scenario-body">
              {sceneFacilities.map(facility => {
                const stopped = closed.includes(facility.id);
                const label = facility.id === "public-bridge" ? "2F 公眾天橋" : "B 座高層升降機";
                return <label className="switch-line" key={facility.id}>
                  <span>{label}<small>{stopped ? "已停用" : "正常"}</small></span>
                  <input type="checkbox" aria-label={label + "停用"} checked={stopped}
                    onChange={() => updateFacilities(stopped ? closed.filter(id => id !== facility.id) : [...closed, facility.id])} />
                </label>;
              })}
              <button className="plain" type="button" disabled={!closed.length} onClick={() => updateFacilities([])}>恢復所有設施</button>
            </div>}
          </section>
        </aside>
        <section className="map-panel panel" aria-labelledby="map-title">
          <div className="map-heading">
            <div className="map-location">
              <h2 id="map-title" tabIndex={-1}>{plan.building
                ? plan.building + " 座 · " + floorLabel(plan.level) + " · " + plan.name
                : outdoorStage ? "室外院區" : "院區總覽"}</h2>
            </div>
            <div className="map-tools">
            {!outdoorStage && <div className="building-selector view-choice" role="group" aria-label="地圖視圖">
              <button type="button" aria-pressed={mapView === "3d"} onClick={() => setMapView("3d")}>3D</button>
              <button type="button" aria-pressed={mapView === "2d"} onClick={() => setMapView("2d")}>平面圖</button>
            </div>}
            </div>
          </div>
          {plan.restricted && <div className="restricted-banner"><Icon name="alert" size={17} />這個樓層只供職員通行。</div>}
          <div className="map-main-layout">
            <div className={plan.building ? "map-body indoors" : "map-body"}>
              {show3D
                ? <Campus3D key={plan.id} directory={campus} plan={plan} segments={mapSegments} transfer={transfer} waypoints={waypoints}
                    overviewView={overviewView} setOverviewView={setOverviewView}
                    closed={closed} start={start} destination={destination} onOrigin={selectOrigin} onPlace={selectDestination}
                    onFloor={id => {
                      if (id === "campus") openOverview();
                      else openMap(id);
                      requestAnimationFrame(() => document.getElementById("map-title")?.focus({ preventScroll: true }));
                    }} />
                : <MapView key={plan.id} plan={plan} pois={campus.pois} segments={mapSegments} transfer={transfer}
                    closed={closed} start={start} destination={destination} onBuilding={openBuilding} onPlace={selectDestination}
                    onOrigin={selectOrigin} />}
            </div>
            <FloorSelector directory={campus} selectedId={outdoorStage ? "outdoor" : plan.id} segments={route?.segments ?? []}
              start={start} destination={destination}
              onFloor={id => {
                if (id === "campus") openOverview();
                else openMap(id);
                requestAnimationFrame(() => document.getElementById("map-title")?.focus({ preventScroll: true }));
              }} />
          </div>
          <FacilityDirectory directory={campus} selectedId={outdoorStage ? "outdoor" : plan.id}
            destination={destination} onPlace={selectDestination} />
          <div className="map-meta">
            <div className="legend" aria-label="路線圖例">
              <span><span className="dot origin-dot" />起點</span>
              <span><span className="dot destination-dot" />終點</span>
              <span><span className="route-sample" />路線</span>
              <span><span className="restricted-sample" />限制通行</span>
            </div>
            <div className="room-zone-key" aria-label={visibleZones.length ? "分區圖例" : undefined}>
              {visibleZones.length ? visibleZones.map(zone =>
                <span key={zone}><span className={"swatch zone-" + zone} />{roomZones[zone]}</span>
              ) : <span>{plan.building ? "職員後勤區" : campus.buildings.length + " 座大樓 · " + (campus.maps.length - 1) + " 個樓層"}</span>}
            </div>
            {plan.building && <div className="facility-key" aria-label="設施圖例">
              <span><Icon name="lift" size={14} />升降機</span>
              <span><Icon name="stairs" size={14} />樓梯</span>
              <span><Icon name="restroom-male" size={14} />男／女洗手間</span>
              <span><Icon name="restroom" size={14} />無障礙洗手間</span>
            </div>}
          </div>
          <section className="route-panel" aria-labelledby="route-title">
          <h2 className="sr-only" id="route-title">路線指引</h2>
          <div className="route-main" aria-live="polite" aria-atomic="true">
            {status === "loading" && <p className="route-message">正在計算路線…</p>}
            {status === "error" && <div className="route-message">
              <h3>暫時無法計算路線</h3><p>院區地圖和你的選項仍可使用。</p>
              <button className="secondary" onClick={() => calculate(startId, destinationId, mode, closed)}>再試一次</button>
            </div>}
            {route?.status === "arrived" && <div className="route-message"><h3>你已到達</h3><p>起點和目的地相同。</p></div>}
            {noRoute && <div className="no-route">
              <Icon name="alert" /><h3>{mode === "wheelchair" ? "暫無可行輪椅路線" : "暫無可行路線"}</h3>
              {!!blockingNames.length && <p>{blockingNames.join("、")}暫停。</p>}
              {route.baseline_seconds !== null &&
                <p>設施正常時預估 {elapsed(route.baseline_seconds)} · {estimatedDistance(route.baseline_distance_m)}。</p>}
              <p>{help ? "可向" + help.name + "尋求協助。" : "請聯絡院方職員尋求協助。"}</p>
              {help && <button className="secondary" onClick={() => {
                setDestinationId(help.id); setQuery(help.name); void calculate(startId, help.id, mode, closed);
              }}>前往{help.name} <Icon name="arrow" size={16} /></button>}
            </div>}
            {hasRoute && <div className="route-summary">
              <div className="route-metrics">
                <div className="route-time"><span>預估用時</span><strong>{elapsed(route.seconds ?? 0)}</strong></div>
                <div className="route-distance"><span>預估距離</span><strong>{estimatedDistance(route.distance_m)}</strong></div>
              </div>
              <span className="route-mode"><Icon name={mode} size={17} />{mode === "walk" ? "步行" : "輪椅"}</span>
              {mode === "wheelchair" && route.wheelchair_accessibility?.status === "unverified" &&
                <div className="accessibility-notice" role="status">
                  <Icon name="alert" size={16} />
                  <span><strong>輪椅通行條件未核實</strong>
                    <small>有 {route.wheelchair_accessibility.unverified_steps} 個路線步驟待確認。示範資料不代表實地核實結果。</small>
                  </span>
                </div>}
              {mode === "wheelchair" && route.wheelchair_accessibility?.status === "verified" &&
                <div className="accessibility-notice" role="status">
                  <Icon name="wheelchair" size={16} />
                  <span><strong>已按虛構院區無障礙配置規劃</strong>
                    <small>路線已排除樓梯及限制通道，並優先使用升降機與無階連接。</small>
                  </span>
                </div>}
              {closed.length > 0 && <p>已按設施停用狀態重新規劃</p>}
              {closed.length > 0 && route.additional_seconds !== null &&
                <div className="detour-time" role="status">
                  <span>設施正常時 {elapsed(route.baseline_seconds ?? 0)} · {estimatedDistance(route.baseline_distance_m)}</span>
                  <strong>{routeChange(route.additional_seconds, route.additional_distance_m)}</strong>
                </div>}
            </div>}
            {!route && status === "idle" && <div className="route-empty">
              <Icon name="route" size={18} />
              <p>{plan.building ? "點選科室或櫃台設定目的地。" :
                mapView === "3d" ? "拖曳可旋轉院區，點選樓板可查看該層。" : "點選大樓查看樓層，或點選入口和車站設定起點。"}</p>
            </div>}
          </div>
          {hasRoute && <RouteGuide stages={stages} selected={stageIndex} overview={isOverview}
            destination={destination} mode={mode} getMap={getMap} onStage={openRouteStage} onOverview={openOverview} />}
          </section>
        </section>
      </div>}
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(<App />);
