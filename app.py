"""提供本機演示所需的院區目錄與路線估算。"""

from itertools import groupby
from pathlib import Path
from heapq import heappop, heappush
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from campus import load_campus


app = FastAPI(title="綜合醫院院區導航", version="1.0")
campus = load_campus()
DIST = Path(__file__).parent / "frontend" / "dist"


class RouteRequest(BaseModel):
    """路線 API 的輸入契約，停用設施只接受可模擬的項目。"""

    start_id: str
    destination_id: str
    mode: Literal["walk", "wheelchair"] = "walk"
    closed_facility_ids: set[str] = Field(default_factory=set)


def shortest(source, target, wheelchair, closed):
    """尋找最快公眾路線，排除停用設施與已知的輪椅通行障礙。"""
    costs = {source: 0}
    previous = {}
    queue = [(0, source)]
    while queue:
        cost, node = heappop(queue)
        # 此節點可能已找到更低成本的路徑，因此略過佇列中的舊紀錄。
        if cost != costs[node]:
            continue
        if node == target:
            path = []
            while node != source:
                edge = previous[node]
                path.append(edge)
                node = edge.source
            return cost, list(reversed(path))
        for edge in campus.edges[node]:
            if not edge.public or (wheelchair and edge.wheelchair_status == "blocked"):
                continue
            if edge.facility_id in closed:
                continue
            candidate = cost + edge.seconds
            if candidate < costs.get(edge.target, float("inf")):
                costs[edge.target] = candidate
                previous[edge.target] = edge
                heappush(queue, (candidate, edge.target))
    return None


def map_title(id):
    """將地圖 ID 格式化成訪客可讀的大樓與樓層名稱。"""
    plan = campus.maps[id]
    if id == "campus":
        return plan["name"]
    level = plan["level"]
    return f"{plan['building']} 座 {level + 'F' if level.isdigit() else level}"


def serialize(path, start, destination):
    """將路線圖邊整理成地圖線段與訪客指引。"""
    nodes = [start["node_id"], *(edge.target for edge in path)]
    segments = []
    # 路徑節點已按順序排列，只合併相鄰且屬於同一張地圖的節點。
    for map_id, group in groupby((campus.nodes[id] for id in nodes), lambda item: item["map_id"]):
        points = [[node["x"], node["y"]] for node in group]
        segments.append({"map_id": map_id, "points": points})

    steps = []
    consumed = 0
    # 合併同層步行邊，並將每段轉乘設施保留為一則指引。
    for (kind, facility, _), group in groupby(
        path, lambda edge: (edge.kind, edge.facility_id, campus.nodes[edge.source]["map_id"])
        if edge.kind == "walk" else (edge.kind, edge.facility_id, None)
    ):
        edges = list(group)
        first, last = edges[0], edges[-1]
        source = campus.nodes[first.source]["map_id"]
        target = campus.nodes[last.target]["map_id"]
        consumed += len(edges)
        if kind == "walk":
            next_edge = path[consumed] if consumed < len(path) else None
            next_kind = next_edge.kind if next_edge else None
            next_facility = next_edge.facility_id if next_edge else None
            if next_facility:
                toward = campus.facilities[next_facility]["name"]
            elif next_kind == "stairs":
                toward = "樓梯"
            elif next_kind == "entrance":
                exit_map = campus.nodes[next_edge.target]["map_id"]
                toward = "地面出口" if exit_map == "campus" else f"{map_title(exit_map)} 公眾入口"
            else:
                toward = destination["name"]
            heading = "沿有蓋步道" if source == "campus" else "沿走廊"
            instruction = f"{heading}前往{toward}"
        elif kind == "entrance":
            instruction = f"經公眾入口進入 {map_title(target)}" if target != "campus" else "經公眾出口前往地面步道"
        elif kind == "lift":
            instruction = f"搭乘{campus.facilities[facility]['name']}到 {map_title(target)}"
        elif kind == "bridge":
            instruction = f"經公眾天橋前往 {map_title(target)}"
        else:
            instruction = f"經樓梯前往 {map_title(target)}"
        steps.append({
            "kind": kind, "facility_id": facility, "from_map": source, "to_map": target,
            "instruction": instruction, "seconds": sum(edge.seconds for edge in edges),
            "distance_m": sum(edge.distance_m for edge in edges),
            "wheelchair_status": (
                "blocked" if any(edge.wheelchair_status == "blocked" for edge in edges)
                else "unknown" if any(edge.wheelchair_status == "unknown" for edge in edges)
                else "verified"
            ),
        })
    return nodes, segments, steps


