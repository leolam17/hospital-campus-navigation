import json
from collections import defaultdict
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app import app
from campus import Campus


PROJECT = Path(__file__).parents[1]
client = TestClient(app)


def load_campus_source():
    return json.loads((PROJECT / "campus.json").read_text(encoding="utf-8"))


def floor_source(source, map_id):
    building, level = map_id.split("-", 1)
    return source["buildings"][building]["floors"][level]


def test_a6_room_doors_are_explicit_and_touch_their_assigned_corridor():
    plan = next(item for item in client.get("/api/campus").json()["maps"] if item["id"] == "A-6")
    corridors = {corridor["id"]: corridor for corridor in plan["corridors"]}

    for room in plan["rooms"]:
        if room["kind"] != "room":
            continue
        assert room["door_side"] in {"north", "east", "south", "west"}, room["id"]
        corridor = corridors[room["corridor_id"]]
        x, y = room["door_x"], room["door_y"]
        touches_corridor = (
            room["door_side"] == "north" and y == room["y"] and
            corridor["y"] + corridor["height"] == y and corridor["x"] <= x <= corridor["x"] + corridor["width"]
        ) or (
            room["door_side"] == "east" and x == room["x"] + room["width"] and
            corridor["x"] == x and corridor["y"] <= y <= corridor["y"] + corridor["height"]
        ) or (
            room["door_side"] == "south" and y == room["y"] + room["height"] and
            corridor["y"] == y and corridor["x"] <= x <= corridor["x"] + corridor["width"]
        ) or (
            room["door_side"] == "west" and x == room["x"] and
            corridor["x"] + corridor["width"] == x and corridor["y"] <= y <= corridor["y"] + corridor["height"]
        )
        assert touches_corridor, room["id"]


def test_a6_uses_a_distinct_footprint_and_keeps_facilities_in_side_alcoves():
    plan = next(item for item in client.get("/api/campus").json()["maps"] if item["id"] == "A-6")

    assert len(plan["footprint"]) == 12
    amenities = {poi["id"]: poi for poi in client.get("/api/campus").json()["pois"] if poi["map_id"] == "A-6"}
    alcoves = {item["id"].removesuffix(":alcove"): item for item in plan["alcoves"]}
    waiting = next(room for room in plan["rooms"] if room["id"] == "a-6-waiting-area")
    assert waiting["door_side"] in {"north", "south", "east", "west"}
    assert "a-6-waiting-area" not in alcoves
    for amenity_id in ("a-6-water-fountain",):
        amenity = amenities[amenity_id]
        alcove = alcoves[amenity_id]
        assert alcove["x"] <= amenity["x"] <= alcove["x"] + alcove["width"]
        assert alcove["y"] <= amenity["y"] <= alcove["y"] + alcove["height"]
        assert amenity["x"] not in range(400, 600)


def test_a6_preparation_to_endoscopy_route_stays_connected():
    result = client.post("/api/routes", json={
        "start_id": "a-6-pre-procedure",
        "destination_id": "a-6-endo",
        "mode": "walk",
    }).json()

    assert result["status"] == "ok"
    assert result["start_map"] == "A-6"
    assert result["destination_map"] == "A-6"


ROOM_AMENITY_KINDS = {
    "waiting-area", "family-lounge", "nursing-room", "prayer-room",
    "family-restroom", "cafe", "convenience-store",
}


def test_all_25_floors_have_distinct_footprints_and_room_door_connections():
    directory = client.get("/api/campus").json()
    floors = [plan for plan in directory["maps"] if plan["building"]]

    assert len(floors) == 25
    assert all(len(plan.get("footprint", [])) >= 6 for plan in floors)

    for plan in floors:
        corridors = {corridor["id"]: corridor for corridor in plan["corridors"]}
        for room in plan["rooms"]:
            if room["kind"] != "room":
                continue
            for door in room["doors"]:
                assert door["side"] in {"north", "east", "south", "west"}, (plan["id"], room["id"])
                corridor = corridors[door["corridor_id"]]
                x, y = door["x"], door["y"]
                touches = (
                    door["side"] == "north" and y == room["y"] and
                    corridor["y"] + corridor["height"] == y and
                    corridor["x"] <= x <= corridor["x"] + corridor["width"]
                ) or (
                    door["side"] == "east" and x == room["x"] + room["width"] and
                    corridor["x"] == x and corridor["y"] <= y <= corridor["y"] + corridor["height"]
                ) or (
                    door["side"] == "south" and y == room["y"] + room["height"] and
                    corridor["y"] == y and corridor["x"] <= x <= corridor["x"] + corridor["width"]
                ) or (
                    door["side"] == "west" and x == room["x"] and
                    corridor["x"] + corridor["width"] == x and
                    corridor["y"] <= y <= corridor["y"] + corridor["height"]
                )
                assert touches, (plan["id"], room["id"], door["side"])


