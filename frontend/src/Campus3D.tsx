import { useLayoutEffect, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction } from "react";
import { Icon, roomZone } from "./MapView";
import { coreEntranceGeometries, isIconOnly3DMark, mapLabel, roomDisplayLines, type Directory, type Mark, type Plan, type Poi, type Point, type Room, type RouteWaypoint, type Segment, type TransferMarker } from "./model";

type Vertex = [number, number, number];
type View = { angle: number; tilt: number; zoom: number };

type SceneProps = {
  directory: Directory;
  plan: Plan;
  segments: Segment[];
  transfer?: TransferMarker;
  waypoints: RouteWaypoint[];
  closed: string[];
  start?: Poi;
  destination?: Poi;
  overviewView: View;
  setOverviewView: Dispatch<SetStateAction<View>>;
  onFloor: (id: string) => void;
  onOrigin: (poi: Poi) => void;
  onPlace: (poi: Poi) => void;
};

export const INITIAL_OVERVIEW = { angle: -0.34, tilt: 0.45, zoom: 1 };
const FLOOR_VIEW = { angle: -0.12, tilt: Math.PI / 3 };
const FLOOR_GAP = 54;
const SLAB_THICKNESS = 9;
const OVERVIEW_BUILDING_HEIGHT = 18;
const ROOM_WALL_HEIGHT = 22;

/** 將地下層、地面層與數字樓層轉成 3D 高度。 */
function height(level: string | null) {
  if (level === "B1") return -FLOOR_GAP;
  if (level && level !== "G") return Number(level) * FLOOR_GAP;
  return 0;
}

function rect(x: number, y: number, width: number, depth: number, z: number): Vertex[] {
  return [[x, y, z], [x + width, y, z], [x + width, y + depth, z], [x, y + depth, z]];
}

function insetRoom(room: Room, inset: number): Room {
  const x = room.x + inset;
  const y = room.y + inset;
  return { ...room, x, y, width: Math.max(1, room.width - inset * 2), height: Math.max(1, room.height - inset * 2) };
}

function world(footprints: Map<string, Room>, floor: Plan, [x, y]: Point, raised = 0): Vertex {
  const building = floor.building ? footprints.get(floor.building) : undefined;
  if (!building) return [x, y, raised];
  // 將樓層圖範圍映射到院區總覽使用的建築底面。
  return [
    building.x + (x - 53) / 895 * building.width,
    building.y + (y - 126) / 337 * building.height,
    height(floor.level) + raised,
  ];
}

