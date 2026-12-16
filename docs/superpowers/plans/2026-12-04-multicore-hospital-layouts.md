# Multi-Core Hospital Floor Layouts Implementation Plan

> **For agentic workers:** Execute the plan task-by-task in this session. Keep route and map geometry in sync.

**Goal:** Redraw all 25 indoor floors across buildings A, B, and C as distinct, function-led, multi-branch hospital layouts with truthful route connectivity.

**Architecture:** Keep the fictional three-building program, floor inventory, destination IDs, existing accessibility and closure behavior, 1000×560 coordinate space, and shared 2D/3D map data. Replace the repeated long-spine floor layout with building- and floor-specific corridor networks. Add explicit room-to-corridor attachment data and use it when constructing routing edges, so route lines follow the drawn doors and corridors.

**Tech Stack:** Python 3.14, FastAPI, JSON campus data, React, TypeScript, SVG, pytest, Vite.

## Global Constraints

- Keep all 25 floors, the existing building functions, public destination IDs, aliases, and facility identifiers.
- Keep two stair cores per building and align every lift and stair core across the floors it serves.
- Keep public, restricted, ambulance, logistics, pedestrian, and vehicle access semantics intact.
- Keep the existing map coordinate space at 1000×560 and derive both 2D and 3D geometry from the same API data.
- Every room entrance, restroom, amenity, public entrance, vertical core, bridge landing, and ambulance entry must connect to its declared adjacent corridor. Final routing must not choose a different corridor by proximity.
- Keep the existing visual system and map controls. Change geometry labels only where needed to identify real branches and hubs.
- Run Python tests with `.venv/bin/python -m pytest -q` and frontend checks with `npm run build` from `frontend/`.

---

### Task 1: Lock floor topology and attachment behavior with tests

**Files:**
- Create: `tests/test_multicore_layouts.py`
- Modify: `tests/test_routes.py` only if route assertions need reusable destination coverage

**Interfaces:**
- Consumes: `Campus.directory()`, `Campus.nodes`, `Campus.edges`, and the current `/api/routes` response.
- Produces: tests that define explicit corridor attachment, distinct building topology, aligned cores, and representative route paths.

- [x] Assert every existing indoor floor has a non-linear public corridor graph with at least one branch junction and more than one functional access branch.
- [x] Assert every room declares a corridor ID that exists on its floor, and every generated room-door edge attaches to that corridor's node network.
- [x] Assert A, B, and C use different topology signatures, while B's ward floors share stable core positions and have distinct ward/service zoning.
- [x] Assert entry, bridge, lift, stair, and room-door route geometry stays axis-aligned and drawn within the declared floor network.
- [x] Add a focused synthetic floor test in which a room is deliberately nearer to the wrong corridor and assert that its explicit corridor ID determines the route attachment.
- [x] Add representative route tests for A G information-to-pharmacy, B 2F bridge-to-8F pediatric visit registration, and C G public emergency entry-to-triage.
- [x] Run `.venv/bin/python -m pytest tests/test_multicore_layouts.py -q` and confirm the layout assertions fail against current data and the synthetic attachment test fails against the current nearest-corridor model.

### Task 2: Add explicit corridor attachments to the route graph

**Files:**
- Modify: `campus.py`
- Test: `tests/test_multicore_layouts.py`, `tests/test_routes.py`

**Interfaces:**
- Consumes: per-floor corridor IDs and per-room or amenity `corridor_id` values.
- Produces: `_connect_corridor_network(map_id, corridors, access_nodes)` that attaches explicitly assigned access nodes to the selected corridor and validates unknown corridor IDs.

- [x] Extend access-node records to carry an optional corridor ID while preserving entrances, lifts, stairs, bridges, amenities, and room doors.
- [x] Attach any access node with an explicit corridor ID to the declared corridor instead of selecting the geometrically nearest corridor.
- [x] During migration, retain nearest-corridor fallback only for floor data that has not yet been redrawn. Reject any declared but invalid corridor ID.
- [x] Support room and amenity `corridor_id`, floor-level `restroom_corridor_id`, `entry_corridor_id`, and `ambulance_corridor_id`, global stair/lift `corridor_id`, and per-floor bridge `corridor_ids`.
- [x] Draw the door-to-corridor connector as part of `plan.paths` so rendered route lines coincide with the actual room door and public circulation network.
- [x] Run the synthetic explicit-attachment test and existing route suite. The all-floor layout assertions remain red until Tasks 3–5 supply the new floor data.

