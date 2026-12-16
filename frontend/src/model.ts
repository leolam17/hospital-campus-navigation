/** 前端共用的院區資料、樓層幾何與路線回應型別。 */
export type Point = [number, number];
export type Mode = "walk" | "wheelchair";
export type WheelchairStatus = "verified" | "blocked" | "unknown";
export type PoiCategory = "診療科室" | "門診" | "檢查" | "治療" | "住院照護" | "急症服務" |
  "公共服務" | "生活便利" | "候診休息" | "親子服務" | "洗手間";
export type Room = {
  id: string; label: string; x: number; y: number; width: number; height: number;
  public: boolean; kind: "building" | "room"; category?: PoiCategory; door_x?: number; door_y?: number;
  door_side?: "north" | "east" | "south" | "west"; corridor_id?: string; label_lines?: string[];
  doors?: { x: number; y: number; side: "north" | "east" | "south" | "west"; corridor_id?: string }[];
};
/** 保留資料指定的換行，並按顯示寬度切分過長名稱。 */
export function roomDisplayLines(room: Pick<Room, "label" | "label_lines">, maxCharacters = Infinity) {
  const labelLines = room.label_lines?.filter(Boolean);
  const lines = labelLines?.length ? labelLines : [room.label];
  if (!Number.isFinite(maxCharacters)) return lines;

  const limit = Math.max(1, Math.floor(maxCharacters));
  return lines.flatMap(line => {
    // 按 Unicode code point 迭代，避免換行時拆開代理對。
    const characters = Array.from(line);
    const wrapped: string[] = [];
    for (let index = 0; index < characters.length; index += limit) {
      wrapped.push(characters.slice(index, index + limit).join(""));
    }
    return wrapped;
  });
}

const ICON_ONLY_3D_MARK_KINDS = new Set([
  "water-fountain", "vending-machine", "patient-service", "wheelchair-loan", "atm",
]);
/** 判斷低優先級設施是否只以圖標顯示在 3D 樓層圖。 */
export function isIconOnly3DMark(kind: string) {
  return ICON_ONLY_3D_MARK_KINDS.has(kind);
}
export type Core = {
  id: string; label: string; kind: string; x: number; y: number; width: number; height: number; public: boolean;
  entrance_x?: number; entrance_y?: number; entrance_side?: "north" | "east" | "south" | "west";
  entrances?: { x: number; y: number; side: "north" | "east" | "south" | "west" }[];
};
export type CoreEntrance = { opening: [Point, Point]; outside: Point; inside: Point };
/** 根據入口所在牆面計算牆縫、外側位置和進入方向。 */
export function coreEntranceGeometry(core: Core): CoreEntrance | undefined {
  const { entrance_x: x, entrance_y: y, entrance_side: side } = core;
  if (x === undefined || y === undefined || !side) return undefined;
  switch (side) {
    case "north": return { opening: [[x - 10, y], [x + 10, y]], outside: [x, y - 10], inside: [x, y + 12] };
    case "east": return { opening: [[x, y - 10], [x, y + 10]], outside: [x + 10, y], inside: [x - 12, y] };
    case "south": return { opening: [[x - 10, y], [x + 10, y]], outside: [x, y + 10], inside: [x, y - 12] };
    case "west": return { opening: [[x, y - 10], [x, y + 10]], outside: [x - 10, y], inside: [x + 12, y] };
  }
}
/** 同時支援多門核心區與只設定一個入口的舊資料。 */
export function coreEntranceGeometries(core: Core): CoreEntrance[] {
  const entrances = core.entrances ?? (
    core.entrance_x !== undefined && core.entrance_y !== undefined && core.entrance_side
      ? [{ x: core.entrance_x, y: core.entrance_y, side: core.entrance_side }]
      : []
  );
  return entrances.flatMap(entrance => {
    const geometry = coreEntranceGeometry({
      ...core, entrance_x: entrance.x, entrance_y: entrance.y, entrance_side: entrance.side,
    });
    return geometry ? [geometry] : [];
  });
}
export type Mark = {
  id: string; label: string; kind: string; x: number; y: number;
  facility_id: string | null; public: boolean; poi_id?: string;
};
export type Plan = {
  id: string; building: string | null; level: string | null; name: string;
  floor_type?: string;
  restricted: boolean; width: number; height: number;
  footprint?: Point[];
  rooms: Room[];
  corridor_edges?: [number, number, number, number][];
  corridors: { id: string; label: string; x: number; y: number; width: number; height: number; kind: string; public: boolean; show_label?: boolean }[];
  cores: Core[];
  alcoves: { id: string; kind: string; x: number; y: number; width: number; height: number; public: boolean }[];
  marks: Mark[]; paths: { points: Point[]; public: boolean }[];
};
export type Poi = {
  id: string; name: string; aliases: string[]; map_id: string;
  x: number; y: number; public: boolean; start: boolean; kind: string;
  category: PoiCategory; origin_category: "交通與入口" | "停車場" | "院內服務";
};
export type Directory = {
  buildings: { id: string; name: string }[];
  maps: Plan[]; pois: Poi[];
  facilities: { id: string; name: string; toggle?: boolean }[];
};
export type PoiFloorGroup = { id: string; label: string; places: Poi[] };
export type PoiBuildingGroup = { id: string; label: string; floors: PoiFloorGroup[] };

