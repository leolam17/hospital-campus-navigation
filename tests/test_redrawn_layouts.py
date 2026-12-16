from fastapi.testclient import TestClient

from app import app


client = TestClient(app)


PUBLIC_CLINICAL_DESTINATIONS = {
    "a-1-cardiology": "門診",
    "a-1-respiratory": "門診",
    "a-1-gastroenterology": "門診",
    "a-2-xray": "檢查",
    "a-2-ultrasound": "檢查",
    "a-2-mammography": "檢查",
    "a-2-ecg": "檢查",
    "a-3-dialysis": "治療",
    "a-4-ent": "門診",
    "a-4-ophthalmology": "門診",
    "a-4-dermatology": "門診",
    "a-4-urology": "門診",
    "a-5-prenatal": "門診",
    "a-5-fetal-ultrasound": "檢查",
    "a-5-vaccination": "治療",
    "a-6-infusion": "治療",
    "a-6-minor-procedure": "治療",
    "b-9-inpatient-rehab": "治療",
    "c-g-fast-track": "急症服務",
    "c-1-emergency-xray": "檢查",
    "c-1-emergency-ct": "檢查",
    "c-1-emergency-ultrasound": "檢查",
}


def test_redesigned_clinical_destinations_are_searchable_and_routeable():
    directory = client.get("/api/campus").json()
    pois = {poi["id"]: poi for poi in directory["pois"]}

    for poi_id, category in PUBLIC_CLINICAL_DESTINATIONS.items():
        poi = pois[poi_id]
        assert poi["public"]
        assert poi["category"] == category
        assert poi["map_id"] in {plan["id"] for plan in directory["maps"]}
        result = client.post("/api/routes", json={
            "start_id": "bus",
            "destination_id": poi_id,
            "mode": "wheelchair",
        })
        assert result.status_code == 200, poi_id
        assert result.json()["status"] in {"ok", "arrived"}, poi_id


def test_operating_and_central_lab_rooms_are_restricted():
    directory = client.get("/api/campus").json()
    pois = {poi["id"]: poi for poi in directory["pois"]}

    for poi_id in ("a-3-central-lab", "b-7-delivery", "b-7-newborn", "c-2-operating-theater", "c-3-pacu"):
        assert not pois[poi_id]["public"]


def test_redrawn_rooms_stay_inside_the_floor_and_do_not_overlap():
    directory = client.get("/api/campus").json()

    for plan in directory["maps"]:
        if not plan["building"]:
            continue
        rooms = [room for room in plan["rooms"] if room["kind"] == "room"]
        for room in rooms:
            assert 0 <= room["x"] < room["x"] + room["width"] <= plan["width"], (plan["id"], room)
            assert 0 <= room["y"] < room["y"] + room["height"] <= plan["height"], (plan["id"], room)
            assert room["x"] <= room["door_x"] <= room["x"] + room["width"], (plan["id"], room)
            assert room["y"] <= room["door_y"] <= room["y"] + room["height"], (plan["id"], room)

        for index, first in enumerate(rooms):
            for second in rooms[index + 1:]:
                overlap_x = first["x"] < second["x"] + second["width"] and second["x"] < first["x"] + first["width"]
                overlap_y = first["y"] < second["y"] + second["height"] and second["y"] < first["y"] + first["height"]
                assert not (overlap_x and overlap_y), (plan["id"], first["id"], second["id"])

        for shape in [*plan["cores"], *plan["alcoves"]]:
            for room in rooms:
                overlap_x = shape["x"] < room["x"] + room["width"] and room["x"] < shape["x"] + shape["width"]
                overlap_y = shape["y"] < room["y"] + room["height"] and room["y"] < shape["y"] + shape["height"]
                assert not (overlap_x and overlap_y), (plan["id"], shape["id"], room["id"])


def test_each_inpatient_floor_has_separate_ward_wings():
    directory = client.get("/api/campus").json()
    floors = {plan["id"] for plan in directory["maps"] if plan["building"] == "B" and plan["level"] in {"3", "4", "5", "6", "7", "8", "9", "10"}}
    room_ids = {room["id"] for plan in directory["maps"] for room in plan["rooms"]}

    assert floors == {f"B-{level}" for level in range(3, 11)}
    assert all(floor.lower() + "-ward-east" in room_ids for floor in floors)


def test_each_floor_has_a_connected_multi_axis_corridor_network():
    directory = client.get("/api/campus").json()

    for plan in directory["maps"]:
        if not plan["building"]:
            continue

        horizontal = [corridor for corridor in plan["corridors"] if corridor["width"] > corridor["height"]]
        vertical = [corridor for corridor in plan["corridors"] if corridor["height"] > corridor["width"]]
        assert len(horizontal) >= 2, plan["id"]
        assert vertical, plan["id"]
        assert all(
            path["points"][0][0] == path["points"][1][0] or
            path["points"][0][1] == path["points"][1][1]
            for path in plan["paths"]
        ), plan["id"]


def test_each_floor_has_two_separate_stair_cores():
    directory = client.get("/api/campus").json()

    for plan in directory["maps"]:
        if not plan["building"]:
            continue

        stairs = [mark for mark in plan["marks"] if mark["kind"] == "stairs"]
        assert len(stairs) >= 2, plan["id"]
        assert len({(mark["x"], mark["y"]) for mark in stairs}) >= 2, plan["id"]
        assert len([core for core in plan["cores"] if core["kind"] == "stairs"]) >= 2, plan["id"]