### Task 3: Redraw A building's eight floors

**Files:**
- Modify: `campus.json`
- Test: `tests/test_multicore_layouts.py`, `tests/test_redrawn_layouts.py`

**Interfaces:**
- Consumes: the explicit corridor attachment contract from Task 2.
- Produces: A-B1, A-G, and A-1 through A-6 with a pedestrian-to-core parking layout, branching public entry hall, specialty wings, diagnostic imaging zone, separate lab/dialysis/rehab zones, women-and-children pods, and a staged day-treatment/endoscopy layout.

- [x] Reposition A's rooms, doors, corridors, public entry, two stairs, visitor lift, and bed/service lift without changing public POI IDs.
- [x] Give every room and amenity an explicit adjacent corridor ID, and set corridor IDs for generated restrooms, entrances, stairs, lifts, and bridge landings.
- [x] Keep vehicle lanes disconnected from public pedestrian routes and keep central-lab access restricted.
- [x] Run the A-floor geometry and representative route tests before proceeding.

### Task 4: Redraw B building's eleven floors

**Files:**
- Modify: `campus.json`
- Test: `tests/test_multicore_layouts.py`, `tests/test_redrawn_layouts.py`

**Interfaces:**
- Consumes: the explicit corridor attachment contract from Task 2.
- Produces: B-G, B-1, B-2, and B-3 through B-10 with a visitor/bridge arrival hub, separate ward wings around nurse/support nodes, and function-specific maternity, pediatric, rehabilitation, and isolation layouts.

- [x] Reposition B's rooms, doors, corridors, bridge landing, two stairs, low-floor lift, and high-floor lift while preserving their served-floor lists and route closure behavior.
- [x] Give every room and amenity an explicit adjacent corridor ID, and set corridor IDs for generated restrooms, entrances, stairs, lifts, and bridge landings.
- [x] Keep ward-family circulation connected to public arrival areas and keep clean supplies, dirty returns, and restricted care spaces in their designated staff/service zones.
- [x] Run the B-floor geometry and bridge-to-pediatric route tests before proceeding.

### Task 5: Redraw C building's six floors

**Files:**
- Modify: `campus.json`
- Test: `tests/test_multicore_layouts.py`, `tests/test_redrawn_layouts.py`

**Interfaces:**
- Consumes: the explicit corridor attachment contract from Task 2.
- Produces: C-B1, C-G, and C-1 through C-4 with separated logistics circulation, distinct public/ambulance arrival paths, emergency diagnosis branches, and controlled surgery/critical-care zones.

- [x] Reposition C's rooms, doors, corridors, two stairs, visitor lift, and bed/service lift without changing lift, stair, or emergency entrance identities.
- [x] Give every room and amenity an explicit adjacent corridor ID, and set corridor IDs for generated restrooms, entrances, stairs, lifts, and the ambulance entry.
- [x] Keep ambulance, restricted clinical, logistics, and public family routes separate while preserving emergency and staff-only access semantics.
- [x] Run the C-floor geometry and public-emergency route tests before proceeding.

### Task 6: Verify all floors and rendered map data

**Files:**
- Verify: `campus.json`, `campus.py`, `frontend/src/MapView.tsx`, `frontend/src/Campus3D.tsx`
- Test: all existing tests plus `tests/test_multicore_layouts.py`

**Interfaces:**
- Consumes: all 25 floor maps and route results from Tasks 2–5.
- Produces: verified API data consumed by both existing 2D SVG and 3D floor rendering.

- [x] Run `.venv/bin/python -m pytest -q` and confirm all tests pass.
- [x] Require explicit corridor IDs for all room and public access nodes after all 25 floors have been migrated. Remove the transition fallback and confirm that invalid or missing assignments fail validation.
- [x] Run `npm run build` from `frontend/` and confirm TypeScript and Vite builds pass.
- [x] Inspect A, B, and C representative floors plus one parking, one ward, and one restricted clinical floor in the local browser.
- [x] Confirm visible route overlays use room doors and the correct branch corridors, vertical cores remain aligned, floor selection stays complete, and existing accessible-routing states remain intact.
- [x] Fix any defects found in this verification pass and repeat the affected test and browser checks.
