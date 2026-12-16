"""建立虛構院區的樓層幾何、目的地與路線圖。"""

import json
from collections import defaultdict
from dataclasses import dataclass
from itertools import combinations, pairwise
from pathlib import Path
from typing import Literal

WheelchairStatus = Literal["verified", "blocked", "unknown"]
# 圖面單位換算成演示用距離估算，並非實地測量值。
OUTDOOR_METERS_PER_UNIT = 0.35
INDOOR_METERS_PER_UNIT = 0.1
BRIDGE_WALKING_SPEED_METERS_PER_SECOND = 1.2
ENTRANCE_DISTANCE_METERS = 5
STAIR_DISTANCE_METERS_PER_FLOOR = 14

RESTROOM_WIDTH = 68
RESTROOM_HEIGHT = 76
RESTROOM_SPACING = 80
RESTROOM_OFFSETS = (-RESTROOM_SPACING, 0, RESTROOM_SPACING)

@dataclass(frozen=True)
class Edge:
    """代表路線圖上的單向轉移及其時間、距離與通行條件。"""

    source: str
    target: str
    seconds: int
    distance_m: float
    kind: str
    public: bool
    wheelchair_status: WheelchairStatus
    facility_id: str | None


class Campus:
    """將院區設定轉成地圖資料與雙向路線圖。"""

    def __init__(self, source):
        self.version = source["version"]
        self.buildings = {
            key: {"id": key, "name": data["name"]}
            for key, data in source["buildings"].items()
        }
        self.maps = {}
        self.nodes = {}
        self.pois = {}
        self.facilities = {}
        self.edges = defaultdict(list)
        self._outside()
        for building, data in source["buildings"].items():
            for level, config in data["floors"].items():
                self._floor(building, level, config, source)
        self._connect_floors(source)
        self._validate()

    def directory(self):
        """回傳前端所需的院區、地圖、地點與設施資料。"""
        return {
            "version": self.version,
            "buildings": list(self.buildings.values()),
            "maps": list(self.maps.values()),
            "pois": list(self.pois.values()),
            "facilities": list(self.facilities.values()),
        }

    def _map(self, id, building, level, name, restricted=False):
        """建立一張空白地圖，供後續幾何與設施資料填入。"""
        self.maps[id] = {
            "id": id, "building": building, "level": level, "name": name,
            "restricted": restricted, "width": 1000, "height": 560,
            "rooms": [], "corridors": [], "cores": [], "alcoves": [], "marks": [], "paths": [],
        }
        return self.maps[id]

    def _node(self, id, map_id, x, y):
        """新增路線圖節點，並拒絕重複 ID。"""
        if id in self.nodes:
            raise ValueError(f"Duplicate node: {id}")
        self.nodes[id] = {"id": id, "map_id": map_id, "x": x, "y": y}
        return id

    @staticmethod
    def _default_wheelchair_status(kind, public):
        """將虛構設計中的公眾動線標成可通行，樓梯仍固定不可通行。"""
        if kind in {"stairs", "vehicle"}:
            return "blocked"
        if public and kind != "stairs":
            return "verified"
        return "unknown"

    def _poi(self, id, name, node, aliases=(), public=True, start=False, kind="room",
             wheelchair_status: WheelchairStatus | None = None, category="診療科室"):
        """從路線節點建立可搜尋的地點資料。"""
        if id in self.pois:
            raise ValueError(f"Duplicate destination: {id}")
        point = self.nodes[node]
        map_id = point["map_id"]
        origin_category = (
            "交通與入口" if map_id == "campus" else
            "停車場" if map_id == "A-B1" else
            "院內服務"
        )
        self.pois[id] = {
            "id": id, "name": name, "node_id": node, "map_id": map_id,
            "aliases": list(aliases), "public": public,
            "wheelchair_status": wheelchair_status or self._default_wheelchair_status(kind, public),
            "start": start, "kind": kind, "category": category, "origin_category": origin_category,
            "x": point["x"], "y": point["y"],
        }

    def _edge(self, a, b, seconds=None, kind="walk", public=True,
              wheelchair_status: WheelchairStatus | None = None, facility_id=None, draw=False):
        """新增雙向圖邊，並按轉移類型估算距離與時間。"""
        start, end = self.nodes[a], self.nodes[b]
        if seconds is None:
            scale = 0.30 if start["map_id"] == "campus" else 0.075
            length = abs(start["x"] - end["x"]) + abs(start["y"] - end["y"])
            seconds = max(1, round(length * scale))
        distance_m = 0
        if kind == "walk":
            scale = OUTDOOR_METERS_PER_UNIT if start["map_id"] == "campus" else INDOOR_METERS_PER_UNIT
            distance_m = (abs(start["x"] - end["x"]) + abs(start["y"] - end["y"])) * scale
        elif kind == "entrance":
            distance_m = ENTRANCE_DISTANCE_METERS
        elif kind == "bridge":
            distance_m = seconds * BRIDGE_WALKING_SPEED_METERS_PER_SECOND
        elif kind == "stairs":
            distance_m = STAIR_DISTANCE_METERS_PER_FLOOR
        status = wheelchair_status or self._default_wheelchair_status(kind, public)
        self.edges[a].append(Edge(a, b, seconds, distance_m, kind, public, status, facility_id))
        self.edges[b].append(Edge(b, a, seconds, distance_m, kind, public, status, facility_id))
        if draw:
            self.maps[start["map_id"]]["paths"].append({
                "points": [[start["x"], start["y"]], [end["x"], end["y"]]],
                "public": public,
            })

    def _outside(self):
        """建立院區總覽中的大樓、室外地點與有蓋步道路網。"""
        plan = self._map("campus", None, None, "室外院區總覽")
        boxes = [("A", 115, 94, 304, 208), ("B", 618, 94, 291, 208), ("C", 642, 405, 267, 117)]
        for building, x, y, width, height in boxes:
            plan["rooms"].append({
                "id": building, "label": self.buildings[building]["name"], "x": x, "y": y,
                "width": width, "height": height, "kind": "building", "public": True,
            })
        points = {
            "bus": (78, 451), "dropoff": (515, 446), "a-main-entry": (267, 302),
            "b-inpatient-entry": (770, 302), "c-emergency-entry": (855, 406),
            "ambulance": (930, 481),
        }
        for id, (x, y) in points.items():
            self._node(id, "campus", x, y)
        labels = {
            "bus": "巴士站", "dropoff": "落客區", "a-main-entry": "A 座正門",
            "b-inpatient-entry": "B 座住院入口", "c-emergency-entry": "C 座急症公眾入口",
            "ambulance": "救護車專用入口",
        }
        spine = {}
        for id, label in labels.items():
            if id == "ambulance":
                self._poi(id, label, id, public=False, kind="entrance")
                continue
            self._poi(id, label, id, start=True, kind="entrance")
            x, _ = points[id]
            if x not in spine:
                spine[x] = self._node(f"outdoor-{x}", "campus", x, 354)
            self._edge(id, spine[x], draw=True)
        for left, right in pairwise(sorted(spine)):
            self._edge(spine[left], spine[right], draw=True)

    def _floor(self, building, level, config, source):
        """由單層設定建立房間、POI、設施標記和走廊接點。"""
        map_id = f"{building}-{level}"
        public = not config.get("restricted", False)
        plan = self._map(map_id, building, level, config["name"], not public)
        plan["floor_type"] = config.get("floor_type", "general")
        if "footprint" in config:
            plan["footprint"] = config["footprint"]
        access_nodes = []

        rooms = list(config["rooms"])
        restroom = config.get("restroom")
        if config.get("restrooms"):
            rooms.extend(config["restrooms"])
        elif restroom:
            _, y, restroom_centers = self._restroom_layout(rooms, restroom)
            door_y = y if y > 296 else y + RESTROOM_HEIGHT
            # 保持無障礙洗手間的 ID 穩定，並為每種洗手間保留獨立房間。
            restroom_specs = [
                ("restroom-male", "男洗手間", "restroom-male",
                 ["男廁", "男洗手間", "男厕所", "male restroom", "WC"]),
                ("restroom", "無障礙洗手間", "restroom",
                 ["廁所", "洗手間", "WC", "toilet", "restroom", "無障礙廁所"]),
                ("restroom-female", "女洗手間", "restroom-female",
                 ["女廁", "女洗手間", "女厕所", "female restroom", "WC"]),
            ]
            restroom_rooms = []
            for (room_id, name, kind, aliases), room_x in zip(
                restroom_specs, restroom_centers, strict=True,
            ):
                restroom_rooms.append({
                    "id": room_id, "name": name, "kind": kind,
                    "aliases": aliases,
                    "bounds": [room_x - RESTROOM_WIDTH / 2, y, RESTROOM_WIDTH, RESTROOM_HEIGHT],
                    "door": [room_x, door_y],
                    "door_side": "north" if door_y == y else "south",
                })
            rooms = [*rooms, *restroom_rooms]

        rooms.extend(
            amenity for amenity in config.get("amenities", ())
            if amenity.get("representation") == "room"
        )
        public_inpatient_floor = building == "B" and level in {
            "3", "4", "5", "6", "7", "8", "9", "10",
        }

        for room in rooms:
            key = room["id"]
            label = room["name"]
            x, y, width, height = room["bounds"]
            doors = self._room_doors(room, config)
            door_x, door_y = doors[0]["point"]
            corridor_id = doors[0].get("corridor_id")
            allowed = public and room.get("public", True) and not room.get("restricted", False)
            # 住院樓層的病房與護士站可作為公眾導航目的地。
            public_inpatient_room = public_inpatient_floor and key in {"ward", "ward-east", "nurses"}
            room_public = allowed and (not room.get("staff_only", False) or public_inpatient_room)
            id = f"{map_id.lower()}-{key}"
            node = self._node(f"{id}:door", map_id, door_x, door_y)
            kind = room.get("kind", "room")
            category = room.get("category")
            if category is None:
                category = "洗手間" if kind.startswith("restroom") else (
                    "公共服務" if key in {
                        "parking", "pay", "info", "registration", "cashier", "pharmacy",
                        "parking-lobby", "admission", "discharge", "family", "visit", "bridge-lobby",
                    } else "診療科室"
                )
            self._poi(id, label, node, room.get("aliases", ()), room_public,
                      kind=kind, start=key in {"parking", "info", "rehab"}, category=category)
            for index, door in enumerate(doors):
                x_door, y_door = door["point"]
                door_node = node if index == 0 else self._node(f"{id}:door-{index}", map_id, x_door, y_door)
                access_nodes.append((
                    door_node, x_door, y_door,
                    room_public and door.get("public", True),
                    door.get("corridor_id") or corridor_id,
                ))
            plan["rooms"].append({
                "id": id, "label": label, "x": x, "y": y, "width": width,
                "height": height, "door_x": door_x, "door_y": door_y,
                "kind": "room", "category": category,
                "public": room_public,
                "door_side": room.get("door_side"), "corridor_id": corridor_id,
                "doors": [{
                    "x": door["point"][0], "y": door["point"][1],
                    "side": door["side"], "corridor_id": door.get("corridor_id") or corridor_id,
                } for door in doors],
                "label_lines": room.get("label_lines"),
            })

        for amenity in config.get("amenities", ()):
            if amenity.get("representation") == "room":
                continue
            amenity_id = f"{map_id.lower()}-{amenity['id']}"
            x, y = amenity.get("position", (amenity["x"], amenity.get("y", 296)))
            node = self._node(f"{amenity_id}:node", map_id, x, y)
            allowed = public and amenity.get("public", True)
            self._poi(
                amenity_id, amenity["name"], node, amenity.get("aliases", ()),
                public=allowed, kind=amenity["kind"], category=amenity["category"],
            )
            access_nodes.append((node, x, y, allowed, amenity.get("corridor_id")))
            if amenity.get("bounds"):
                bounds = amenity["bounds"]
                plan["alcoves"].append({
                    "id": f"{amenity_id}:alcove", "kind": amenity["kind"],
                    "x": bounds[0], "y": bounds[1], "width": bounds[2], "height": bounds[3],
                    "public": allowed,
                })
            plan["marks"].append({
                "id": f"{amenity_id}:mark", "label": amenity["name"],
                "kind": amenity["kind"], "x": x, "y": y,
                "facility_id": None, "poi_id": amenity_id, "public": allowed,
            })

        corridors = []
        for corridor in config["corridors"]:
            x, y, width, height = corridor["bounds"]
            corridors.append(corridor | {
                "x": x, "y": y, "width": width, "height": height,
                "public": public and corridor.get("public", True),
            })
        plan["corridors"] = corridors
        plan["corridor_edges"] = self._corridor_boundary_segments(corridors)
        self._validate_floor_doors(map_id, rooms, corridors, config)

        if level == "G":
            entry_x, entry_y = config.get("entry", (78, 280))
            node = self._mark(plan, f"{map_id}:entry", entry_x, entry_y, "公眾入口", "entry")
            access_nodes.append((node, entry_x, entry_y, public, config.get("entry_corridor_id")))
        for stair in source.get("stairs", ()):
            if stair["building"] != building or level not in stair["floors"]:
                continue
            entrance_x, entrance_y = stair.get("entrance", (stair["x"], stair["y"]))
            node = self._mark(
                plan, f"{map_id}:{stair['id']}", stair["x"], stair["y"],
                stair["name"], "stairs", public=public and stair.get("public", True),
                bounds=stair.get("bounds"), route_point=(entrance_x, entrance_y),
                entrance_side=stair.get("entrance_side"),
            )
            access_nodes.append((
                node, entrance_x, entrance_y, public and stair.get("public", True),
                stair.get("corridor_id"),
            ))
        for lift in source["lifts"]:
            if lift["building"] == building and level in lift["floors"]:
                label = lift["name"].removeprefix(f"{building} 座")
                entrances = lift.get("entrances") or [{
                    "point": lift.get("entrance", (lift["x"], lift["y"])),
                    "side": lift.get("entrance_side"), "corridor_id": lift.get("corridor_id"),
                }]
                primary_x, primary_y = entrances[0]["point"]
                node = self._mark(
                    plan, f"{map_id}:{lift['id']}", lift["x"], lift["y"], label, "lift",
                    lift["id"], public=public and lift.get("public", True), bounds=lift.get("bounds"),
                    route_point=(primary_x, primary_y), entrance_side=entrances[0].get("side"),
                    entrances=[{
                        "x": entrance["point"][0], "y": entrance["point"][1],
                        "side": entrance.get("side"),
                    } for entrance in entrances],
                )
                for index, entrance in enumerate(entrances):
                    entrance_x, entrance_y = entrance["point"]
                    entrance_node = node if index == 0 else self._node(
                        f"{map_id}:{lift['id']}:entrance-{index}", map_id, entrance_x, entrance_y,
                    )
                    access_nodes.append((
                        entrance_node, entrance_x, entrance_y, public and lift.get("public", True),
                        entrance.get("corridor_id") or lift.get("corridor_id"),
                    ))
        for bridge in source["bridges"]:
            if map_id in bridge["floors"]:
                index = bridge["floors"].index(map_id)
                label = "公眾天橋" if bridge["public"] else "職員通道"
                if "positions" in bridge:
                    x, y = bridge["positions"][index]
                else:
                    x, y = bridge["x"][index], 280
                node = self._mark(
                    plan, f"{map_id}:{bridge['id']}", x, y, label, "bridge",
                    bridge["id"], bridge["public"],
                )
                corridor_ids = bridge.get("corridor_ids", ())
                access_nodes.append((
                    node, x, y, public and bridge["public"],
                    corridor_ids[index] if index < len(corridor_ids) else None,
                ))
        if building == "C" and level == "G":
            ambulance_x, ambulance_y = config.get("ambulance_entry", (940, 390))
            node = self._mark(plan, "C-G:ambulance", ambulance_x, ambulance_y, "救護車入口", "entry", public=False)
            access_nodes.append((node, ambulance_x, ambulance_y, False, config.get("ambulance_corridor_id")))

        self._connect_corridor_network(map_id, corridors, access_nodes)

    @staticmethod
    def _room_doors(room, config):
        """統一回傳多門設定或舊式單門設定。"""
        if room.get("doors"):
            return room["doors"]
        corridor_id = room.get("corridor_id") or (
            config.get("restroom_corridor_id") if room.get("kind", "").startswith("restroom") else None
        )
        return [{
            "point": room["door"], "side": room.get("door_side"), "corridor_id": corridor_id,
        }]

    @classmethod
    def _validate_floor_doors(cls, map_id, rooms, corridors, config):
        """確認每個有標示方向的房門都貼合指定走廊邊界。"""
        corridors_by_id = {corridor["id"]: corridor for corridor in corridors}
        for room in rooms:
            x, y, width, height = room["bounds"]
            for door in cls._room_doors(room, config):
                door_side = door.get("side")
                if not door_side:
                    continue
                door_x, door_y = door["point"]
                corridor_id = door.get("corridor_id") or room.get("corridor_id") or config.get("restroom_corridor_id")
                corridor = corridors_by_id.get(corridor_id)
                if corridor is None:
                    raise ValueError(f"Unknown door corridor {corridor_id} for {map_id}-{room['id']}")

                touches_corridor = (
                    door_side == "north" and door_y == y and
                    corridor["y"] + corridor["height"] == door_y and
                    corridor["x"] <= door_x <= corridor["x"] + corridor["width"]
                ) or (
                    door_side == "east" and door_x == x + width and
                    corridor["x"] == door_x and
                    corridor["y"] <= door_y <= corridor["y"] + corridor["height"]
                ) or (
                    door_side == "south" and door_y == y + height and
                    corridor["y"] == door_y and
                    corridor["x"] <= door_x <= corridor["x"] + corridor["width"]
                ) or (
                    door_side == "west" and door_x == x and
                    corridor["x"] + corridor["width"] == door_x and
                    corridor["y"] <= door_y <= corridor["y"] + corridor["height"]
                )
                if not touches_corridor:
                    raise ValueError(f"Door does not touch its assigned corridor for {map_id}-{room['id']}")

    def _connect_corridor_network(self, map_id, corridors, access_nodes):
        """將走廊中心線、交點及房門接點轉成可尋路的圖邊。"""
        if not corridors:
            return

        # 走廊中心線的交點共用路網節點，讓路線能在相連走廊間轉向。
        lines = []
        for corridor in corridors:
            horizontal = corridor["width"] >= corridor["height"]
            if horizontal:
                y = corridor["y"] + corridor["height"] / 2
                start = (corridor["x"], y)
                end = (corridor["x"] + corridor["width"], y)
            else:
                x = corridor["x"] + corridor["width"] / 2
                start = (x, corridor["y"])
                end = (x, corridor["y"] + corridor["height"])
            lines.append({
                "id": corridor["id"], "horizontal": horizontal, "start": start, "end": end,
                "public": corridor["public"], "points": {start, end},
            })

        for index, first in enumerate(lines):
            for second in lines[index + 1:]:
                for point in self._line_intersections(first, second):
                    first["points"].add(point)
                    second["points"].add(point)

        # 房門與設施按資料指定的走廊連接，避免誤接到相鄰翼或較近的通道。
        attachments = []
        for node_id, x, y, public, corridor_id in access_nodes:
            if not corridor_id:
                raise ValueError(f"Missing corridor assignment for {node_id}")
            line_index = next(
                (index for index, line in enumerate(lines) if line["id"] == corridor_id),
                None,
            )
            if line_index is None:
                raise ValueError(f"Unknown corridor {corridor_id} for {node_id}")
            if public and not lines[line_index]["public"]:
                raise ValueError(f"Public access node {node_id} connects to restricted corridor {corridor_id}")
            point = self._project_to_line(lines[line_index], x, y)
            lines[line_index]["points"].add(point)
            line = lines[line_index]
            elbow = (x, point[1]) if line["horizontal"] else (point[0], y)
            attachments.append((node_id, point, public, elbow))

        corridor_nodes = {}

        def node_at(point):
            normalized = (round(point[0], 2), round(point[1], 2))
            if normalized not in corridor_nodes:
                corridor_nodes[normalized] = self._node(
                    f"{map_id}:corridor-{len(corridor_nodes)}", map_id, *normalized,
                )
            return corridor_nodes[normalized]

        connected = set()
        for line in lines:
            start, end = line["start"], line["end"]
            points = sorted(
                line["points"],
                key=lambda point: point[0] if line["horizontal"] else point[1],
            )
            for first, second in pairwise(points):
                first_node, second_node = node_at(first), node_at(second)
                edge_key = frozenset((first_node, second_node))
                if edge_key in connected:
                    continue
                connected.add(edge_key)
                self._edge(first_node, second_node, public=line["public"], draw=True)

        for node_id, point, public, elbow in attachments:
            target = node_at(point)
            if elbow != point:
                bend = node_at(elbow)
                self._edge(node_id, bend, public=public, draw=True)
                self._edge(bend, target, public=public, draw=True)
            else:
                self._edge(node_id, target, public=public, draw=True)

    @staticmethod
    def _project_to_line(line, x, y):
        """將房門座標限制到指定走廊中心線的有效範圍。"""
        (x1, y1), (x2, y2) = line["start"], line["end"]
        if line["horizontal"]:
            return (max(x1, min(x, x2)), y1)
        return (x1, max(y1, min(y, y2)))

    @staticmethod
    def _line_intersections(first, second):
        """找出兩條水平或垂直中心線的交點或重疊端點。"""
        if first["horizontal"] == second["horizontal"]:
            (x1, y1), (x2, y2) = first["start"], first["end"]
            (x3, y3), (x4, y4) = second["start"], second["end"]
            if first["horizontal"] and y1 == y3:
                lower, upper = max(x1, x3), min(x2, x4)
                return [(lower, y1), (upper, y1)] if lower <= upper else []
            if not first["horizontal"] and x1 == x3:
                lower, upper = max(y1, y3), min(y2, y4)
                return [(x1, lower), (x1, upper)] if lower <= upper else []
            return []

        horizontal = first if first["horizontal"] else second
        vertical = second if first["horizontal"] else first
        x = vertical["start"][0]
        y = horizontal["start"][1]
        if (horizontal["start"][0] <= x <= horizontal["end"][0] and
                vertical["start"][1] <= y <= vertical["end"][1]):
            return [(x, y)]
        return []

    def _restroom_layout(self, rooms, preferred):
        """在不碰撞既有房間的位置安排男、無障礙與女洗手間。"""
        preferred_x, preferred_y = preferred
        minimum_center = 53 + RESTROOM_WIDTH // 2 + RESTROOM_SPACING
        maximum_center = 948 - RESTROOM_WIDTH // 2 - RESTROOM_SPACING
        # 先排除重疊位置，再按距離及固定次序挑選洗手間配置。
        candidates = []

        for y in (145, 338):
            for center_x in range(minimum_center, maximum_center + 1, 4):
                centers = [center_x + offset for offset in RESTROOM_OFFSETS]
                bounds = [
                    (center - RESTROOM_WIDTH / 2, y, RESTROOM_WIDTH, RESTROOM_HEIGHT)
                    for center in centers
                ]
                overlaps_room = any(
                    x < room_x + room_width and x + width > room_x and
                    room_y < y + RESTROOM_HEIGHT and room_y + room_height > y
                    for x, y, width, height in bounds
                    for room in rooms
                    for room_x, room_y, room_width, room_height in [room["bounds"]]
                )
                if not overlaps_room:
                    candidates.append((
                        abs(center_x - preferred_x) + abs(y - preferred_y),
                        abs(y - preferred_y), abs(center_x - preferred_x),
                        center_x, y, centers,
                    ))

        if not candidates:
            raise ValueError("No clear space for restroom rooms")

        _, _, _, center_x, y, centers = min(candidates)
        return center_x, y, centers

    def _mark(self, plan, id, x, y, label, kind, facility_id=None, public=True, bounds=None,
              route_point=None, entrance_side=None, entrances=None):
        """新增地圖設施標記，並為樓梯或升降機建立核心區幾何。"""
        node_x, node_y = route_point or (x, y)
        node_id = self._node(id, plan["id"], node_x, node_y)
        plan["marks"].append({
            "id": id, "label": label, "kind": kind, "x": x, "y": y,
            "facility_id": facility_id, "public": public,
        })
        if bounds and kind in {"stairs", "lift"}:
            plan["cores"].append({
                "id": f"{id}:core", "label": label, "kind": kind,
                "x": bounds[0], "y": bounds[1], "width": bounds[2], "height": bounds[3],
                "public": public, "entrance_x": node_x, "entrance_y": node_y,
                "entrance_side": entrance_side,
                "entrances": entrances or [{
                    "x": node_x, "y": node_y, "side": entrance_side,
                }],
            })
        return node_id

    @staticmethod
    def _corridor_boundary_segments(corridors):
        """計算可步行走廊聯集的外邊界，省略重疊區內線。"""
        walkable = [corridor for corridor in corridors if corridor["kind"] != "vehicle"]
        if not walkable:
            return []

        # 只輸出走廊聯集的外框，避免重疊矩形產生內部邊線。
        xs = sorted({value for corridor in walkable for value in (
            corridor["x"], corridor["x"] + corridor["width"],
        )})
        ys = sorted({value for corridor in walkable for value in (
            corridor["y"], corridor["y"] + corridor["height"],
        )})

        def occupied(x, y):
            return any(
                corridor["x"] <= x and x < corridor["x"] + corridor["width"] and
                corridor["y"] <= y and y < corridor["y"] + corridor["height"]
                for corridor in walkable
            )

        segments = []
        for x_index in range(len(xs) - 1):
            left, right = xs[x_index:x_index + 2]
            center_x = (left + right) / 2
            for y_index in range(len(ys) - 1):
                top, bottom = ys[y_index:y_index + 2]
                center_y = (top + bottom) / 2
                if not occupied(center_x, center_y):
                    continue
                if not occupied(center_x, top - 0.01):
                    segments.append([left, top, right, top])
                if not occupied(right + 0.01, center_y):
                    segments.append([right, top, right, bottom])
                if not occupied(center_x, bottom + 0.01):
                    segments.append([right, bottom, left, bottom])
                if not occupied(left - 0.01, center_y):
                    segments.append([left, bottom, left, top])
        return segments

    def _connect_floors(self, source):
        """連接室外入口、跨層樓梯、升降機與天橋節點。"""
        entry_ids = ("a-main-entry", "b-inpatient-entry", "c-emergency-entry")
        for building, outside in zip(self.buildings, entry_ids, strict=True):
            self._edge(outside, f"{building}-G:entry", seconds=6, kind="entrance")

        for stair in source.get("stairs", ()):
            building = stair["building"]
            floors = [
                f"{building}-{level}" for level in stair["floors"]
                if level in source["buildings"][building]["floors"] and
                not source["buildings"][building]["floors"][level].get("restricted")
            ]
            for low, high in pairwise(floors):
                self._edge(
                    f"{low}:{stair['id']}", f"{high}:{stair['id']}", seconds=39,
                    kind="stairs", public=stair.get("public", True),
                    wheelchair_status="blocked",
                )

        for lift in source["lifts"]:
            public = lift.get("public", True)
            self.facilities[lift["id"]] = lift | {"public": public, "kind": "lift"}
            building = lift["building"]
            order = list(source["buildings"][building]["floors"])
            entrance_count = len(lift.get("entrances", ())) or 1
            for low, high in combinations(lift["floors"], 2):
                seconds = 19 + 8 * abs(order.index(high) - order.index(low))
                # 跨樓層連接升降機兩側入口，讓兩邊都能接回相鄰走廊。
                for low_index in range(entrance_count):
                    low_node = f"{building}-{low}:{lift['id']}" if low_index == 0 else (
                        f"{building}-{low}:{lift['id']}:entrance-{low_index}"
                    )
                    for high_index in range(entrance_count):
                        high_node = f"{building}-{high}:{lift['id']}" if high_index == 0 else (
                            f"{building}-{high}:{lift['id']}:entrance-{high_index}"
                        )
                        self._edge(low_node, high_node, seconds=seconds, kind="lift",
                                   public=public, facility_id=lift["id"])
        for bridge in source["bridges"]:
            self.facilities[bridge["id"]] = bridge | {"kind": "bridge"}
            a, b = (f"{floor}:{bridge['id']}" for floor in bridge["floors"])
            self._edge(a, b, seconds=bridge["seconds"], kind="bridge", public=bridge["public"],
                       facility_id=bridge["id"])

    def _validate(self):
        """檢查節點座標、通行時間與設施參照是否有效。"""
        for node in self.nodes.values():
            plan = self.maps[node["map_id"]]
            if not (0 <= node["x"] <= plan["width"] and 0 <= node["y"] <= plan["height"]):
                raise ValueError(f"Node outside floor plan: {node['id']}")
        for edges in self.edges.values():
            for edge in edges:
                if edge.seconds <= 0:
                    raise ValueError(f"Nonpositive traversal time: {edge}")
                if edge.facility_id and edge.facility_id not in self.facilities:
                    raise ValueError(f"Unknown facility: {edge.facility_id}")


def load_campus():
    """讀取同目錄的院區 JSON，並建立已驗證的路線模型。"""
    path = Path(__file__).with_name("campus.json")
    return Campus(json.loads(path.read_text(encoding="utf-8")))