def wheelchair_accessibility(steps, wheelchair):
    """有任何步驟缺少確認資料時，將輪椅通行狀態標為待核實。"""
    if not wheelchair:
        return {"status": "not_checked", "unverified_steps": 0}
    unverified_steps = sum(step["wheelchair_status"] == "unknown" for step in steps)
    return {
        "status": "unverified" if unverified_steps else "verified",
        "unverified_steps": unverified_steps,
    }


def valid_poi(id, field):
    """在搜尋路線前拒絕未知地點與職員專用目的地。"""
    point = campus.pois.get(id)
    if point is None or not point["public"]:
        raise HTTPException(status_code=422, detail=[{
            "loc": ["body", field], "msg": "請選擇有效的公眾地點", "type": "value_error",
        }])
    return point


@app.get("/api/campus")
def directory():
    """回傳前端使用的地圖、目的地與設施資料。"""
    return campus.directory()


@app.post("/api/routes")
def route(request: RouteRequest):
    """驗證起終點，並回傳路線、改道結果或無可行路線狀態。"""
    start = valid_poi(request.start_id, "start_id")
    destination = valid_poi(request.destination_id, "destination_id")
    closed = request.closed_facility_ids
    allowed = {facility["id"] for facility in campus.facilities.values() if facility.get("toggle")}
    if invalid := closed - allowed:
        raise HTTPException(status_code=422, detail=[{
            "loc": ["body", "closed_facility_ids"], "msg": f"未知的模擬設施：{', '.join(sorted(invalid))}",
            "type": "value_error",
        }])
    source, target = start["node_id"], destination["node_id"]
    wheelchair = request.mode == "wheelchair"
    result = shortest(source, target, wheelchair, closed)
    # 以所有模擬設施正常時的同一行程作為改道基準。
    baseline = result if not closed else shortest(source, target, wheelchair, set())
    baseline_distance_m = sum(edge.distance_m for edge in baseline[1]) if baseline else None
    response = {
        "start_map": start["map_id"], "destination_map": destination["map_id"],
        "closed_facility_ids": sorted(closed), "node_ids": [], "segments": [], "steps": [],
        "baseline_seconds": baseline[0] if baseline else None,
        "baseline_distance_m": baseline_distance_m,
    }
    if result is None:
        # 逐一移除停用狀態，找出單獨造成阻斷的設施。
        blocking = sorted(facility for facility in closed if shortest(source, target, wheelchair, closed - {facility}))
        help_candidates = []
        # 提供仍可到達且距離最近的公眾詢問處。
        for help_id in ("a-g-info", "b-g-info"):
            path = shortest(source, campus.pois[help_id]["node_id"], wheelchair, closed)
            if (help_id != start["id"] and path is not None):
                help_candidates.append((path[0], help_id))
        return response | {
            "status": "no_route", "seconds": None, "blocking_facility_ids": blocking,
            "additional_seconds": None, "distance_m": None, "additional_distance_m": None,
            "help_id": min(help_candidates)[1] if help_candidates else None,
        }

    seconds, path = result
    distance_m = sum(edge.distance_m for edge in path)
    nodes, segments, steps = serialize(path, start, destination)
    return response | {
        "status": "arrived" if source == target else "ok", "seconds": seconds, "distance_m": distance_m,
        "additional_seconds": seconds - baseline[0] if baseline else None,
        "additional_distance_m": distance_m - baseline_distance_m if baseline_distance_m is not None else None,
        "node_ids": nodes, "segments": segments, "steps": steps,
        "wheelchair_accessibility": wheelchair_accessibility(steps, wheelchair),
    }


app.mount("/assets", StaticFiles(directory=DIST / "assets", check_dir=False), name="assets")


@app.get("/", include_in_schema=False)
def index():
    """提供前端頁面，並在尚未建置時回傳提示。"""
    path = DIST / "index.html"
    if path.is_file():
        return FileResponse(path, headers={"Cache-Control": "no-cache"})
    return JSONResponse({"detail": "請先建置前端，參閱 README.md。"}, status_code=503)
