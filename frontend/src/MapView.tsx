import { useState, type KeyboardEvent } from "react";
import { coreEntranceGeometries, floorLabel, type Plan, type Poi, type Room, type Segment, type TransferMarker } from "./model";

type Props = {
  plan: Plan; pois: Poi[]; segments: Segment[]; closed: string[];
  transfer?: TransferMarker;
  start?: Poi; destination?: Poi;
  onBuilding: (id: string) => void; onPlace: (poi: Poi) => void; onOrigin: (poi: Poi) => void;
};

export const roomZones = {
  clinic: "門診",
  exam: "檢查及治療",
  ward: "住院",
  service: "公共服務",
};

const floorFunctionLabels: Record<string, string> = {
  parking: "訪客停車及步行動線",
  "outpatient-services": "公眾入口及門診服務",
  outpatient: "門診診室",
  "diagnostic-imaging": "影像登記及檢查",
  "laboratory-rehabilitation": "檢驗及復康服務",
  "day-treatment": "日間治療及內視鏡",
  "inpatient-services": "住院登記及探訪服務",
  "discharge-services": "出院服務",
  "bridge-lobby": "天橋轉乘及升降機大堂",
  "inpatient-ward": "公眾探訪點及病房區",
  "staff-logistics": "職員後勤及物資收發",
  emergency: "急症入口及分流",
  "emergency-observation": "家屬接待及受限觀察區",
  "surgery-family": "家屬等候及受限手術區",
  "critical-care": "家屬接待及受限深切治療區",
  "high-dependency-ward": "家屬等候及受限病區",
};

/** 依房間類別著色，舊資料缺少類別時再按 ID 與樓棟推定。 */
export function roomZone(plan: Plan, room: Room): keyof typeof roomZones {
  if (room.category === "門診" || room.category === "診療科室") return "clinic";
  if (room.category === "住院照護") return "ward";
  if (["公共服務", "生活便利", "候診休息", "親子服務", "洗手間"].includes(room.category ?? "")) return "service";
  if (["檢查", "治療", "急症服務"].includes(room.category ?? "")) return "exam";
  // 舊樓層資料可能沒有類別，因此以房間 ID、樓棟和樓層作後備判斷。
  const id = room.id.split("-").slice(2).join("-");
  const services = ["parking", "parking-lobby", "pay", "info", "registration", "cashier",
    "pharmacy", "admission", "discharge", "bridge-lobby", "family", "nurses",
    "restroom", "restroom-male", "restroom-female"];
  if (services.includes(id)) return "service";
  if (plan.building === "B") return "ward";
  if (plan.building === "C" || ["2", "3", "6"].includes(plan.level ?? "")) return "exam";
  return "clinic";
}

