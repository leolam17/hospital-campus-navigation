# Multi-Core Hospital Floor Layouts

## Purpose

Redesign the fictional hospital prototype's 25 indoor floors so visitors can understand functional zones, branch routes, transfer cores, and distinct public versus clinical circulation. The public Shuang Ho Hospital floor plans are a reference for organization and wayfinding, not source geometry to copy.

## Buildings

- **A, outpatient and medical technology:** An outpatient entrance hub branches into registration, clinic, public-service, and waiting areas. Imaging floors separate registration, radiology, and diagnostic branches. Laboratory, dialysis, and rehabilitation each use their own service wing. The women-and-children and day-treatment floors group adjacent services around their related waiting and preparation areas. B1 separates vehicle movement from pedestrian transfer.
- **B, inpatient:** Arrival, admission, discharge, family waiting, and bridge transfer use their own service hubs. Ward floors place two ward wings around a central nursing hub, with support rooms on dedicated service branches. Maternity/newborn, pediatric/family, rehabilitation, and isolation floors retain distinct room programs within that layout.
- **C, emergency and surgery:** B1 separates receiving, clean supplies, equipment storage, and dirty returns. G separates public triage and rapid-care from the ambulance clinical lane. Imaging, surgery/family waiting, critical care, and high-dependency recovery each use distinct function-led zones.

## Shared map and route model

- Keep the three fictional buildings, their 25-floor inventory, destination identifiers, core service ranges, route modes, access restrictions, map view, and visual system.
- Keep vertical cores aligned across served floors and connect each core, room, restroom, amenity, entrance, bridge landing, and ambulance entry to a declared adjacent corridor.
- Route edges attach to the declared corridor and use orthogonal door connectors. Missing and invalid corridor assignments fail validation.
- The existing 2D floor map, 3D building view, and route planner consume the same coordinate and connectivity data.
- Public and restricted circulation retain their access rules. Vehicle lanes, logistics, emergency-only access, and public paths stay distinct.

## Acceptance

- Every room and amenity uses a corridor present on its floor. Restrooms, entrances, stairs, lifts, bridges, and ambulance access also identify their corridor.
- No room overlaps another room, a stair/elevator core, or a facility alcove.
- Representative pharmacy, bridge-to-pediatric-visit, and emergency-to-triage routes resolve on public paths. All route geometry is orthogonal.
- The Python test suite and frontend production build pass.
- Manual desktop preview checks A outpatient, A imaging, B inpatient ward, and C emergency maps.

## Scope

All spaces are fictional, schematic interview-demo data. The layouts do not claim architectural dimensions, code compliance, or field-verified accessibility.
