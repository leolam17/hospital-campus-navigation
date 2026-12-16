import pytest
from fastapi.testclient import TestClient

from app import app

client = TestClient(app)
BASE = dict(start_id="a-b1-parking", destination_id="b-8-visit", mode="wheelchair")


def route(**overrides):
    return client.post("/api/routes", json=BASE | overrides)


def facilities(result):
    return {step["facility_id"] for step in result["steps"] if step["facility_id"]}


def test_directory_has_every_floor():
    directory = client.get("/api/campus").json()
    assert [len([f for f in directory["maps"] if f["building"] == b]) for b in "ABC"] == [8, 11, 6]
    assert len(directory["maps"]) == 26


def test_every_floor_has_explicit_room_and_corridor_geometry():
    floors = [plan for plan in client.get("/api/campus").json()["maps"] if plan["building"]]

    assert len(floors) == 25
    signatures = set()
    for floor in floors:
        assert floor["corridors"], floor["id"]
        for corridor in floor["corridors"]:
            assert corridor["width"] > 0 and corridor["height"] > 0, floor["id"]
        for room in floor["rooms"]:
            assert room["width"] > 0 and room["height"] > 0, (floor["id"], room["id"])
            assert room["x"] <= room["door_x"] <= room["x"] + room["width"], (floor["id"], room["id"])
            assert room["y"] <= room["door_y"] <= room["y"] + room["height"], (floor["id"], room["id"])
        signatures.add(tuple((room["id"], room["x"], room["y"], room["width"], room["height"])
                             for room in floor["rooms"]))
    assert len(signatures) == len(floors)


def test_room_search_points_match_floor_door_locations():
    directory = client.get("/api/campus").json()
    poi_by_id = {poi["id"]: poi for poi in directory["pois"]}

    for floor in directory["maps"]:
        if not floor["building"]:
            continue
        for room in floor["rooms"]:
            poi = poi_by_id[room["id"]]
            assert poi["map_id"] == floor["id"]
            assert [poi["x"], poi["y"]] == [room["door_x"], room["door_y"]]


@pytest.mark.parametrize("level", range(3, 11))
def test_inpatient_wards_and_nurse_stations_are_direct_public_destinations(level):
    floor_id = f"B-{level}"
    directory = client.get("/api/campus").json()
    pois = {poi["id"]: poi for poi in directory["pois"]}
    floor = next(item for item in directory["maps"] if item["id"] == floor_id)
    ward_ids = [f"{floor_id.lower()}-ward", f"{floor_id.lower()}-ward-east"]
    nurse_id = f"{floor_id.lower()}-nurses"

    assert all(pois[ward_id]["public"] for ward_id in ward_ids)
    assert pois[nurse_id]["public"]
    assert not any(poi_id.startswith(floor_id.lower()) and "visitor-entry" in poi_id for poi_id in pois)
    assert not any(mark["kind"] == "entry" for mark in floor["marks"])

    for destination_id in [*ward_ids, nurse_id]:
        result = route(start_id="bus", destination_id=destination_id).json()
        assert result["status"] == "ok", destination_id
        assert result["destination_map"] == floor_id, destination_id
        assert result["segments"][-1]["points"][-1] == [
            pois[destination_id]["x"], pois[destination_id]["y"],
        ], destination_id
    assert floor["floor_type"] == "inpatient-ward"


def test_restricted_logistics_floor_keeps_nonpublic_stairway_mark():
    directory = client.get("/api/campus").json()
    floor = next(item for item in directory["maps"] if item["id"] == "C-B1")
    poi_maps = {poi["map_id"] for poi in directory["pois"] if poi["public"]}
    stairs = next(mark for mark in floor["marks"] if mark["kind"] == "stairs")

    assert floor["restricted"]
    assert not stairs["public"]
    assert "C-B1" not in poi_maps


def test_demo_closure_sequence():
    normal = route().json()
    assert normal["status"] == "ok"
    assert normal["start_map"] == "A-B1"
    assert normal["destination_map"] == "B-8"
    assert facilities(normal) == {"a-lift", "public-bridge", "b-high-lift"}

    changed = route(closed_facility_ids=["public-bridge"]).json()
    assert changed["status"] == "ok"
    assert any(segment["map_id"] == "campus" for segment in changed["segments"])
    assert facilities(changed) == {"a-lift", "b-high-lift"}
    assert changed["seconds"] > normal["seconds"]

    blocked = route(closed_facility_ids=["public-bridge", "b-high-lift"]).json()
    assert blocked["status"] == "no_route"
    assert blocked["steps"] == blocked["segments"] == []
    assert blocked["help_id"] == "a-g-info"
    assert blocked["blocking_facility_ids"] == ["b-high-lift"]
    assert route().json() == normal


def test_route_distance_uses_virtual_map_scale_and_excludes_elevator_travel():
    result = route(start_id="bus", destination_id="b-8-visit", mode="walk").json()

    assert result["status"] == "ok"
    assert 250 <= result["distance_m"] <= 450
    assert result["baseline_distance_m"] == result["distance_m"]
    assert result["additional_distance_m"] == 0
    assert sum(step["distance_m"] for step in result["steps"]) == pytest.approx(result["distance_m"])
    assert all(step["distance_m"] == 0 for step in result["steps"] if step["kind"] == "lift")