def test_b_and_c_ground_floor_entries_match_each_buildings_arrival_zone():
    directory = client.get("/api/campus").json()
    expected = {"B-G": (500, 477), "C-G": (770, 119)}

    for map_id, position in expected.items():
        floor = next(plan for plan in directory["maps"] if plan["id"] == map_id)
        entry = next(mark for mark in floor["marks"] if mark["id"] == f"{map_id}:entry")
        assert (entry["x"], entry["y"]) == position


def test_b_and_c_public_entries_use_their_exterior_vestibules_and_reach_the_floor():
    directory = client.get("/api/campus").json()
    expected = {
        "B-G": ("public-entry-vestibule", (482, 357, 36, 123), "b-inpatient-entry", "b-g-admission"),
        "C-G": ("public-entry-vestibule", (752, 116, 36, 111), "c-emergency-entry", "c-g-triage"),
    }

    for map_id, (corridor_id, bounds, start_id, destination_id) in expected.items():
        floor = next(plan for plan in directory["maps"] if plan["id"] == map_id)
        corridor = next(item for item in floor["corridors"] if item["id"] == corridor_id)
        assert (corridor["x"], corridor["y"], corridor["width"], corridor["height"]) == bounds

        route = client.post("/api/routes", json={
            "start_id": start_id,
            "destination_id": destination_id,
            "mode": "walk",
        }).json()
        assert route["status"] == "ok"
        assert f"{map_id}:entry" in route["node_ids"]


def test_a_ground_public_entry_sits_on_the_south_facade_and_joins_the_public_concourse():
    directory = client.get("/api/campus").json()
    floor = next(plan for plan in directory["maps"] if plan["id"] == "A-G")
    entry = next(mark for mark in floor["marks"] if mark["id"] == "A-G:entry")
    vestibule = next(corridor for corridor in floor["corridors"]
                     if corridor["id"] == "public-entry-vestibule")

    assert (entry["x"], entry["y"]) == (700, 477)
    assert (vestibule["x"], vestibule["y"], vestibule["width"], vestibule["height"]) == (640, 338, 120, 139)

    route = client.post("/api/routes", json={
        "start_id": "a-main-entry",
        "destination_id": "a-g-info",
        "mode": "walk",
    }).json()
    assert route["status"] == "ok"
    assert "A-G:entry" in route["node_ids"]
    assert "A-G" in {segment["map_id"] for segment in route["segments"]}


def test_c_emergency_entry_aligns_with_the_north_facade_position_in_the_site_map():
    directory = client.get("/api/campus").json()
    entry = next(poi for poi in directory["pois"] if poi["id"] == "c-emergency-entry")

    assert (entry["x"], entry["y"]) == (855, 406)


def test_public_water_fountains_are_placed_at_explicit_positions():
    directory = client.get("/api/campus").json()
    water_points = [poi for poi in directory["pois"] if poi["kind"] == "water-fountain" and poi["public"]]
    map_ids = {plan["id"] for plan in directory["maps"] if plan["building"] and not plan["restricted"]}

    assert {poi["map_id"] for poi in water_points} == map_ids
    assert all(poi["y"] != 296 for poi in water_points)
    for poi in water_points:
        floor = next(plan for plan in directory["maps"] if plan["id"] == poi["map_id"])
        assert any(alcove["kind"] == "water-fountain" for alcove in floor["alcoves"])


def test_vertical_cores_remain_aligned_on_every_served_floor():
    directory = client.get("/api/campus").json()

    for facility in directory["facilities"]:
        if facility["kind"] not in {"lift", "stairs"}:
            continue
        identifier = facility["id"]
        floor_ids = facility["floors"]
        assert floor_ids
        coordinates = {
            (mark["x"], mark["y"])
            for plan in directory["maps"] if plan["id"] in {
                f"{facility['building']}-{level}" for level in floor_ids
            }
            for mark in plan["marks"] if mark.get("facility_id") == identifier or mark["id"].endswith(identifier)
        }
        assert len(coordinates) == 1, identifier

    for building in ("A", "B", "C"):
        floors = [plan for plan in directory["maps"] if plan["building"] == building]
        for core_id in ("stairs-west", "stairs-east"):
            coordinates = {
                (mark["x"], mark["y"])
                for plan in floors for mark in plan["marks"]
                if mark["id"].endswith(core_id)
            }
            assert len(coordinates) == 1, (building, core_id)


def test_same_floor_route_connects_the_room_doors_through_a_public_concourse():
    result = client.post("/api/routes", json={
        "start_id": "a-1-cardiology",
        "destination_id": "a-1-gastroenterology",
        "mode": "walk",
    }).json()
    points = result["segments"][0]["points"]
    pois = {poi["id"]: poi for poi in client.get("/api/campus").json()["pois"]}

    assert result["status"] == "ok"
    assert len({point[1] for point in points}) >= 3
    assert points[0] == [pois["a-1-cardiology"]["x"], pois["a-1-cardiology"]["y"]]