def test_lodging_amenities_that_require_rooms_are_built_as_room_pois():
    source = load_campus_source()
    directory = client.get("/api/campus").json()
    pois_by_id = {poi["id"]: poi for poi in directory["pois"]}

    for building, building_data in source["buildings"].items():
        for level, floor in building_data["floors"].items():
            for amenity in floor.get("amenities", []):
                if amenity["kind"] not in ROOM_AMENITY_KINDS:
                    continue
                assert amenity["representation"] == "room", (building, level, amenity["id"])
                poi_id = f"{building.lower()}-{level.lower()}-{amenity['id']}"
                poi = pois_by_id[poi_id]
                assert poi["kind"] == amenity["kind"]
                assert poi["x"] == amenity["door"][0]
                assert poi["y"] == amenity["door"][1]


def test_all_stair_and_elevator_entrances_touch_their_core_and_corridor():
    source = load_campus_source()
    directory = client.get("/api/campus").json()
    plans = {plan["id"]: plan for plan in directory["maps"]}

    for core in [*source["stairs"], *source["lifts"]]:
        x, y = core["entrance"]
        side = core["entrance_side"]
        bx, by, width, height = core["bounds"]
        assert side in {"north", "east", "south", "west"}
        touches_core = (
            side == "north" and y == by and bx <= x <= bx + width
        ) or (
            side == "east" and x == bx + width and by <= y <= by + height
        ) or (
            side == "south" and y == by + height and bx <= x <= bx + width
        ) or (
            side == "west" and x == bx and by <= y <= by + height
        )
        assert touches_core, core["id"]

        for level in core["floors"]:
            plan = plans[f"{core['building']}-{level}"]
            corridor = next(item for item in plan["corridors"] if item["id"] == core["corridor_id"])
            assert corridor["x"] <= x <= corridor["x"] + corridor["width"], core["id"]
            assert corridor["y"] <= y <= corridor["y"] + corridor["height"], core["id"]
            rendered_core = next(item for item in plan["cores"] if item["id"].endswith(core["id"] + ":core"))
            assert [rendered_core["entrance_x"], rendered_core["entrance_y"]] == core["entrance"]


def test_c_emergency_treatment_rooms_have_lobby_and_clinical_doors():
    plan = next(item for item in client.get("/api/campus").json()["maps"] if item["id"] == "C-G")
    corridors = {corridor["id"]: corridor for corridor in plan["corridors"]}
    rooms = {room["id"].removeprefix("c-g-"): room for room in plan["rooms"]}

    for room_id in ("resuscitation", "trauma-bay", "stabilization"):
        room = rooms[room_id]
        doors = room["doors"]
        assert {door["side"] for door in doors} == {"north", "south"}, room_id
        assert {door["corridor_id"] for door in doors} == {"public-triage", "ambulance-clinical"}, room_id

        for door in doors:
            corridor = corridors[door["corridor_id"]]
            x, y = door["x"], door["y"]
            if door["side"] == "north":
                assert y == room["y"] and corridor["y"] + corridor["height"] == y
            else:
                assert y == room["y"] + room["height"] and corridor["y"] == y
            assert corridor["x"] <= x <= corridor["x"] + corridor["width"], room_id


def test_lifts_have_two_opposed_doors_and_connect_both_sides_between_floors():
    source = load_campus_source()
    directory = client.get("/api/campus").json()
    plans = {plan["id"]: plan for plan in directory["maps"]}
    graph = Campus(source)

    for lift in source["lifts"]:
        entrances = lift["entrances"]
        assert len(entrances) == 2, lift["id"]
        assert {entrance["side"] for entrance in entrances} == {"north", "south"}, lift["id"]
        assert {entrance["corridor_id"] for entrance in entrances} == {
            lift["corridor_id"], "west-core-spine" if lift["corridor_id"] == "west-core-link" else "east-core-spine",
        }, lift["id"]

        for level in lift["floors"]:
            plan = plans[f"{lift['building']}-{level}"]
            rendered = next(core for core in plan["cores"] if core["id"] == f"{plan['id']}:{lift['id']}:core")
            assert len(rendered["entrances"]) == 2, plan["id"]
            for entrance, rendered_entrance in zip(entrances, rendered["entrances"], strict=True):
                assert rendered_entrance == {
                    "x": entrance["point"][0], "y": entrance["point"][1], "side": entrance["side"],
                }
                x, y = entrance["point"]
                bx, by, width, height = lift["bounds"]
                touches_core = (
                    entrance["side"] == "north" and y == by and bx <= x <= bx + width
                ) or (
                    entrance["side"] == "south" and y == by + height and bx <= x <= bx + width
                )
                assert touches_core, (plan["id"], lift["id"], entrance)
                corridor = next(item for item in plan["corridors"] if item["id"] == entrance["corridor_id"])
                assert corridor["x"] <= x <= corridor["x"] + corridor["width"], (plan["id"], lift["id"])
                assert corridor["y"] <= y <= corridor["y"] + corridor["height"], (plan["id"], lift["id"])

        first, second = lift["floors"][:2]
        first_id = f"{lift['building']}-{first}:{lift['id']}"
        lift_targets = {
            edge.target for edge in graph.edges[first_id] if edge.kind == "lift"
        }
        assert f"{lift['building']}-{second}:{lift['id']}" in lift_targets
        assert f"{lift['building']}-{second}:{lift['id']}:entrance-1" in lift_targets