def test_stair_route_includes_vertical_walking_distance():
    result = route(mode="walk", closed_facility_ids=["b-high-lift"]).json()

    assert result["status"] == "ok"
    stairs = [step for step in result["steps"] if step["kind"] == "stairs"]
    assert stairs
    assert all(step["distance_m"] > 0 for step in stairs)
    assert result["distance_m"] == pytest.approx(sum(step["distance_m"] for step in result["steps"]))


def test_route_time_delta_compares_the_same_trip_with_all_facilities_open():
    normal = route().json()
    detour = route(closed_facility_ids=["public-bridge"]).json()

    assert normal["baseline_seconds"] == normal["seconds"]
    assert normal["additional_seconds"] == 0
    assert detour["baseline_seconds"] == normal["seconds"]
    assert detour["seconds"] > normal["seconds"]
    assert detour["additional_seconds"] == detour["seconds"] - normal["seconds"]
    assert normal["baseline_distance_m"] == normal["distance_m"]
    assert detour["baseline_distance_m"] == normal["distance_m"]
    assert detour["additional_distance_m"] == pytest.approx(detour["distance_m"] - normal["distance_m"])


def test_walking_can_take_the_stairs():
    result = route(mode="walk", closed_facility_ids=["b-high-lift"]).json()
    assert result["status"] == "ok"
    assert any(step["kind"] == "stairs" for step in result["steps"])
    assert any(step["wheelchair_status"] == "blocked" for step in result["steps"])


def test_wheelchair_route_uses_verified_virtual_accessibility_design():
    result = route().json()

    assert result["wheelchair_accessibility"] == {
        "status": "verified",
        "unverified_steps": 0,
    }
    assert all(step["wheelchair_status"] == "verified" for step in result["steps"])


def test_wheelchair_routing_rejects_known_blocked_routes():
    result = route(closed_facility_ids=["b-high-lift"]).json()

    assert result["status"] == "no_route"


def test_no_route_keeps_baseline_time_but_has_no_detour_delta():
    result = route(closed_facility_ids=["public-bridge", "b-high-lift"]).json()

    assert result["status"] == "no_route"
    assert result["baseline_seconds"] == route().json()["seconds"]
    assert result["distance_m"] is None
    assert result["additional_seconds"] is None
    assert result["baseline_distance_m"] == route().json()["distance_m"]
    assert result["additional_distance_m"] is None


def test_every_public_place_has_an_origin_category():
    places = client.get("/api/campus").json()["pois"]
    categories = {poi["id"]: poi.get("origin_category") for poi in places if poi["public"]}

    assert categories["bus"] == "交通與入口"
    assert categories["a-main-entry"] == "交通與入口"
    assert categories["a-b1-parking"] == "停車場"
    assert categories["a-b1-pay"] == "停車場"
    assert categories["b-8-visit"] == "院內服務"
    assert all(categories.values())


def test_public_ed_entrance():
    result = route(start_id="bus", destination_id="c-g-triage").json()
    assert result["status"] == "ok"
    assert "c-emergency-entry" in result["node_ids"]
    assert "ambulance" not in result["node_ids"]


def test_public_route_cannot_shortcut_through_staff_bridge():
    result = route(start_id="a-3-rehab", destination_id="c-3-family").json()
    assert result["status"] == "ok"
    assert any(segment["map_id"] == "campus" for segment in result["segments"])
    assert "staff-bridge" not in facilities(result)


@pytest.mark.parametrize("overrides", [
    {"start_id": "unknown"},
    {"destination_id": "c-3-icu"},
    {"closed_facility_ids": ["unknown"]},
    {"closed_facility_ids": ["staff-bridge"]},
    {"mode": "fly"},
])
def test_invalid_input_is_reported(overrides):
    assert route(**overrides).status_code == 422


def test_already_arrived():
    result = route(destination_id=BASE["start_id"]).json()
    assert result["status"] == "arrived"
    assert result["seconds"] == 0


def test_every_public_destination_is_reachable_by_wheelchair():
    directory = client.get("/api/campus").json()
    for poi in directory["pois"]:
        if poi["public"]:
            assert poi["wheelchair_status"] == "verified"
            result = route(start_id="bus", destination_id=poi["id"]).json()
            assert result["status"] in {"ok", "arrived"}, poi["id"]
            assert all(step["kind"] != "stairs" for step in result["steps"])


def test_public_floors_have_searchable_restrooms_connected_to_the_corridor():
    directory = client.get("/api/campus").json()
    restrooms = {poi["map_id"]: poi for poi in directory["pois"] if poi["kind"] == "restroom"}
    floors = {floor["id"]: floor for floor in directory["maps"] if floor["building"] and not floor["restricted"]}
    assert restrooms.keys() == floors.keys()
    for floor_id, restroom in restrooms.items():
        assert restroom["public"] and {"廁所", "洗手間", "WC"} <= set(restroom["aliases"])
        room = next(room for room in floors[floor_id]["rooms"] if room["id"] == restroom["id"])
        assert [room["door_x"], room["door_y"]] == [restroom["x"], restroom["y"]]
        doors = client.post("/api/routes", json=BASE | {"start_id": "bus", "destination_id": restroom["id"]}).json()
        assert doors["status"] == "ok" and doors["segments"][-1]["points"][-1] == [room["door_x"], room["door_y"]]