/** 為地圖、圖例和導覽控制提供共用 SVG 圖標。 */
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    search: "M21 21l-5.2-5.2m2.2-4.8a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
    route: "M6 4a2 2 0 1 0 0 4m0-4a2 2 0 1 1 0 4m0 0v9a3 3 0 0 0 6 0v-4a3 3 0 0 1 6 0v3m0 0a2 2 0 1 0 0 4m0-4a2 2 0 1 1 0 4",
    swap: "M7 7h13m0 0-4-4m4 4-4 4M17 17H4m0 0 4-4m-4 4 4 4",
    arrow: "M4 12h15m-6-6 6 6-6 6",
    diagonal: "M5 19 19 5M8 5h11v11",
    layers: "m12 3 9 5-9 5-9-5 9-5Zm-9 10 9 5 9-5m-18 5 9 5 9-5",
    lift: "M4 10h16v11H4zM12 10v11M8 7V2m-2 2 2-2 2 2M16 2v5m-2-2 2 2 2-2",
    stairs: "M3 19h5v-5h5V9h5V4h3",
    walk: "M14 5a1 1 0 1 0-2 0 1 1 0 0 0 2 0Zm-2 4-3 4-3 2m6-6 3 4 3 1m-6-5-1 7-3 5m3-5 4 2v3",
    wheelchair: "M13 4a1 1 0 1 0-2 0 1 1 0 0 0 2 0Zm-1 4v7h5l3 4m-8-8h5m-8 1a5 5 0 1 0 7 6",
    entry: "M4 19h10V5H4m6 7h11m-4-4 4 4-4 4",
    bridge: "M3 17V7m18 10V7M3 9c4 7 14 7 18 0M2 17h20",
    restroom: "M5 3h5v9H5zM10 9h9v3a5 5 0 0 1-5 5h-1l-1 4H8l1-5a5 5 0 0 1-3-4m4-9h1",
    "restroom-male": "M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 6v6m0-4h-4m4 0h4m-4 0-3 9m3-9 3 9",
    "restroom-female": "M12 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 6v6m-4 0h8m-4 0-3 8m3-8 3 8",
    "patient-service": "M12 8h.01M11 12h1v4m-4 4h8a4 4 0 0 0 4-4V8a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v8a4 4 0 0 0 4 4Z",
    "wheelchair-loan": "M13 4a1 1 0 1 0-2 0 1 1 0 0 0 2 0Zm-1 4v7h5l3 4m-8-8h5m-8 1a5 5 0 1 0 7 6",
    atm: "M3 5h18v14H3zM3 10h18M7 15h4m5 0h.01",
    "convenience-store": "M3 10h18l-2-6H5l-2 6Zm2 0v10h14V10m-9 10v-6h4v6m-6-8v1m6-1v1",
    "nursing-room": "M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-6 16c0-4 2-7 6-7s6 3 6 7m-8-5 2 2 2-2",
    "family-restroom": "M7 3h3v4H7zM14 3h3v4h-3zM5 9h5v11H8v-6m6-5h5v11h-3v-6",
    "water-fountain": "M12 3c-2 3-6 7-6 11a6 6 0 0 0 12 0c0-4-4-8-6-11Zm-3 12a3 3 0 0 0 3 3",
    "waiting-area": "M6 4v9h12V4M6 13v7m12-7v7M6 17h12",
    "family-lounge": "M4 7h6v6H4zM14 7h6v6h-6zM5 13v6m4-6v6m6-6v6m4-6v6M5 17h14",
    "vending-machine": "M5 3h14v18H5zM8 6h8v7H8zM8 16h3m5 0h.01",
    cafe: "M5 8h13v8a4 4 0 0 1-4 4h-5a4 4 0 0 1-4-4V8Zm13 2h2a2 2 0 0 1 0 4h-2M8 4c1 1 1 2 0 3m5-3c1 1 1 2 0 3",
    "prayer-room": "M12 3v4m-6 1h12m-11 0 4 4h2l1-2 1 2h2l4-4m-13 4v7h12v-7",
    minus: "M5 12h14",
    plus: "M5 12h14m-7-7v14",
    reset: "M6 3H3v3m15-3h3v3M3 18v3h3m15-3v3h-3M9 12h6m-3-3v6",
    "rotate-left": "M4 9a8 8 0 1 1 1 9M4 9V4m0 5h5",
    "rotate-right": "M20 9a8 8 0 1 0-1 9m1-9V4m0 5h-5",
    alert: "M12 8v5m0 4h.01M10.3 4.8l-7 12a2 2 0 0 0 1.7 3h14a2 2 0 0 0 1.7-3l-7-12a2 2 0 0 0-3.4 0Z",
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name] ?? paths.arrow} />
  </svg>;
}

/** 繪製設施符號，並以斜線標記暫停狀態。 */
export function FacilityIcon({ kind, closed }: { kind: string; closed: boolean }) {
  return <g className="facility-icon" aria-hidden="true">
    <rect x="-12" y="-12" width="24" height="24" rx="5" />
    <g transform="translate(-10 -10)"><Icon name={kind} size={20} /></g>
    {closed && <line x1="-9" y1="9" x2="9" y2="-9" />}
  </g>;
}

/** 讓 SVG 圖形按鈕也能以 Enter 或空白鍵啟動。 */
function activate(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    action();
  }
}

function Building({ room, action }: { room: Room; action: () => void }) {
  return <g className={"building-shape clickable building-" + room.id.toLowerCase()} role="button" tabIndex={0}
    aria-label={room.id + " 座 " + room.label} onClick={action} onKeyDown={event => activate(event, action)}>
    <rect x={room.x} y={room.y} width={room.width} height={room.height} rx="3" />
    <path d={"M " + (room.x + 19) + " " + (room.y + 19) + " h 29"} className="building-hairline" />
    <text className="building-letter" x={room.x + 21} y={room.y + (room.id === "C" ? 93 : 110)}>{room.id}</text>
    <text className="building-label" x={room.x + (room.id === "C" ? 106 : 22)}
      y={room.y + (room.id === "C" ? 63 : 156)}>{room.label}</text>
  </g>;
}

