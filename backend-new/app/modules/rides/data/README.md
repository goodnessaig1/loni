# Service region boundaries

`ng_states.geojson`: the 36 states and the FCT of Nigeria (ADM1). Coordinates are rounded to 5
decimals (about 1 m).

- **Source:** geoBoundaries gbOpen, NGA ADM1. The boundaries are from GRID3 and represent 2022; the
  build is dated 2 Nov 2026, and this is the simplified geometry.
  https://www.geoboundaries.org/api/current/gbOpen/NGA/ADM1/
- **Licence:** Creative Commons Attribution 4.0 (CC BY 4.0). The licence requires credit wherever
  these boundaries are shown or published: "Boundaries: geoBoundaries / GRID3 (CC BY 4.0)".
- **Region ids:** `ng-fct` and `ng-lagos` keep the ids used since the first dispatch migration. Every
  other state is `ng-<name>`, for example `ng-ogun` or `ng-cross-river`.

This file is read by migration `c8b2e4f6a913` and by `app/modules/rides/seed_regions.py`. To refresh
it, download the current gbOpen NGA ADM1 file and keep the same `id` property per state. Then apply
the new boundaries with `PUT /api/v1/admin/dispatch/regions/{id}`; migrations are never edited.
