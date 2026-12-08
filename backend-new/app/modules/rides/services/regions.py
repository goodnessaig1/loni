"""
Service regions: which city/state a coordinate belongs to.

Boundaries are GeoJSON geometries (Polygon / MultiPolygon, [lng, lat] order) stored on
`ServiceRegion`. The maths is plain Python (ray casting + equirectangular edge distance), which is
exact enough at city scale and needs no PostGIS - the local and test databases don't have it. If
region counts or driver volumes ever make this a bottleneck, the same boundaries can move to a
PostGIS `geography` column with a GiST index without changing callers (see rides/README.md).

Regions are read through a short in-process cache because every driver GPS ping and every
dispatch resolves one; admin edits call `invalidate()`.
"""
from __future__ import annotations

import logging
import math
import time
from dataclasses import dataclass, field
from typing import Iterable, Optional, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.rides.models import ServiceRegion

logger = logging.getLogger("rides.regions")

EARTH_R = 6_371_000.0
CACHE_SECONDS = 60

Ring = Sequence[Sequence[float]]          # [[lng, lat], ...]
PolygonCoords = Sequence[Ring]            # outer ring, then holes


class BoundaryError(ValueError):
    """The GeoJSON boundary an admin supplied isn't a usable polygon."""


# --------------------------------------------------------------------------
# geometry
# --------------------------------------------------------------------------
def polygons_of(geometry: dict) -> list[PolygonCoords]:
    """Normalise a GeoJSON Polygon / MultiPolygon (or a Feature wrapping one) to a list of polygons."""
    if not isinstance(geometry, dict):
        raise BoundaryError("boundary must be a GeoJSON object")
    if geometry.get("type") == "Feature":
        geometry = geometry.get("geometry") or {}
    kind, coords = geometry.get("type"), geometry.get("coordinates")
    if kind == "Polygon":
        polys = [coords]
    elif kind == "MultiPolygon":
        polys = list(coords or [])
    else:
        raise BoundaryError("boundary must be a GeoJSON Polygon or MultiPolygon")
    if not polys:
        raise BoundaryError("boundary has no polygons")
    for poly in polys:
        if not poly or len(poly[0]) < 4:
            raise BoundaryError("each polygon needs an outer ring of at least 4 points (closed)")
        for ring in poly:
            for pt in ring:
                if len(pt) < 2 or not (-180 <= pt[0] <= 180 and -90 <= pt[1] <= 90):
                    raise BoundaryError("coordinates must be [lng, lat] within valid ranges")
    return polys


def bbox_of(geometry: dict) -> tuple[float, float, float, float]:
    """(min_lat, max_lat, min_lng, max_lng)."""
    lngs, lats = [], []
    for poly in polygons_of(geometry):
        for pt in poly[0]:
            lngs.append(pt[0])
            lats.append(pt[1])
    return min(lats), max(lats), min(lngs), max(lngs)


def _in_ring(lat: float, lng: float, ring: Ring) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat):
            x_cross = (xj - xi) * (lat - yi) / (yj - yi) + xi
            if lng < x_cross:
                inside = not inside
        j = i
    return inside


def contains(geometry: dict, lat: float, lng: float) -> bool:
    for poly in polygons_of(geometry):
        if _in_ring(lat, lng, poly[0]) and not any(_in_ring(lat, lng, hole) for hole in poly[1:]):
            return True
    return False


def _segment_distance_m(lat: float, lng: float, a: Sequence[float], b: Sequence[float]) -> float:
    # Local equirectangular projection around the point: metres, fine at city scale.
    k = math.cos(math.radians(lat))
    ax, ay = (a[0] - lng) * k, a[1] - lat
    bx, by = (b[0] - lng) * k, b[1] - lat
    dx, dy = bx - ax, by - ay
    seg2 = dx * dx + dy * dy
    t = 0.0 if seg2 == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / seg2))
    px, py = ax + t * dx, ay + t * dy
    return math.radians(math.hypot(px, py)) * EARTH_R


def distance_to_boundary_m(geometry: dict, lat: float, lng: float) -> float:
    """0 inside; otherwise metres to the nearest edge."""
    if contains(geometry, lat, lng):
        return 0.0
    best = math.inf
    for poly in polygons_of(geometry):
        for ring in poly:
            for i in range(len(ring) - 1):
                best = min(best, _segment_distance_m(lat, lng, ring[i], ring[i + 1]))
    return best


def valid_coordinate(lat: Optional[float], lng: Optional[float]) -> bool:
    if lat is None or lng is None:
        return False
    if not (math.isfinite(lat) and math.isfinite(lng)):
        return False
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return False
    # (0, 0) is what a broken GPS stack reports, not a real place anyone requests a ride from.
    return not (abs(lat) < 1e-6 and abs(lng) < 1e-6)


