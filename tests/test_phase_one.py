from fastapi.testclient import TestClient

from app import app


client = TestClient(app)


def test_floor_plans_do_not_render_short_connector_corridors():
    directory = client.get("/api/campus").json()
    floors = [plan for plan in directory["maps"] if plan["building"]]

    assert len(floors) == 25
    assert all(corridor["kind"] != "branch" for plan in floors for corridor in plan["corridors"])


def test_each_public_floor_has_searchable_visitor_amenities():
    directory = client.get("/api/campus").json()
    floors = {
        plan["id"] for plan in directory["maps"]
        if plan["building"] and not plan["restricted"]
    }
    poi_by_id = {poi["id"]: poi for poi in directory["pois"]}
    room_amenities = [
        (plan, room)
        for plan in directory["maps"]
        for room in plan["rooms"]
        if room["id"] in poi_by_id and poi_by_id[room["id"]]["kind"] in {
            "waiting-area", "family-lounge", "nursing-room", "prayer-room",
            "family-restroom", "cafe", "convenience-store",
        }
    ]
    amenity_marks = [
        (plan, mark)
        for plan in directory["maps"]
        for mark in plan["marks"]
        if mark.get("poi_id")
    ]
    amenity_floors = {plan["id"] for plan, _ in [*amenity_marks, *room_amenities]}

    assert floors <= amenity_floors
    assert len(amenity_marks) + len(room_amenities) >= 40

    for plan, mark in amenity_marks:
        poi = poi_by_id[mark["poi_id"]]
        assert poi["public"]
        assert poi["map_id"] == plan["id"]
        assert poi["name"] == mark["label"]
        assert [poi["x"], poi["y"]] == [mark["x"], mark["y"]]
        assert poi["category"] in {"公共服務", "生活便利", "候診休息", "親子服務", "洗手間"}

    for plan, room in room_amenities:
        poi = poi_by_id[room["id"]]
        assert poi["public"]
        assert poi["map_id"] == plan["id"]
        assert [poi["x"], poi["y"]] == [room["door_x"], room["door_y"]]


def test_visitor_amenities_are_connected_to_public_routes():
    directory = client.get("/api/campus").json()
    room_amenity_kinds = {
        "waiting-area", "family-lounge", "nursing-room", "prayer-room",
        "family-restroom", "cafe", "convenience-store",
    }
    amenity_ids = {
        mark["poi_id"]
        for plan in directory["maps"]
        for mark in plan["marks"]
        if mark.get("poi_id")
    } | {
        room["id"]
        for plan in directory["maps"]
        for room in plan["rooms"]
        if any(poi["id"] == room["id"] and poi["kind"] in room_amenity_kinds for poi in directory["pois"])
    }

    for amenity_id in amenity_ids:
        response = client.post("/api/routes", json={
            "start_id": "bus",
            "destination_id": amenity_id,
            "mode": "walk",
        })
        assert response.status_code == 200, amenity_id
        assert response.json()["status"] in {"ok", "arrived"}, amenity_id


def test_public_registration_points_use_the_public_service_category():
    pois = {poi["id"]: poi for poi in client.get("/api/campus").json()["pois"]}

    assert pois["b-8-visit"]["category"] == "公共服務"