type CaptionPlacement = { x: number; y: number; width: number; height: number; leaderX: number; leaderY: number };

/** 判斷兩個軸對齊的標籤框是否相交。 */
function overlaps(a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

/** 放置設施文字標籤，避開房間、圖標和已放置的標籤。 */
function placeFacilityCaptions(marks: Plan["marks"], rooms: Room[], closed: string[]) {
  const placed: { x: number; y: number; width: number; height: number }[] = [];
  const placements = new Map<string, CaptionPlacement>();
  const roomObstacles = rooms.filter(room => room.kind === "room").map(room => ({
    x: room.x - 5, y: room.y - 5, width: room.width + 10, height: room.height + 10,
  }));
  const iconObstacles = marks.map(mark => ({
    id: mark.id, x: mark.x - 14, y: mark.y - 14, width: 28, height: 28,
  }));

  // 依序嘗試圖標附近的位置，避開房間、其他圖標與已放置的標籤。
  for (const mark of marks.filter(item => !item.poi_id)) {
    const text = mark.label + (mark.facility_id && closed.includes(mark.facility_id) ? " · 暫停" : "");
    const width = Math.max(58, text.length * 13 + 16);
    const height = 23;
    const candidates = [
      { x: mark.x - width / 2, y: mark.y - 50 },
      { x: mark.x - width / 2, y: mark.y - 74 },
      { x: mark.x - width / 2, y: mark.y + 21 },
      { x: mark.x - width - 17, y: mark.y - height / 2 },
      { x: mark.x + 17, y: mark.y - height / 2 },
      { x: mark.x - width / 2, y: mark.y - 98 },
      { x: mark.x - width / 2, y: mark.y + 45 },
    ];
    const position = candidates.find(candidate => {
      const box = { ...candidate, width, height };
      if (box.x < 8 || box.x + width > 992 || box.y < 8 || box.y + height > 552) return false;
      if (roomObstacles.some(room => overlaps(box, room))) return false;
      if (placed.some(caption => overlaps(box, caption))) return false;
      return iconObstacles.every(icon => icon.id === mark.id || !overlaps(box, icon));
    }) ?? candidates[0];
    const box = { ...position, width, height };
    placed.push(box);
    placements.set(mark.id, {
      ...box,
      leaderX: Math.max(box.x, Math.min(mark.x, box.x + width)),
      leaderY: mark.y > box.y + height ? box.y + height : box.y,
    });
  }
  return placements;
}

/** 以 SVG 分層顯示樓層幾何、路線、設施與起終點。 */
export function MapView({ plan, pois, segments, transfer, closed, start, destination, onBuilding, onPlace, onOrigin }: Props) {
  const [zoom, setZoom] = useState(1);
  const outdoor = plan.id === "campus";
  const floorPois = pois.filter(poi => poi.map_id === plan.id);
  const visibleSegments = segments.filter(segment => segment.map_id === plan.id);
  const captionPlacements = placeFacilityCaptions(plan.marks, plan.rooms, closed);
  const currentPins = [
    { point: start, className: "pin-start", label: "起點" },
    { point: destination, className: "pin-end", label: "終點" },
  ].filter(({ point }) => point?.map_id === plan.id);

  // 先畫樓層幾何，再畫房間，最後疊加路線與可互動標記。
  return <div className="map-stage">
    <div className="map-scroll" data-testid="map-surface">
      <svg className={"plan-svg " + (outdoor ? "outdoor-plan" : "indoor-plan")} data-map-id={plan.id}
        viewBox={"0 0 " + plan.width + " " + plan.height}
        style={{ width: (zoom * 100) + "%" }} aria-label={plan.name + "平面圖"}>
        <defs>
          <pattern id="grid" patternUnits="userSpaceOnUse" width="25" height="25">
            <path d="M 25 0 L 0 0 0 25" className="grid-line" fill="none" />
          </pattern>
          <pattern id="restricted" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(45)">
            <rect width="10" height="10" fill="#ededf0" />
            <path d="M 0 0 V 10" stroke="#d4d4d9" strokeWidth="2" />
          </pattern>
          <marker id="route-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="2.1" markerHeight="2.1" orient="auto">
            <path d="M 0 0 L 10 5 L 0 10 L 3 5 z" className="arrow-fill" />
          </marker>
          <marker id="core-entry-arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3" markerHeight="3" orient="auto">
            <path d="M 0 0 L 10 5 L 0 10 z" className="core-entry-arrowhead" />
          </marker>
        </defs>
        <rect width={plan.width} height={plan.height} className="map-base" />
        <rect width={plan.width} height={plan.height} fill="url(#grid)" />
        {!outdoor && <>
          <g className={"floor-context floor-type-" + (plan.floor_type ?? "general")} aria-hidden="true">
            <rect x="53" y="30" width="260" height="58" rx="7" />
            <text x="69" y="54">{plan.building} 座 · {floorLabel(plan.level)}</text>
            <text x="69" y="75">{floorFunctionLabels[plan.floor_type ?? ""] ?? plan.name}</text>
          </g>
          {plan.footprint ? <polygon points={plan.footprint.map(point => point.join(",")).join(" ")} className="floor-outline" /> :
            <rect x="53" y="126" width="895" height="337" rx="5" className="floor-outline" />}
          <text x="74" y="109" className="map-sector">{plan.restricted ? "職員後勤區" :
            plan.id === "A-B1" ? "停車場行人通道" :
              plan.building === "B" ? "公共走廊及病房入口" :
                plan.building === "C" ? "公眾走廊及限制區入口" : "公共走廊及科室入口"}</text>
          {plan.corridors.map(corridor => <g key={corridor.id}>
            <rect x={corridor.x} y={corridor.y} width={corridor.width} height={corridor.height}
              className={"corridor-fill corridor corridor-" + corridor.kind} />
            {corridor.show_label !== false && ["main", "wing"].includes(corridor.kind) &&
              <text x={corridor.x + 12} y={corridor.y + corridor.height / 2 + 5} className="corridor-name">{corridor.label}</text>}
            {corridor.kind === "vehicle" && <>
              <path d={"M " + (corridor.x + 10) + " " + (corridor.y + corridor.height / 2) +
                " H " + (corridor.x + corridor.width - 10)} className="street-mark" />
              <text x={corridor.x + 8} y={corridor.y + 16} className="corridor-label">{corridor.label}</text>
            </>}
          </g>)}
          {plan.corridor_edges?.map(([x1, y1, x2, y2], index) =>
            <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} className="corridor-boundary" />)}
          {plan.alcoves.map(alcove => <rect key={alcove.id} x={alcove.x} y={alcove.y}
            width={alcove.width} height={alcove.height}
            className={"facility-alcove alcove-" + alcove.kind} />)}
          {plan.cores.map(core => {
            const entrances = coreEntranceGeometries(core);
            return <g key={core.id}
              className={"vertical-core core-" + core.kind + (!core.public ? " core-restricted" : "")}>
              <rect x={core.x} y={core.y} width={core.width} height={core.height} />
              {entrances.map((entrance, index) => <g key={core.id + "-entry-" + index}>
                <line x1={entrance.opening[0][0]} y1={entrance.opening[0][1]}
                  x2={entrance.opening[1][0]} y2={entrance.opening[1][1]} className="core-entry-gap" />
                <line x1={entrance.outside[0]} y1={entrance.outside[1]}
                  x2={entrance.inside[0]} y2={entrance.inside[1]}
                  className="core-entry-direction" markerEnd="url(#core-entry-arrowhead)" />
              </g>)}
              <title>{core.label}</title>
            </g>;
          })}
        </>}
        {outdoor && <>
          <rect x="98" y="77" width="338" height="242" rx="20" className="grounds" />
          <rect x="601" y="77" width="325" height="242" rx="20" className="grounds" />
          <rect x="605" y="388" width="328" height="146" rx="20" className="grounds" />
          <rect x="39" y="423" width="569" height="82" rx="4" className="road-shape" />
          <path d="M 46 491 H 598" className="street-mark" />
          <rect x="312" y="107" width="81" height="65" rx="2" className="roof-grid" />
          <rect x="829" y="107" width="58" height="65" rx="2" className="roof-grid" />
          <rect x="70" y="335" width="729" height="36" rx="3" className="covered-walk" />
          <text x="410" y="329" textAnchor="middle" className="map-sector">地面有蓋步道</text>
          <g className={closed.includes("public-bridge") ? "bridge-guide closed" : "bridge-guide"}>
            <path d="M 419 188 H 618" />
            <text x="519" y="169" textAnchor="middle">{closed.includes("public-bridge") ? "2F 天橋暫停" : "2F 公眾天橋"}</text>
          </g>
        </>}
        {plan.rooms.map(room => {
          if (room.kind === "building") return <Building key={room.id} room={room} action={() => onBuilding(room.id)} />;
          const poi = floorPois.find(item => item.id === room.id);
          const restroom = poi?.kind.startsWith("restroom");
          const labelLines = room.label_lines ?? [room.label];
          const longestLine = Math.max(1, ...labelLines.map(line => [...line].length));
          // 長名稱按房間寬度縮小字級，並保留最大字級限制。
          const labelFontSize = Math.min(restroom ? 12 : 14, (room.width - 12) / longestLine);
          const labelLineHeight = Math.min(16, labelFontSize + 2);
          const labelY = room.y + room.height / 2 + (restroom ? 22 : 6) -
            ((labelLines.length - 1) * labelLineHeight) / 2;
          const doors = room.doors ?? [{
            x: room.door_x ?? room.x + room.width / 2,
            y: room.door_y ?? room.y + room.height,
            side: room.door_side ?? "south",
          }];
          const action = () => { if (poi?.public) onPlace(poi); };
          return <g key={room.id} className={room.public ? "room-shape clickable zone-" + roomZone(plan, room) : "room-shape restricted"}
            role={room.public ? "button" : undefined} tabIndex={room.public ? 0 : undefined} aria-label={room.label}
            onClick={action} onKeyDown={event => activate(event, action)}>
            <rect x={room.x} y={room.y} width={room.width} height={room.height} rx="2" />
            {restroom && <g transform={"translate(" + (room.x + room.width / 2 - 12) + " " + (room.y + 9) + ")"}>
              <Icon name={poi?.kind ?? "restroom"} size={24} />
            </g>}
            <text x={room.x + room.width / 2} y={labelY} textAnchor="middle" style={{ fontSize: labelFontSize }}
              className={room.label.length > 8 || restroom ? "room-label compact" : "room-label"}>
              {labelLines.map((line, index) => <tspan key={line} x={room.x + room.width / 2}
                dy={index === 0 ? 0 : labelLineHeight}>{line}</tspan>)}
            </text>
            {doors.map((door, index) => {
              const horizontalDoor = door.side === "north" || door.side === "south";
              return <line key={room.id + "-door-" + index}
                x1={horizontalDoor ? door.x - 11 : door.x}
                x2={horizontalDoor ? door.x + 11 : door.x}
                y1={horizontalDoor ? door.y : door.y - 11}
                y2={horizontalDoor ? door.y : door.y + 11}
                className="room-door" />;
            })}
          </g>;
        })}
        {outdoor && floorPois.map(poi => {
          const action = () => { if (poi.public) onOrigin(poi); };
          const lowLabel = ["bus", "dropoff", "c-emergency-entry", "ambulance"].includes(poi.id);
          return <g key={poi.id} className={poi.public ? "outside-place clickable" : "outside-place restricted"}
            role={poi.public ? "button" : undefined} tabIndex={poi.public ? 0 : undefined} aria-label={poi.name}
            onClick={action} onKeyDown={event => activate(event, action)}>
            {poi.public && <rect x={poi.x - 13} y={poi.y - 24} width={28 + poi.name.length * 17}
              height="56" className="map-hit" />}
            <circle cx={poi.x} cy={poi.y} r="7" />
            <text x={poi.x + (poi.id === "ambulance" ? -13 : 14)}
              y={poi.y + (lowLabel ? 25 : -8)} textAnchor={poi.id === "ambulance" ? "end" : "start"}>{poi.name}</text>
          </g>;
        })}
        {visibleSegments.map(({ points }, index) => points.length > 1 && <g key={index} className="route-overlay">
          <polyline points={points.map(point => point.join(",")).join(" ")} className="route-halo" />
          <polyline points={points.map(point => point.join(",")).join(" ")} className="route-line" markerEnd="url(#route-arrow)" />
        </g>)}
        {plan.marks.map(mark => {
          const isClosed = Boolean(mark.facility_id && closed.includes(mark.facility_id));
          const poi = mark.poi_id ? floorPois.find(item => item.id === mark.poi_id) : undefined;
          const markLabel = mark.label + (isClosed ? " · 暫停" : "");
          const caption = captionPlacements.get(mark.id);
          const action = () => { if (poi?.public) onPlace(poi); };
          return <g key={mark.id} className={["map-mark", poi && "poi-mark", isClosed && "closed", !mark.public && "restricted"]
            .filter(Boolean).join(" ")}
            role={poi?.public ? "button" : undefined} tabIndex={poi?.public ? 0 : undefined}
            aria-label={poi?.name ?? mark.label} aria-pressed={poi ? destination?.id === poi.id : undefined}
            onClick={action} onKeyDown={event => activate(event, action)}>
            <title>{mark.label + (isClosed ? "暫停" : "")}</title>
            <g transform={"translate(" + mark.x + " " + mark.y + ")"}>
              <FacilityIcon kind={mark.kind} closed={isClosed} />
            </g>
            {caption && <>
              <line x1={mark.x} y1={mark.y - 14} x2={caption.leaderX} y2={caption.leaderY} className="map-mark-leader" />
              <g className="map-mark-caption" transform={"translate(" + caption.x + " " + caption.y + ")"}>
                <rect width={caption.width} height={caption.height} rx="5" />
                <text x={caption.width / 2} y="15" textAnchor="middle">{markLabel}</text>
              </g>
            </>}
          </g>;
        })}
        {transfer && <circle cx={transfer.point[0]} cy={transfer.point[1]} r="17" className="route-transfer"
          aria-hidden="true"><title>{transfer.kind === "lift" ? "轉乘升降機" : transfer.kind === "stairs" ? "轉乘樓梯" : "轉乘通道"}</title></circle>}
        {currentPins.map(({ point, className, label }) => point && (
          <g key={className} className={"map-pin " + className} transform={"translate(" + point.x + "," + point.y + ")"}>
            <circle r={point.id === start?.id && point.id === destination?.id && className === "pin-start" ? 12 : 8} />
            <title>{label + " " + point.name}</title>
            <g className="map-pin-label" transform="translate(14 -13)">
              <rect width="42" height="22" rx="5" />
              <text x="21" y="15" textAnchor="middle">{label}</text>
            </g>
          </g>
        ))}
        {!outdoor && <g className="map-scale" transform="translate(72 535)" role="img"
          aria-label="圖面比例尺，0 至 200 圖面單位">
          <rect x="-9" y="-27" width="236" height="48" rx="4" className="map-scale-background" />
          <text x="0" y="-13" className="map-scale-title">圖面比例尺</text>
          <rect x="0" y="-2" width="100" height="5" className="map-scale-dark" />
          <rect x="100" y="-2" width="100" height="5" className="map-scale-light" />
          <path d="M0 -4V5 M100 -4V5 M200 -4V5" className="map-scale-ticks" />
          <text x="0" y="15">0</text>
          <text x="200" y="15" textAnchor="end">200 圖面單位</text>
        </g>}
        <g transform="translate(940 49)" className="map-reference" aria-hidden="true">
          <path d="M 0 24 V 0 L -6 9 M 0 0 6 9" />
          <text x="0" y="-10" textAnchor="middle">北</text>
        </g>
      </svg>
    </div>
    <div className="zoom" aria-label="地圖縮放">
      <button type="button" aria-label="放大" onClick={() => setZoom(Math.min(2, zoom + .25))} disabled={zoom >= 2}><Icon name="plus" size={15} /></button>
      <button type="button" aria-label="縮小" onClick={() => setZoom(Math.max(1, zoom - .25))} disabled={zoom <= 1}><Icon name="minus" size={15} /></button>
      <button type="button" aria-label="重設地圖大小" onClick={() => setZoom(1)}><Icon name="reset" size={15} /></button>
    </div>
  </div>;
}