def test_public_bridge_corridors_are_clear_of_stair_cores():
    source = load_campus_source()

    for bridge in source["bridges"]:
        if not bridge["public"]:
            continue
        for map_id, corridor_id in zip(bridge["floors"], bridge["corridor_ids"], strict=True):
            floor = floor_source(source, map_id)
            corridor = next(item for item in floor["corridors"] if item["id"] == corridor_id)
            cx, cy, cw, ch = corridor["bounds"]
            building, level = map_id.split("-", 1)
            for stair in source["stairs"]:
                if stair["building"] != building or level not in stair["floors"]:
                    continue
                sx, sy, sw, sh = stair["bounds"]
                overlaps = sx < cx + cw and sx + sw > cx and sy < cy + ch and sy + sh > cy
                assert not overlaps, (map_id, bridge["id"], stair["id"])


def test_inpatient_floors_no_longer_define_separate_visitor_entry_points():
    directory = client.get("/api/campus").json()
    pois = {poi["id"] for poi in directory["pois"]}

    for level in ("3", "4", "5", "6", "7", "8", "9", "10"):
        floor_id = f"B-{level}"
        plan = next(item for item in directory["maps"] if item["id"] == floor_id)
        assert not any("visitor-entry" in poi_id for poi_id in pois if poi_id.startswith(floor_id.lower()))
        assert not any(mark["kind"] == "entry" for mark in plan["marks"])


def test_joined_corridor_rectangles_have_no_internal_outline_edges():
    corridors = [
        {"x": 0, "y": 0, "width": 100, "height": 20, "kind": "main"},
        {"x": 40, "y": -20, "width": 20, "height": 60, "kind": "connector"},
    ]

    edges = Campus._corridor_boundary_segments(corridors)

    assert len(edges) == 12
    assert [40, 0, 40, 20] not in edges
    assert [60, 0, 60, 20] not in edges


def test_every_room_and_amenity_uses_an_adjacent_corridor():
    source = load_campus_source()

    for building, building_data in source["buildings"].items():
        for level, floor in building_data["floors"].items():
            corridor_ids = {corridor["id"] for corridor in floor["corridors"]}
            map_id = f"{building}-{level}"

            for room in floor["rooms"]:
                assert room.get("corridor_id") in corridor_ids, (map_id, room["id"])

            for amenity in floor.get("amenities", []):
                assert amenity.get("corridor_id") in corridor_ids, (map_id, amenity["id"])

            if floor.get("restroom"):
                assert floor.get("restroom_corridor_id") in corridor_ids, map_id

            if level == "G":
                assert floor.get("entry_corridor_id") in corridor_ids, map_id

            if building == "C" and level == "G":
                assert floor.get("ambulance_corridor_id") in corridor_ids, map_id


def test_visible_corridor_names_are_localized_descriptions_not_data_ids():
    source = load_campus_source()

    for building, building_data in source["buildings"].items():
        for level, floor in building_data["floors"].items():
            for corridor in floor["corridors"]:
                assert corridor["label"] != corridor["id"], (building, level, corridor["id"])
                assert not corridor["label"].endswith(("-wing", "-hub", "-link", "-branch")), (
                    building, level, corridor["id"], corridor["label"]
                )


def test_shared_vertical_and_bridge_cores_declare_floor_connections():
    source = load_campus_source()

    for facility in [*source["stairs"], *source["lifts"]]:
        assert facility.get("corridor_id")
        for level in facility["floors"]:
            floor = floor_source(source, f"{facility['building']}-{level}")
            assert facility["corridor_id"] in {corridor["id"] for corridor in floor["corridors"]}

    for bridge in source["bridges"]:
        assert len(bridge.get("corridor_ids", [])) == len(bridge["floors"])
        for map_id, corridor_id in zip(bridge["floors"], bridge["corridor_ids"], strict=True):
            floor = floor_source(source, map_id)
            assert corridor_id in {corridor["id"] for corridor in floor["corridors"]}


