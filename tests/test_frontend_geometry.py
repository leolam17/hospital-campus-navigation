from pathlib import Path


FRONTEND = Path(__file__).parents[1] / "frontend" / "src"


def test_three_dimensional_core_buttons_have_separate_layout_styles():
    component = (FRONTEND / "Campus3D.tsx").read_text(encoding="utf-8")
    stylesheet = (FRONTEND / "style.css").read_text(encoding="utf-8")

    assert '"scene-facility-button"' in component
    assert ".scene-facility-button {" in stylesheet


def test_floor_map_supports_custom_footprints_oriented_doors_and_wrapped_labels():
    component = (FRONTEND / "MapView.tsx").read_text(encoding="utf-8")
    model = (FRONTEND / "model.ts").read_text(encoding="utf-8")

    assert "plan.footprint" in component
    assert "door_side" in component
    assert "label_lines" in component
    assert "show_label !== false" in component
    assert "footprint?: Point[]" in model


def test_corridor_union_edges_replace_overlapping_rectangle_borders_in_2d_and_3d():
    map_component = (FRONTEND / "MapView.tsx").read_text(encoding="utf-8")
    scene_component = (FRONTEND / "Campus3D.tsx").read_text(encoding="utf-8")
    model = (FRONTEND / "model.ts").read_text(encoding="utf-8")
    stylesheet = (FRONTEND / "style.css").read_text(encoding="utf-8")

    assert "corridor_edges?: [number, number, number, number][]" in model
    assert "plan.corridor_edges?.map" in map_component
    assert "floor.corridor_edges?.map" in scene_component
    assert 'className={"corridor-fill corridor corridor-' in map_component
    assert 'className="corridor-boundary"' in map_component
    assert ".corridor-fill" in stylesheet
    assert '.plan-svg[data-map-id="A-6"] .corridor' not in stylesheet


def test_stair_and_lift_entrances_show_a_gap_and_direction_in_2d_and_3d():
    map_component = (FRONTEND / "MapView.tsx").read_text(encoding="utf-8")
    scene_component = (FRONTEND / "Campus3D.tsx").read_text(encoding="utf-8")
    model = (FRONTEND / "model.ts").read_text(encoding="utf-8")

    assert "entrance_x?: number" in model
    assert "entrance_y?: number" in model
    assert 'entrance_side?: "north" | "east" | "south" | "west"' in model
    assert "coreEntranceGeometries(core)" in map_component
    assert 'className="core-entry-gap"' in map_component
    assert 'className="core-entry-direction"' in map_component
    assert "coreEntranceGeometries(core)" in scene_component
    assert 'className="scene-core-entry-gap"' in scene_component
    assert 'className="scene-core-entry-direction"' in scene_component


def test_3d_public_entry_uses_a_distinct_compact_map_label():
    scene_component = (FRONTEND / "Campus3D.tsx").read_text(encoding="utf-8")
    stylesheet = (FRONTEND / "style.css").read_text(encoding="utf-8")

    assert "public-entry-marker" in scene_component
    assert ".scene-floor-place-marker.public-entry-marker {" in stylesheet


def test_floor_plan_has_a_schematic_scale_bar():
    component = (FRONTEND / "MapView.tsx").read_text(encoding="utf-8")

    assert 'className="map-scale"' in component
    assert "圖面單位" in component


def test_room_doors_render_as_multiple_openings_in_2d_and_3d():
    map_component = (FRONTEND / "MapView.tsx").read_text(encoding="utf-8")
    scene_component = (FRONTEND / "Campus3D.tsx").read_text(encoding="utf-8")
    model = (FRONTEND / "model.ts").read_text(encoding="utf-8")

    assert "doors?: { x: number; y: number; side:" in model
    assert "const doors = room.doors ??" in map_component
    assert "doors.map((door, index) =>" in map_component
    assert "room.doors" in scene_component
    assert "scene-room-walls" in scene_component


def test_elevator_core_doors_render_on_both_sides_in_2d_and_3d():
    map_component = (FRONTEND / "MapView.tsx").read_text(encoding="utf-8")
    scene_component = (FRONTEND / "Campus3D.tsx").read_text(encoding="utf-8")
    model = (FRONTEND / "model.ts").read_text(encoding="utf-8")

    assert "entrances?: { x: number; y: number; side:" in model
    assert "coreEntranceGeometries(core)" in map_component
    assert "coreEntranceGeometries(core)" in scene_component


def test_walking_corridors_use_one_fill_color_in_both_views():
    stylesheet = (FRONTEND / "style.css").read_text(encoding="utf-8")

    assert ".corridor-fill.corridor-main," in stylesheet
    assert ".corridor-fill.corridor-pedestrian" in stylesheet
    assert ".scene-corridor.corridor-main," in stylesheet
    assert ".scene-corridor.corridor-pedestrian" in stylesheet


def test_room_label_font_size_fits_the_room_width():
    component = (FRONTEND / "MapView.tsx").read_text(encoding="utf-8")

    assert "const labelFontSize = Math.min" in component
    assert "room.width - 12" in component
    assert "fontSize: labelFontSize" in component


def test_3d_room_labels_are_clipped_to_their_projected_room_polygons():
    component = (FRONTEND / "Campus3D.tsx").read_text(encoding="utf-8")

    assert 'clipPathUnits="userSpaceOnUse"' in component
    assert 'className={room.id === destination?.id ? "scene-room-label-svg destination" : "scene-room-label-svg"}' in component
    assert "fontSize={fontSize}" in component
    assert 'clipPath={`url(#${room.id}-label-clip)`}' in component


def test_wheelchair_route_explains_virtual_accessibility_design():
    component = (FRONTEND / "main.tsx").read_text(encoding="utf-8")

    assert "虛構院區無障礙配置" in component
    assert "排除樓梯及限制通道" in component