# --------------------------------------------------------------------------
# region lookup
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class RegionView:
    """An immutable snapshot of a ServiceRegion, safe to keep in the process cache."""
    id: str
    name: str
    boundary: dict
    bbox: tuple[float, float, float, float]
    priority: int
    radius_stages_km: tuple[float, ...]
    max_radius_km: float
    stage_seconds: int
    offer_ttl_seconds: int
    ride_categories: Optional[tuple[str, ...]] = None
    adjacent: tuple[str, ...] = ()
    area: float = field(default=0.0, compare=False)

    def bbox_contains(self, lat: float, lng: float, pad_deg: float = 0.0) -> bool:
        mn_lat, mx_lat, mn_lng, mx_lng = self.bbox
        return mn_lat - pad_deg <= lat <= mx_lat + pad_deg and mn_lng - pad_deg <= lng <= mx_lng + pad_deg

    def contains(self, lat: float, lng: float) -> bool:
        return self.bbox_contains(lat, lng) and contains(self.boundary, lat, lng)

    def near(self, lat: float, lng: float, buffer_m: float) -> bool:
        """Inside, or within `buffer_m` of the boundary (GPS error, edge of town)."""
        pad = buffer_m / 111_000.0 / max(math.cos(math.radians(lat)), 0.01)
        if not self.bbox_contains(lat, lng, pad):
            return False
        return distance_to_boundary_m(self.boundary, lat, lng) <= buffer_m


def stages_for(region: Optional[RegionView]) -> tuple[float, ...]:
    stages = region.radius_stages_km if region else tuple(settings.RIDE_RADIUS_STAGES_KM)
    cap = region.max_radius_km if region else (stages[-1] if stages else 15.0)
    out = tuple(s for s in stages if 0 < s <= cap)
    return out or (cap,)


def to_view(r: ServiceRegion) -> RegionView:
    stages = tuple(float(x) for x in (r.radius_stages_km or settings.RIDE_RADIUS_STAGES_KM))
    cap = float(r.max_radius_km) if r.max_radius_km else (stages[-1] if stages else 15.0)
    mn_lat, mx_lat, mn_lng, mx_lng = r.bbox_min_lat, r.bbox_max_lat, r.bbox_min_lng, r.bbox_max_lng
    return RegionView(
        id=r.id, name=r.name, boundary=r.boundary,
        bbox=(mn_lat, mx_lat, mn_lng, mx_lng),
        priority=r.priority or 0,
        radius_stages_km=stages,
        max_radius_km=cap,
        stage_seconds=r.stage_seconds or settings.RIDE_STAGE_SECONDS,
        offer_ttl_seconds=r.offer_ttl_seconds or settings.RIDE_OFFER_TTL_SECONDS,
        ride_categories=tuple(r.ride_categories) if r.ride_categories else None,
        adjacent=tuple(r.adjacent_region_ids or ()),
        area=(mx_lat - mn_lat) * (mx_lng - mn_lng),
    )


_cache: dict = {"at": 0.0, "regions": ()}


def invalidate() -> None:
    _cache["at"] = 0.0


async def active_regions(db: AsyncSession) -> tuple[RegionView, ...]:
    if _cache["at"] and time.monotonic() - _cache["at"] < CACHE_SECONDS:
        return _cache["regions"]
    rows = (await db.execute(select(ServiceRegion).where(ServiceRegion.is_active.is_(True)))).scalars().all()
    views = []
    for r in rows:
        try:
            views.append(to_view(r))
        except Exception:  # one bad row must not take dispatch down everywhere
            logger.exception("service region %s has an unusable boundary; skipped", r.id)
    _cache["regions"] = tuple(views)
    _cache["at"] = time.monotonic()
    return _cache["regions"]


def pick(regions: Iterable[RegionView], lat: float, lng: float) -> Optional[RegionView]:
    """The region a point is in. Where active regions overlap, the higher priority wins, then the smaller one."""
    hits = [r for r in regions if r.contains(lat, lng)]
    if not hits:
        return None
    hits.sort(key=lambda r: (-r.priority, r.area))
    return hits[0]


async def resolve(db: AsyncSession, lat: float, lng: float) -> Optional[RegionView]:
    if not valid_coordinate(lat, lng):
        return None
    return pick(await active_regions(db), lat, lng)


async def by_id(db: AsyncSession, region_id: Optional[str]) -> Optional[RegionView]:
    if not region_id:
        return None
    for r in await active_regions(db):
        if r.id == region_id:
            return r
    return None