/** 依院區地圖順序，把地點整理成院區、大樓和樓層群組。 */
export function groupPoisByLocation(places: Poi[], directory: Directory): PoiBuildingGroup[] {
  const placesByMap = new Map<string, Poi[]>();
  for (const poi of places) {
    const mapPlaces = placesByMap.get(poi.map_id) ?? [];
    mapPlaces.push(poi);
    placesByMap.set(poi.map_id, mapPlaces);
  }

  const groupsByBuilding = new Map<string, PoiBuildingGroup>();
  const groups: PoiBuildingGroup[] = [];
  for (const plan of directory.maps) {
    const floorPlaces = placesByMap.get(plan.id);
    if (!floorPlaces?.length) continue;

    const buildingId = plan.building ?? "campus";
    let group = groupsByBuilding.get(buildingId);
    if (!group) {
      const building = directory.buildings.find(item => item.id === buildingId);
      group = {
        id: buildingId,
        label: plan.building ? `${plan.building} 座 · ${building?.name ?? "大樓"}` : "院區及交通",
        floors: [],
      };
      groupsByBuilding.set(buildingId, group);
      groups.push(group);
    }

    group.floors.push({
      id: plan.id,
      label: plan.building ? floorLabel(plan.level) ?? "院區位置" : "院區入口",
      places: floorPlaces,
    });
  }
  return groups;
}
export type Step = {
  instruction: string; kind: string; facility_id: string | null;
  from_map: string; to_map: string; seconds: number; distance_m: number;
  wheelchair_status: WheelchairStatus;
};
export type Segment = { map_id: string; points: Point[] };
export type TransferMarker = { kind: string; point: Point };
export type RouteWaypoint = {
  kind: string; label: string; from: Segment; to: Segment;
};
export type Route = {
  status: "ok" | "arrived" | "no_route"; seconds: number | null; distance_m: number | null;
  start_map: string; destination_map: string;
  wheelchair_accessibility?: {
    status: "verified" | "unverified" | "not_checked";
    unverified_steps: number;
  };
  baseline_seconds: number | null; baseline_distance_m: number | null;
  additional_seconds: number | null; additional_distance_m: number | null;
  segments: Segment[]; steps: Step[];
  blocking_facility_ids?: string[]; help_id?: string | null;
};
/** 將純數字樓層代碼轉成訪客看到的樓層標籤。 */
export const floorLabel = (level: string | null) =>
  level && /^\d+$/.test(level) ? level + "F" : level;
/** 為室外地圖或建築樓層產生統一顯示名稱。 */
export const mapLabel = (plan?: Plan) =>
  plan?.building ? plan.building + " 座 " + floorLabel(plan.level) : "室外院區";