def test_functional_wings_use_multiple_corridor_attachments():
    source = load_campus_source()

    for building, building_data in source["buildings"].items():
        for level, floor in building_data["floors"].items():
            room_corridors = {room.get("corridor_id") for room in floor["rooms"]}
            amenity_corridors = {item.get("corridor_id") for item in floor.get("amenities", [])}
            attachments = room_corridors | amenity_corridors
            expected_branches = 3 if len(floor["rooms"]) >= 6 else 2
            assert len(attachments - {None}) >= expected_branches, f"{building}-{level}"


def test_building_entry_and_core_layouts_have_distinct_functional_topologies():
    source = load_campus_source()
    a_ground = floor_source(source, "A-G")
    b_ward = floor_source(source, "B-3")
    c_emergency = floor_source(source, "C-G")

    a_ids = {corridor["id"] for corridor in a_ground["corridors"]}
    b_ids = {corridor["id"] for corridor in b_ward["corridors"]}
    c_ids = {corridor["id"] for corridor in c_emergency["corridors"]}

    assert {"entry-concourse", "registration-wing", "clinic-wing"} <= a_ids
    assert {"nursing-hub", "ward-west-wing", "ward-east-wing"} <= b_ids
    assert {"public-triage", "ambulance-clinical", "rapid-care-branch"} <= c_ids


def test_explicit_corridor_attachment_wins_over_nearest_corridor():
    campus = Campus.__new__(Campus)
    campus.nodes = {
        "room-door": {"id": "room-door", "map_id": "A-G", "x": 110, "y": 190},
    }
    campus.edges = defaultdict(list)
    campus.maps = {"A-G": {"paths": []}}
    corridors = [
        {"id": "upper-wing", "x": 100, "y": 100, "width": 400, "height": 20, "public": True},
        {"id": "lower-wing", "x": 100, "y": 180, "width": 400, "height": 20, "public": True},
    ]

    campus._connect_corridor_network(
        "A-G", corridors, [("room-door", 110, 190, True, "upper-wing")]
    )

    edge = campus.edges["room-door"][0]
    attached_point = campus.nodes[edge.target]
    assert (attached_point["x"], attached_point["y"]) == (110, 110)


def test_corridor_access_connectors_remain_orthogonal_when_they_need_a_bend():
    campus = Campus.__new__(Campus)
    campus.nodes = {
        "room-door": {"id": "room-door", "map_id": "A-G", "x": 520, "y": 190},
    }
    campus.edges = defaultdict(list)
    campus.maps = {"A-G": {"paths": []}}
    corridors = [
        {"id": "upper-wing", "x": 100, "y": 100, "width": 400, "height": 20, "public": True},
        {"id": "lower-wing", "x": 100, "y": 180, "width": 400, "height": 20, "public": True},
    ]

    campus._connect_corridor_network(
        "A-G", corridors, [("room-door", 520, 190, True, "upper-wing")]
    )

    assert campus.nodes["room-door"]["x"] == 520
    assert any(
        first[0] == second[0] or first[1] == second[1]
        for path in campus.maps["A-G"]["paths"]
        for first, second in [path["points"]]
    )
    assert all(
        first[0] == second[0] or first[1] == second[1]
        for path in campus.maps["A-G"]["paths"]
        for first, second in [path["points"]]
    )


def test_access_nodes_without_a_declared_corridor_are_rejected():
    campus = Campus.__new__(Campus)
    campus.nodes = {
        "room-door": {"id": "room-door", "map_id": "A-G", "x": 110, "y": 110},
    }
    campus.edges = defaultdict(list)
    campus.maps = {"A-G": {"paths": []}}
    corridors = [
        {"id": "upper-wing", "x": 100, "y": 100, "width": 400, "height": 20, "public": True},
    ]

    with pytest.raises(ValueError, match="Missing corridor assignment"):
        campus._connect_corridor_network("A-G", corridors, [("room-door", 110, 110, True, None)])


def test_representative_cross_wing_routes_follow_public_connections():
    pharmacy = client.post("/api/routes", json={
        "start_id": "a-g-info",
        "destination_id": "a-g-pharmacy",
        "mode": "walk",
    }).json()
    pediatric_visit = client.post("/api/routes", json={
        "start_id": "a-2-xray",
        "destination_id": "b-8-visit",
        "mode": "wheelchair",
    }).json()
    emergency_triage = client.post("/api/routes", json={
        "start_id": "c-emergency-entry",
        "destination_id": "c-g-triage",
        "mode": "walk",
    }).json()

    assert pharmacy["status"] == "ok"
    assert pediatric_visit["status"] == "ok"
    assert any(step["kind"] == "bridge" for step in pediatric_visit["steps"])
    assert emergency_triage["status"] == "ok"