/** 以共用樓層幾何繪製院區總覽或選定樓層的 3D 圖。 */
export function Campus3D({
  directory, plan, segments, transfer, waypoints, closed, start, destination, overviewView, setOverviewView, onFloor, onOrigin, onPlace,
}: SceneProps) {
  const [floorZoom, setFloorZoom] = useState(1);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [facilityId, setFacilityId] = useState<string>();
  const activeFacilityButton = useRef<HTMLButtonElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; angle: number; tilt: number }>();
  const campus = directory.maps.find(floor => floor.id === "campus")!;
  const footprints = new Map(campus.rooms.map(building => [building.id, building]));
  const selectedBuilding = plan.building ? footprints.get(plan.building) : undefined;
  const view = selectedBuilding ? { ...FLOOR_VIEW, zoom: floorZoom } : overviewView;
  const plans = new Map(directory.maps.map(floor => [floor.id, floor]));
  const cos = Math.cos(view.angle);
  const sin = Math.sin(view.angle);
  const sinTilt = Math.sin(view.tilt);
  const cosTilt = Math.cos(view.tilt);
  const northRotation = Math.atan2(sin, cos * sinTilt) * 180 / Math.PI;
  // 平面旋轉後將深度投影到垂直軸，再依樓層高度調整位置。
  const depth = ([x, y]: Vertex) => x * sin + y * cos;
  const project = ([x, y, z]: Vertex): Point => [x * cos - y * sin, depth([x, y, z]) * sinTilt - z * cosTilt];
  const points = (vertices: Vertex[]) => vertices.map(vertex => project(vertex).join(",")).join(" ");
  const floorRect = (floor: Plan, x: number, y: number, width: number, depth: number, raised: number) =>
    points(rect(x, y, width, depth, raised).map(([x, y, z]) => world(footprints, floor, [x, y], z)));
  const corridorOutlines = (floor: Plan, raised: number) => floor.corridor_edges?.map(
    ([x1, y1, x2, y2], index) => <polyline key={floor.id + "-corridor-edge-" + index}
      points={points([
        world(footprints, floor, [x1, y1], raised),
        world(footprints, floor, [x2, y2], raised),
      ])} className="scene-corridor-edge" />,
  );
  const coreEntrances = (floor: Plan, raised: number) => floor.cores.flatMap(core => {
    const projectPoints = (coordinates: Point[]) => points(
      coordinates.map(point => world(footprints, floor, point, raised)),
    );
    return coreEntranceGeometries(core).map((entrance, index) => <g
      key={core.id + "-entry-" + index} className="scene-core-entry">
      <polyline points={projectPoints(entrance.opening)} className="scene-core-entry-gap" />
      <polyline points={projectPoints([entrance.outside, entrance.inside])}
        className="scene-core-entry-direction" markerEnd="url(#scene-core-entry-arrowhead)" />
    </g>);
  });

  const sceneWorld = (floor: Plan, point: Point, raised = 0): Vertex => {
    const [x, y, z] = world(footprints, floor, point, raised);
    return [x, y, selectedBuilding || !floor.building ? z : OVERVIEW_BUILDING_HEIGHT + raised];
  };

  const floorRoomPrism = (floor: Plan, room: Room, base: number, top: number) => {
    const topCorners = rect(room.x, room.y, room.width, room.height, top)
      .map(([x, y, z]) => world(footprints, floor, [x, y], z));
    const bottomCorners = rect(room.x, room.y, room.width, room.height, base)
      .map(([x, y, z]) => world(footprints, floor, [x, y], z));
    const wallSides = ["north", "east", "south", "west"] as const;
    const interpolate = (start: Vertex, end: Vertex, ratio: number): Vertex => [
      start[0] + (end[0] - start[0]) * ratio,
      start[1] + (end[1] - start[1]) * ratio,
      start[2] + (end[2] - start[2]) * ratio,
    ];
    const walls = topCorners.flatMap((corner, index) => {
      const nextIndex = (index + 1) % topCorners.length;
      const side = wallSides[index];
      const sideDoors = room.doors?.filter(door => door.side === side) ?? [];
      const edgeLength = index % 2 === 0 ? room.width : room.height;
      let intervals: [number, number][] = [[0, 1]];
      // 依門的位置切開牆面，讓 3D 房間入口保持可見。
      for (const door of sideDoors) {
        const position = index === 0 ? door.x - room.x : index === 1 ? door.y - room.y :
          index === 2 ? room.x + room.width - door.x : room.y + room.height - door.y;
        const gapStart = Math.max(0, position / edgeLength - 11 / edgeLength);
        const gapEnd = Math.min(1, position / edgeLength + 11 / edgeLength);
        intervals = intervals.flatMap(([start, end]) => [
          [start, Math.min(end, gapStart)], [Math.max(start, gapEnd), end],
        ].filter(([from, to]) => from < to) as [number, number][]);
      }
      return intervals.map(([start, end]) => points([
        interpolate(corner, topCorners[nextIndex], start),
        interpolate(corner, topCorners[nextIndex], end),
        interpolate(bottomCorners[index], bottomCorners[nextIndex], end),
        interpolate(bottomCorners[index], bottomCorners[nextIndex], start),
      ]));
    });
    return {
      top: points(topCorners),
      walls,
    };
  };

  const floorRoomPolygons = (floor: Plan, raised = 2) => floor.rooms
    .filter(room => room.kind === "room")
    .map(room => {
      const visibleRoom = insetRoom(room, 4);
      const poi = directory.pois.find(item => item.id === room.id);
      return {
        room,
        poi,
        points: floorRect(floor, visibleRoom.x, visibleRoom.y, visibleRoom.width, visibleRoom.height, raised),
      };
    });

  // 依投影深度由後向前繪製，讓前方建築覆蓋後方建築。
  const towers = selectedBuilding ? [selectedBuilding] : [...footprints.values()].sort((a, b) =>
    depth([a.x + a.width / 2, a.y + a.height / 2, 0]) -
    depth([b.x + b.width / 2, b.y + b.height / 2, 0])
  );
  // 總覽以 G 樓代表大樓，缺少 G 樓時選首個非限制樓層。
  const overviewPlans = new Map(towers.map(tower => {
    const floors = directory.maps.filter(floor => floor.building === tower.id);
    return [tower.id, floors.find(floor => floor.level === "G") ?? floors.find(floor => !floor.restricted) ?? floors[0]] as const;
  }));
  const involved = new Set(segments.map(segment => segment.map_id));
  // 把每層的路線放到場景高度，並在相鄰樓層段之間補上轉乘連線。
  const paths = segments.flatMap((segment, index) => {
    if (selectedBuilding && segment.map_id !== plan.id) return [];
    const floor = plans.get(segment.map_id);
    if (!floor || !segment.points.length) return [];
    const vertices = segment.points.map(point => {
      const [x, y] = world(footprints, floor, point, 5);
      return [x, y, selectedBuilding ? height(floor.level) + 5 : (floor.building ? OVERVIEW_BUILDING_HEIGHT + 5 : 5)] as Vertex;
    });
    const result = [{ id: index + "-floor", kind: floor.building ? "floor-route" : "ground-route", vertices }];
    const next = segments[index + 1];
    const nextFloor = next && plans.get(next.map_id);
    if (!selectedBuilding && nextFloor && next.points.length) {
      const kind = !floor.building || !nextFloor.building ? "entrance-link" :
        floor.building === nextFloor.building ? "vertical-link" : "bridge-link";
      result.push({
        id: index + "-link", kind,
        vertices: [vertices[vertices.length - 1], (() => {
          const [x, y] = world(footprints, nextFloor, next.points[0], 5);
          return [x, y, nextFloor.building ? OVERVIEW_BUILDING_HEIGHT + 5 : 5] as Vertex;
        })()],
      });
    }
    return result;
  });

  const selectedHeight = height(plan.level);
  // 樓層視窗範圍要涵蓋牆頂，避免房間高牆超出 SVG 裁切區。
  const roomTopBounds = selectedBuilding ? plan.rooms
    .filter(room => room.kind === "room")
    .flatMap(room => rect(room.x, room.y, room.width, room.height, ROOM_WALL_HEIGHT)
      .map(([x, y, z]) => world(footprints, plan, [x, y], z))) : [];
  const bounds = (selectedBuilding ? [
    ...rect(selectedBuilding.x, selectedBuilding.y, selectedBuilding.width, selectedBuilding.height, selectedHeight),
    ...rect(selectedBuilding.x, selectedBuilding.y, selectedBuilding.width, selectedBuilding.height, selectedHeight - SLAB_THICKNESS),
    ...roomTopBounds,
  ] : [
    ...rect(22, 32, 948, 505, 0),
    ...towers.flatMap(tower => {
      return [
        ...rect(tower.x, tower.y, tower.width, tower.height, 0),
        ...rect(tower.x, tower.y, tower.width, tower.height, OVERVIEW_BUILDING_HEIGHT + 10),
      ];
    }),
    ...rect(115, 94, 304, 208, -FLOOR_GAP),
  ]).map(project);
  const xs = bounds.map(point => point[0]);
  const ys = bounds.map(point => point[1]);
  const width = (Math.max(...xs) - Math.min(...xs) + (selectedBuilding ? 40 : 100)) / view.zoom;
  const depthOnPage = (Math.max(...ys) - Math.min(...ys) + (selectedBuilding ? 48 : 65)) / view.zoom;
  const left = (Math.min(...xs) + Math.max(...xs) - width) / 2;
  const top = (Math.min(...ys) + Math.max(...ys) - depthOnPage) / 2;

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // 容器尺寸改變時重新量度，才能把 HTML 設施標記對齊 SVG 投影。
    const measure = () => setViewport({ width: svg.clientWidth, height: svg.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [selectedBuilding]);

  // 將投影後的 SVG 座標換算成 CSS 像素，讓 HTML 標示與地圖對齊。
  const pixelsPerUnit = Math.min(viewport.width / width, viewport.height / depthOnPage);
  function screenVertex(vertex: Vertex): Point {
    const [x, y] = project(vertex);
    return [
      (x - left - width / 2) * pixelsPerUnit + viewport.width / 2,
      (y - top - depthOnPage / 2) * pixelsPerUnit + viewport.height / 2,
    ];
  }
  function screenPoint(point: Point, raised: number): Point {
    return screenVertex(world(footprints, plan, point, raised));
  }

  const campusPlaces = (() => {
    const placed: { x: number; y: number; width: number; height: number }[] = [];
    return directory.pois.filter(poi => poi.map_id === campus.id && poi.public).flatMap(poi => {
      const [anchorX, anchorY] = screenVertex([poi.x, poi.y, 5]);
      if (anchorX < -40 || anchorX > viewport.width + 40 || anchorY < -35 || anchorY > viewport.height + 35) return [];
      const showLabel = poi.id === start?.id || poi.id === destination?.id;
      const width = showLabel ? Math.min(196, 38 + [...poi.name].length * 11) : 34;
      const height = 34;
      // 院區總覽預設只放小圖標；起點和終點才需要常駐文字。
      const candidates = showLabel ? [
        { x: anchorX, y: anchorY - 42 },
        { x: anchorX + width / 2 + 10, y: anchorY },
        { x: anchorX - width / 2 - 10, y: anchorY },
        { x: anchorX, y: anchorY + 42 },
        { x: anchorX, y: anchorY },
      ] : [{ x: anchorX, y: anchorY }];
      // 標籤需留在視窗內，並避開先前放置的標籤。
      const position = candidates.find(candidate => {
        const box = { x: candidate.x - width / 2, y: candidate.y - height / 2, width, height };
        return box.x >= 4 && box.x + width <= viewport.width - 4 &&
          box.y >= 4 && box.y + height <= viewport.height - 4 &&
          placed.every(other => box.x + width + 5 < other.x || other.x + other.width + 5 < box.x ||
            box.y + height + 5 < other.y || other.y + other.height + 5 < box.y);
      }) ?? { x: anchorX, y: anchorY };
      placed.push({ x: position.x - width / 2, y: position.y - height / 2, width, height });
      return [{ poi, x: position.x, y: position.y, showLabel }];
    });
  })();
  const waypointLabels: { x: number; y: number; width: number; height: number }[] = [
    ...campusPlaces.filter(place => place.showLabel).map(({ x, y, poi }) => ({
      x: x - Math.min(196, 38 + [...poi.name].length * 11) / 2,
      y: y - 17,
      width: Math.min(196, 38 + [...poi.name].length * 11),
      height: 34,
    })),
    ...[start, destination].flatMap((poi, index) => {
      const floor = poi && plans.get(poi.map_id);
      if (!floor || !poi || !waypoints.length) return [];
      const [x, y] = screenVertex(sceneWorld(floor, [poi.x, poi.y], 6));
      const width = Math.min(220, (poi.name.length + 4) * 13 * pixelsPerUnit + 8);
      return [{ x: index === 0 ? x - width : x, y: y - 14, width, height: 28 }];
    }),
  ];
  const visibleWaypoints = waypoints.flatMap(({ label, kind, from, to }, waypointIndex) => {
    const fromPlan = plans.get(from.map_id);
    const toPlan = plans.get(to.map_id);
    const fromPoint = from.points.at(-1);
    const toPoint = to.points[0];
    if (!fromPlan || !toPlan || !fromPoint || !toPoint || !pixelsPerUnit) return [];
    const [x1, y1] = screenVertex(sceneWorld(fromPlan, fromPoint, 5));
    const [x2, y2] = screenVertex(sceneWorld(toPlan, toPoint, 5));
    const x = !fromPlan.building ? x1 : !toPlan.building ? x2 : (x1 + x2) / 2;
    const y = !fromPlan.building ? y1 : !toPlan.building ? y2 : (y1 + y2) / 2;
    if (x < 0 || x > viewport.width || y < 0 || y > viewport.height) return [];
    const showLabel = waypointIndex === 0;
    const labelWidth = showLabel ? Math.min(176, label.length * 9 + 30, viewport.width - 16) : 28;
    // 先嘗試轉乘標記周圍的其他位置，無合適位置時使用第一個候選點。
    const candidates = [
      ...(showLabel ? [[x + 17, y], [x, y - 38], [x, y + 38],
      [x - labelWidth - 17, y], [x + labelWidth / 2 + 12, y - 34],
      [x - labelWidth / 2 - 12, y + 34], [x, y - 72], [x, y + 72]] : [[x, y]])
    ].map(([centerX, centerY]) => ({
      x: Math.max(8, Math.min(centerX - labelWidth / 2, viewport.width - labelWidth - 8)),
      y: Math.max(18, Math.min(centerY, viewport.height - 18)),
    }));
    const candidate = candidates.find(position => waypointLabels.every(other =>
      position.x + labelWidth + 5 < other.x || other.x + other.width + 5 < position.x ||
      position.y + 16 + 5 < other.y || other.y + other.height + 5 < position.y));
    const left = candidate?.x ?? candidates[0].x;
    const top = candidate?.y ?? candidates[0].y;
    waypointLabels.push({ x: left, y: top - 16, width: labelWidth, height: 32 });
    return [{ x, y, left, top, labelWidth, label, kind, showLabel }];
  });

  const facilityMarks = plan.marks.filter(mark => mark.kind === "lift" || mark.kind === "stairs");
  const transferFacility = transfer && facilityMarks.find(mark => mark.kind === transfer.kind &&
    mark.x === transfer.point[0] && mark.y === transfer.point[1]);
  const transferPosition = transfer && screenPoint(transfer.point, 4);
  const selectedFacility = facilityMarks.find(mark => mark.id === facilityId);
  const facilityName = (mark: Mark) => directory.facilities.find(item => item.id === mark.facility_id)?.name ?? mark.label;
  const facilityClosed = (mark: Mark) => mark.facility_id !== null && closed.includes(mark.facility_id);

  function beginDrag(event: PointerEvent<SVGSVGElement>) {
    // 保留可點選房間與樓板的操作，只有空白區域可拖曳旋轉。
    if (event.button !== 0 || (event.target as Element).closest("[data-select]")) return;
    drag.current = { x: event.clientX, y: event.clientY, angle: view.angle, tilt: view.tilt };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function rotate(event: PointerEvent<SVGSVGElement>) {
    const origin = drag.current;
    if (!origin) return;
    setOverviewView(previous => ({
      ...previous, angle: origin.angle + (event.clientX - origin.x) * 0.007,
      tilt: Math.max(0.3, Math.min(1, origin.tilt + (event.clientY - origin.y) * 0.004)),
    }));
  }

  function changeAngle(delta: number) {
    setOverviewView(previous => ({ ...previous, angle: previous.angle + delta }));
  }

  function changeZoom(delta: number) {
    // 樓層與院區總覽各自保存縮放倍率，切換視圖時互不覆蓋。
    const nextZoom = (zoom: number) => Math.max(0.8, Math.min(1.65, zoom + delta));
    if (selectedBuilding) setFloorZoom(nextZoom);
    else setOverviewView(previous => ({ ...previous, zoom: nextZoom(previous.zoom) }));
  }

  const bridge = (a: string, b: string, facility: string) => {
    const from = plans.get(a);
    const to = plans.get(b);
    const start = from?.marks.find(mark => mark.facility_id === facility);
    const end = to?.marks.find(mark => mark.facility_id === facility);
    if (!from || !to || !start || !end) return null;
    const vertices = [sceneWorld(from, [start.x, start.y], 3), sceneWorld(to, [end.x, end.y], 3)];
    const [ax, ay] = project(vertices[0]);
    const [bx, by] = project(vertices[1]);
    const stopped = closed.includes(facility);
    return <g className={stopped ? "scene-bridge stopped" : "scene-bridge"}>
      <polyline points={points(vertices)} />
      <text x={(ax + bx) / 2} y={(ay + by) / 2 - 13}>{stopped ? "2F 天橋停用" : "2F 公眾天橋"}</text>
    </g>;
  };

  return <><div className={"map-stage scene-stage" + (selectedBuilding ? " scene-floor" : "")} data-testid="campus-3d">
    <div className="map-scroll scene-scroll" data-testid="map-surface">
      <svg ref={svgRef} viewBox={[left, top, width, depthOnPage].join(" ")}
        aria-label={selectedBuilding ? mapLabel(plan) + " 三維樓層圖" : "可旋轉的醫院院區三維視圖"}
        className="scene-svg"
        onPointerDown={selectedBuilding ? undefined : beginDrag} onPointerMove={selectedBuilding ? undefined : rotate}
        onPointerUp={() => { drag.current = undefined; }}
        onPointerCancel={() => { drag.current = undefined; }}
        onLostPointerCapture={() => { drag.current = undefined; }}>
        <defs>
          <pattern id="scene-restricted" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#e7e0ed" />
            <path d="M 0 0 V 8" stroke="#c4b9ce" strokeWidth="2" />
          </pattern>
          <marker id="scene-core-entry-arrowhead" viewBox="0 0 10 10" refX="8" refY="5"
            markerWidth="3" markerHeight="3" orient="auto">
            <path d="M 0 0 L 10 5 L 0 10 z" className="scene-core-entry-arrowhead" />
          </marker>
        </defs>
        {!selectedBuilding && <>
          <polygon points={points(rect(22, 32, 948, 505, -4))} className="scene-ground" />
          <polygon points={points(rect(36, 407, 570, 93, -2))} className="scene-road scene-road-main" />
          <polygon points={points(rect(575, 73, 365, 34, -2))} className="scene-road scene-road-north" />
          <polygon points={points(rect(575, 347, 365, 31, -2))} className="scene-road scene-road-east" />
          <polyline points={points([[48, 454, 0], [593, 454, 0]] as Vertex[])} className="scene-road-mark" />
          {campus.paths.map((path, index) => <g key={index}>
            <polyline points={points(path.points.map(([x, y]) => [x, y, 0]))} className="scene-footway-shadow" />
            <polyline points={points(path.points.map(([x, y]) => [x, y, 1]))} className="scene-footway" />
          </g>)}
          <polygon points={points(rect(92, 76, 343, 245, -1))} className="scene-forecourt scene-forecourt-a" />
          <polygon points={points(rect(600, 76, 323, 245, -1))} className="scene-forecourt scene-forecourt-b" />
          <polygon points={points(rect(603, 386, 330, 148, -1))} className="scene-forecourt scene-forecourt-c" />
        </>}
        {towers.map(tower => {
          const towerFloors = directory.maps.filter(floor => floor.building === tower.id);
          const floor = selectedBuilding ? plan : overviewPlans.get(tower.id);
          if (!floor) return null;
          const hasRoute = towerFloors.some(item => involved.has(item.id));
          const topZ = selectedBuilding ? height(floor.level) : OVERVIEW_BUILDING_HEIGHT;
          const slabDepth = selectedBuilding ? SLAB_THICKNESS : OVERVIEW_BUILDING_HEIGHT;
          const corners = rect(tower.x, tower.y, tower.width, tower.height, topZ);
          const lowered = corners.map(([x, y, z]): Vertex => [x, y, z - slabDepth]);
          const front = cos >= 0 ? [2, 3] : [0, 1];
          const side = sin >= 0 ? [1, 2] : [3, 0];
          const [labelX, baseLabelY] = project([tower.x + tower.width / 2, tower.y + tower.height / 2, topZ + 31]);
          const labelY = baseLabelY + (tower.id === "C" ? 24 : 0);
          const active = Boolean(selectedBuilding);
          const onRoute = involved.has(floor.id) || hasRoute;
          return <g key={tower.id} className={"scene-tower tower-" + tower.id.toLowerCase()
            + (!selectedBuilding && segments.length && !hasRoute ? " context-tower" : "")}>
            <g className={["floor-slab", active && "current", onRoute && "on-route",
              floor.restricted && "limited"].filter(Boolean).join(" ")}>
              <g className="slab-surface" data-select={active ? undefined : ""}
                onClick={active ? undefined : () => onFloor(floor.id)}>
                {!active && <title>{mapLabel(floor)}</title>}
                {[front, side].map(([a, b], index) =>
                  <polygon key={index} points={points([corners[a], corners[b], lowered[b], lowered[a]])} className={"slab-wall wall-" + index} />
                )}
                <polygon points={points(corners)} className="slab-top" />
              </g>
              {!selectedBuilding && <g className="scene-floor-detail" aria-hidden="true">
                {floor.corridors.map(({ x, y, width, height, kind }, index) =>
                  <polygon key={index} points={floorRect(floor, x, y, width, height, OVERVIEW_BUILDING_HEIGHT + 1)}
                    className={"scene-corridor corridor-" + kind} />)}
                {corridorOutlines(floor, OVERVIEW_BUILDING_HEIGHT + 1.4)}
                {floor.alcoves.map(alcove => <polygon key={alcove.id}
                  points={floorRect(floor, alcove.x, alcove.y, alcove.width, alcove.height, OVERVIEW_BUILDING_HEIGHT + 1.5)}
                  className="scene-alcove" />)}
                {floor.cores.map(core => <polygon key={core.id}
                  points={floorRect(floor, core.x, core.y, core.width, core.height, OVERVIEW_BUILDING_HEIGHT + 2)}
                  className={"scene-core core-" + core.kind + (!core.public ? " core-restricted" : "")}
                  aria-label={core.label} />)}
                {coreEntrances(floor, OVERVIEW_BUILDING_HEIGHT + 2.2)}
                {floorRoomPolygons(floor, OVERVIEW_BUILDING_HEIGHT + 2).map(({ room, poi, points: roomPoints }) =>
                  <polygon key={room.id} points={roomPoints}
                    className={"scene-room-overview " + (room.public ? "zone-" + roomZone(floor, room) : "limited")}
                    aria-label={poi?.public ? room.label : undefined} />)}
              </g>}
              {active && <>
                {floor.corridors.map(({ x, y, width, height, kind }, index) =>
                  <polygon key={index} points={floorRect(floor, x, y, width, height, 2)}
                    className={"scene-corridor corridor-" + kind} />
                )}
                {corridorOutlines(floor, 2.25)}
                {floor.alcoves.map(alcove => <polygon key={alcove.id}
                  points={floorRect(floor, alcove.x, alcove.y, alcove.width, alcove.height, 2)}
                  className="scene-alcove" />)}
                {floor.cores.map(core => <polygon key={core.id}
                  points={floorRect(floor, core.x, core.y, core.width, core.height, 2)}
                  className={"scene-core core-" + core.kind + (!core.public ? " core-restricted" : "")}
                  aria-label={core.label} />)}
                {coreEntrances(floor, 2.2)}
                {floor.rooms.filter(room => room.kind === "room").map(room => {
                  const poi = directory.pois.find(item => item.id === room.id && item.public);
                  const prism = floorRoomPrism(floor, room, 3, ROOM_WALL_HEIGHT);
                  const corners = rect(room.x, room.y, room.width, room.height, ROOM_WALL_HEIGHT - 1)
                    .map(([x, y, z]) => project(world(footprints, floor, [x, y], z)));
                  const width = Math.max(...corners.map(([x]) => x)) - Math.min(...corners.map(([x]) => x));
                  const height = Math.max(...corners.map(([, y]) => y)) - Math.min(...corners.map(([, y]) => y));
                  const labelRoom = room.id === destination?.id ? { label: destination.name } : room;
                  const labelLines = roomDisplayLines(labelRoom, Math.max(1, Math.floor(width * 0.7 / 12)));
                  const longestLine = Math.max(...labelLines.map(line => [...line].length));
                  const fontSize = Math.min(13, width * 0.7 / longestLine, height * 0.7 / labelLines.length);
                  const centerX = corners.reduce((sum, [x]) => sum + x, 0) / corners.length;
                  const centerY = corners.reduce((sum, [, y]) => sum + y, 0) / corners.length;
                  const lineHeight = fontSize * 1.1;
                  return <g key={room.id} role={poi ? "button" : undefined}
                    tabIndex={poi ? 0 : undefined} data-select={poi ? "" : undefined}
                    aria-label={poi ? room.label : undefined}
                    className={"scene-room " + (room.public ? "zone-" + roomZone(floor, room) : "limited")}
                    onClick={poi ? () => onPlace(poi) : undefined}
                    onKeyDown={event => {
                      if (poi && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        onPlace(poi);
                      }
                    }}>
                    <g className="scene-room-walls">
                      {prism.walls.map((wall, index) => <polygon key={index} points={wall} />)}
                    </g>
                    <polygon points={prism.top} />
                    <defs>
                      <clipPath id={room.id + "-label-clip"} clipPathUnits="userSpaceOnUse">
                        <polygon points={prism.top} />
                      </clipPath>
                    </defs>
                    <text className={room.id === destination?.id ? "scene-room-label-svg destination" : "scene-room-label-svg"}
                      x={centerX} y={centerY - (labelLines.length - 1) * lineHeight / 2}
                      textAnchor="middle" fontSize={fontSize} clipPath={`url(#${room.id}-label-clip)`}>
                      {labelLines.map((line, index) => <tspan key={index} x={centerX}
                        dy={index === 0 ? 0 : lineHeight}>{line}</tspan>)}
                    </text>
                    <title>{room.label}</title>
                  </g>;
                })}
              </>}
            </g>
            {!selectedBuilding && <g className="scene-tower-tag" transform={"translate(" + labelX + " " + labelY + ")"}>
              <rect x="-57" y="-21" width="114" height="39" rx="8" />
              <text y="-3"><tspan>{tower.id} 座</tspan><tspan x="0" dy="13">{tower.label}</tspan></text>
            </g>}
          </g>;
        })}
        {!selectedBuilding && bridge("A-2", "B-2", "public-bridge")}
        <g className="scene-routes" aria-hidden="true">
          {paths.filter(path => path.vertices.length > 1).map(path => <g key={path.id}>
            <polyline points={points(path.vertices)} className="halo-3d" />
            <polyline points={points(path.vertices)} className={"path-3d " + path.kind} />
          </g>)}
        </g>
        <g className="scene-routes" aria-hidden="true">
          {[["origin", start], ["destination", destination]].map(([role, poi]) => {
            if (typeof poi === "string" || !poi) return null;
            if ((selectedBuilding || !segments.length) && poi.map_id !== plan.id) return null;
            const floor = plans.get(poi.map_id);
            if (!floor) return null;
            const [x, y] = project(sceneWorld(floor, [poi.x, poi.y], 6));
            const label = role === "origin" ? "起點" : "終點";
            return <g className={"scene-pin pin-" + role} key={role as string} transform={"translate(" + x + " " + y + ")"}>
              <title>{label + " · " + poi.name}</title>
              <circle r="6" />
              <text x={role === "origin" ? -11 : 11} y="4" textAnchor={role === "origin" ? "end" : "start"}>
                {label}
              </text>
            </g>;
          })}
        </g>
      </svg>
      {!!visibleWaypoints.length && <div className="scene-annotations" aria-label="路線途經設施">
        <svg className="overview-waypoint-leaders" aria-hidden="true">
          {visibleWaypoints.map(({ x, y, left, top, label }, index) => <g key={label + index}>
            <line x1={x} y1={y} x2={left + 9} y2={top} />
            <circle cx={x} cy={y} r="3.5" />
          </g>)}
        </svg>
        {visibleWaypoints.map(({ left, top, labelWidth, label, kind, showLabel }, index) => <span
          key={label + index} className={"overview-waypoint" + (showLabel ? "" : " compact")} style={{ left, top, width: labelWidth }}
          title={showLabel ? undefined : label}>
          <Icon name={kind === "entrance" ? "entry" : kind} size={15} />
          <span className="overview-waypoint-label">{label}</span>
        </span>)}
      </div>}
      {!selectedBuilding && pixelsPerUnit > 0 && <div className="scene-annotations scene-map-places" aria-label="院區入口及交通地點">
        {campusPlaces.map(({ poi, x, y }) => {
          const selected = poi.id === start?.id || poi.id === destination?.id;
          return <button type="button" key={poi.id}
            className={"scene-place-marker" + (selected ? " selected labeled" : "")}
            style={{ left: x, top: y }} aria-label={poi.name}
            onClick={() => onOrigin(poi)}>
            <span className="scene-place-icon"><Icon name={poi.kind === "entrance" ? "entry" : "walk"} size={18} /></span>
            <span className="scene-place-label">{poi.name}</span>
          </button>;
        })}
      </div>}
      {selectedBuilding && pixelsPerUnit > 0 && <div className="scene-annotations">
        {facilityMarks.map(mark => {
          const [x, y] = screenPoint([mark.x, mark.y], 4);
          if (x < 0 || x > viewport.width || y < 0 || y > viewport.height) return null;
          const stopped = facilityClosed(mark);
          const expanded = facilityId === mark.id;
          return <button type="button" key={mark.id}
            className={["scene-facility-button", stopped && "closed", mark === transferFacility && "route-transfer"].filter(Boolean).join(" ")}
            style={{ left: x, top: y }}
            aria-label={facilityName(mark) + (stopped ? " · 暫停" : "")}
            aria-controls="scene-facility-details" aria-expanded={expanded}
            onClick={event => {
              activeFacilityButton.current = event.currentTarget;
              setFacilityId(expanded ? undefined : mark.id);
            }}
            onKeyDown={event => { if (event.key === "Escape" && expanded) setFacilityId(undefined); }}>
            <span className="scene-facility-symbol"><Icon name={mark.kind} size={20} /></span>
            {stopped && <span className="scene-facility-status" aria-hidden="true">暫停</span>}
          </button>;
        })}
        {plan.marks.filter(mark => isIconOnly3DMark(mark.kind) && mark.poi_id).map(mark => {
          const poi = directory.pois.find(item => item.id === mark.poi_id && item.public);
          const [x, y] = screenPoint([mark.x, mark.y], 5);
          if (!poi || x < 0 || x > viewport.width || y < 0 || y > viewport.height) return null;
          return <button type="button" key={mark.id}
            className="scene-floor-place-marker scene-icon-only-marker"
            style={{ left: x, top: y }} aria-label={poi.name} title={poi.name}
            onClick={() => onPlace(poi)}>
            <span className="scene-facility-symbol" aria-hidden="true"><Icon name={mark.kind} size={18} /></span>
          </button>;
        })}
        {plan.marks.filter(mark => mark.kind === "entry" || mark.kind === "bridge").map(mark => {
          const [x, y] = screenPoint([mark.x, mark.y], 4);
          if (x < -60 || x > viewport.width + 60 || y < -34 || y > viewport.height + 34) return null;
          const poi = directory.pois.find(item => item.map_id === plan.id && item.public &&
            item.x === mark.x && item.y === mark.y);
          const label = mark.facility_id
            ? directory.facilities.find(item => item.id === mark.facility_id)?.name ?? mark.label
            : mark.label;
          const stopped = Boolean(mark.facility_id && closed.includes(mark.facility_id));
          const publicEntry = mark.kind === "entry";
          const selected = poi?.id === start?.id || poi?.id === destination?.id;
          const routeRelevant = transfer?.kind === mark.kind && transfer.point[0] === mark.x && transfer.point[1] === mark.y;
          const marker = <>
            <span className="scene-facility-symbol"><Icon name={mark.kind === "bridge" ? "bridge" : "entry"} size={18} /></span>
            <span className="scene-place-label">{label}{stopped ? " · 暫停" : ""}</span>
          </>;
          return poi
            ? <button type="button" key={mark.id}
                className={"scene-floor-place-marker" + (publicEntry ? " public-entry-marker" : "") + (selected || routeRelevant ? " labeled" : "")}
                style={{ left: x, top: y }} aria-label={poi.name}
                title={poi.name} onClick={() => onPlace(poi)}>{marker}</button>
            : <span key={mark.id} className={"scene-floor-place-marker" +
                (publicEntry ? " public-entry-marker" : "") + (stopped ? " closed" : "") + (routeRelevant ? " labeled" : "")}
                style={{ left: x, top: y }}>{marker}</span>;
        })}
        {transfer && transferPosition && !transferFacility && <span
          className="scene-transfer-symbol scene-facility-symbol route-transfer"
          aria-hidden="true" style={{ left: transferPosition[0], top: transferPosition[1] }}>
          <Icon name={transfer.kind} size={20} />
        </span>}
      </div>}
    </div>
    {!selectedBuilding && <div className="scene-compass" aria-label="地圖北方">
      <span>N</span><svg viewBox="0 0 24 30" aria-hidden="true" style={{ transform: "rotate(" + northRotation + "deg)" }}>
        <path d="M12 2 5 25l7-5 7 5L12 2Z" />
      </svg>
    </div>}
    <div className="scene-controls" aria-label="3D 視角控制">
      {!selectedBuilding && <>
        <button type="button" aria-label="向左旋轉" onClick={() => changeAngle(-0.34)}><Icon name="rotate-left" size={16} /></button>
        <button type="button" aria-label="向右旋轉" onClick={() => changeAngle(0.34)}><Icon name="rotate-right" size={16} /></button>
      </>}
      <button type="button" aria-label="放大立體地圖" disabled={view.zoom >= 1.65} onClick={() => changeZoom(0.15)}><Icon name="plus" size={16} /></button>
      <button type="button" aria-label="縮小立體地圖" disabled={view.zoom <= 0.8} onClick={() => changeZoom(-0.15)}><Icon name="minus" size={16} /></button>
      <button type="button" aria-label="重設視角" onClick={() => {
        if (selectedBuilding) setFloorZoom(1);
        else setOverviewView(INITIAL_OVERVIEW);
      }}><Icon name="reset" size={16} /></button>
    </div>
  </div>
  {selectedBuilding && <div id="scene-facility-details" className="scene-facility-details" hidden={!selectedFacility}>
    <p aria-live="polite">
      {selectedFacility && <>
        <strong>{facilityName(selectedFacility)}</strong>
        <span>{mapLabel(plan)}</span>
        {selectedFacility.kind === "lift" && <span className={facilityClosed(selectedFacility) ? "stopped" : undefined}>
          {facilityClosed(selectedFacility) ? "暫停" : "正常"}
        </span>}
      </>}
    </p>
    <button type="button" className="secondary" aria-label="關閉設施詳情"
      onClick={() => { setFacilityId(undefined); activeFacilityButton.current?.focus(); }}>關閉</button>
  </div>}
  </>;
}
