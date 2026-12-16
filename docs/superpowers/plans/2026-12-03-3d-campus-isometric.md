# 3D 院區斜角立體地圖 Implementation Plan

> **For agentic workers:** Use this plan task by task with review checkpoints.

**Goal:** 改造院區 3D 總覽，使其呈現參考圖片中的斜角醫院導覽風格，並保留現有樓層選擇、房間選取和路線互動。

**Architecture:** 延伸現有 `Campus3D.tsx` 的 SVG 等距投影和院區幾何資料。新增草地、道路、行人通道及建築房間色塊的場景繪製，調整樓層和設施標籤，再完善桌面和手機控制器樣式。API 和院區 JSON 維持現有介面。

**Tech Stack:** React 18, TypeScript 5.9, SVG, CSS, FastAPI.

## Global Constraints

- 沿用現有 `campus.json`、`Campus` 目錄資料和路線 API。
- 受限樓層、病房和職員通道仍不可作為訪客路線節點。
- 2D 平面圖維持現有互動和樣式。
- UI 標籤只呈現現有院區資料，不新增虛構科室或位置。
- 3D 控制器須在桌面及手機寬度可操作。

---

## File Structure

- Modify `frontend/src/Campus3D.tsx` for scene projection, ground, buildings, room geometry, labels, facility markers, routes and controls.
- Modify `frontend/src/style.css` for the 3D visual palette, terrain, roads, floor slabs, room zones, labels and responsive controls.
- Modify `frontend/src/model.ts` only if the rendering needs a missing typed display field. Existing API types should otherwise remain intact.
- Modify `frontend/src/FloorSelector.tsx` only if a small integration adjustment is required to keep current floor selection behavior.
- Do not change `campus.json`, `campus.py` or `app.py` unless the current directory data demonstrably cannot render a specified existing feature.

## Task 1: Reshape the Campus Ground

**Files:**
- Modify `frontend/src/Campus3D.tsx`
- Modify `frontend/src/style.css`

- [x] Replace the plain ground polygon with layered terrain areas using the existing campus coordinate space.
- [x] Render the existing outdoor road and walking paths with road edges, lane markings and clear pedestrian surfaces.
- [x] Add restrained building forecourts and grounds so building footprints remain readable.
- [x] Run `npm run build` from `frontend` and inspect the existing 3D overview in the local browser.

## Task 2: Render Building Floors and Room Zones

**Files:**
- Modify `frontend/src/Campus3D.tsx`
- Modify `frontend/src/style.css`

- [x] Project each floor's corridor polygons and room rectangles onto the building footprint in overview mode.
- [x] Apply existing `roomZone` categories to room polygons and preserve restricted-room hatching.
- [x] Preserve current floor heights and slab side walls so the 25 floors remain distinguishable.
- [x] Keep route floors highlighted and unrelated building surfaces visually quieter.
- [x] Run `npm run build` and inspect A, B and C building footprints in overview mode.

## Task 3: Improve 3D Labels and Facility Markers

**Files:**
- Modify `frontend/src/Campus3D.tsx`
- Modify `frontend/src/style.css`

- [x] Keep overview labels to building names, public entrances and major transfer facilities.
- [x] In selected-floor mode show room labels when the projected room has enough space, with destination and restroom labels at higher priority.
- [x] Render elevators, stairs, bridges and entries with fixed-size icon markers using the existing Icon component.
- [x] Preserve click and keyboard activation for public destinations and floor slabs.
- [x] Verify B-8 ward visitor access, restroom labels and restricted ward styling in 3D floor mode.

## Task 4: Align Route Overlay and Closure States

**Files:**
- Modify `frontend/src/Campus3D.tsx`
- Modify `frontend/src/style.css`

- [x] Render route segments with a high-contrast line and light casing over terrain and floor surfaces.
- [x] Keep origin, destination, transfer facility and route waypoint labels visible at the overview scale.
- [x] Render closed bridge and elevator states on their markers while preserving existing closure-triggered recalculation.
- [x] Verify the normal wheelchair demo, public bridge closure detour and high-rise elevator no-route scenario.

## Task 5: Add Map-Oriented Controls and Responsive Layout

**Files:**
- Modify `frontend/src/Campus3D.tsx`
- Modify `frontend/src/style.css`
- Modify `frontend/src/FloorSelector.tsx` only if integration changes are required.

- [x] Add a compass or north indicator and explicit reset-view control to the overview controls.
- [x] Keep zoom controls keyboard accessible and prevent pointer gestures from activating map features.
- [x] Place floor selection and map controls so they remain reachable without covering destinations on mobile.
- [x] Inspect the overview and one selected floor at desktop and mobile viewport sizes.

## Task 6: Final Verification

**Files:**
- No additional source changes unless verification reveals a defect.

- [x] Run `npm run build` from `frontend`.
- [x] Run `/Users/linxiaohong/anaconda3/bin/python -m pytest -q` from the project root.
- [x] Inspect the overview, A-2, B-8 and C-B1 in the browser.
- [x] Confirm the 3D scene uses existing room, restroom, visitor access, restricted area and route data.
- [x] Review the final changed-file list and report any browser or viewport verification gap.

## Spec Coverage

- Ground, roads and walking paths: Task 1.
- Three building masses and floor heights: Task 2.
- Room categories and restricted zones: Task 2.
- Facility icons and label priority: Task 3.
- Route line, endpoints, transfers and closures: Task 4.
- Floor selection, zoom, rotation, reset and responsive layout: Task 5.
- Build, route regression suite and floor review: Task 6.
