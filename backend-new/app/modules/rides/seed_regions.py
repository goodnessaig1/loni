"""
Service regions LONI ships with: the 36 states and the FCT, using official boundaries from
geoBoundaries / GRID3 (CC BY 4.0; see data/README.md). Migration c8b2e4f6a913 inserts or updates them.

ADJACENT lists the metro spill-overs: places where the city people mean ("Lagos", "Abuja") crosses a
state line. A driver in an adjacent region may serve a pickup here, but only within the search radius
(15 km at most), so it never reaches a different city. Abuja and Lagos are never adjacent.
  - Lagos <-> Ogun: Ota, Sango, Ifo, Mowe, Ibafo, Arepo, Agbara.
  - FCT <-> Nasarawa: Mararaba, Masaka, Karu, Keffi road.
  - FCT <-> Niger: Suleja, Madalla, Zuba.
"""
import json
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "data" / "ng_states.geojson"

ADJACENT: dict[str, list[str]] = {
    "ng-lagos": ["ng-ogun"],
    "ng-ogun": ["ng-lagos"],
    "ng-fct": ["ng-nasarawa", "ng-niger"],
    "ng-nasarawa": ["ng-fct"],
    "ng-niger": ["ng-fct"],
}


@lru_cache(maxsize=1)
def states() -> dict[str, tuple[str, str, dict]]:
    """region id -> (display name, state, GeoJSON geometry)."""
    fc = json.loads(DATA.read_text())
    return {f["properties"]["id"]: (f["properties"]["name"], f["properties"]["state"], f["geometry"])
            for f in fc["features"]}


def seed(ids=None) -> dict[str, tuple[str, str, dict]]:
    all_ = states()
    return {k: v for k, v in all_.items() if ids is None or k in ids}


# Back-compat for callers/tests that only need the two launch cities.
SEED = seed({"ng-fct", "ng-lagos"})
