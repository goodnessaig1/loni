"""
Google Maps integration for the ride module - Directions, Places (nearest
hospital) and Geocoding.

Every function is defensive: on a missing API key, an HTTP error, a non-OK
Google status, or a parse failure it returns a sensible fallback (haversine
route with no polyline, empty hospital list, echoed address) and NEVER
raises into a request handler. The `is_estimate` flag on RouteInfo tells the
caller whether the numbers came from Google or from the straight-line
fallback.
"""
import asyncio
import logging
import re
import time
from typing import Optional

import httpx

from app.core.config import settings
from app.modules.rides.schemas import RouteInfo, RouteStep, LatLng, HospitalInfo
from app.modules.rides.services.fare import haversine_meters

logger = logging.getLogger("rides.maps")

_DIRECTIONS_URL = "https://maps.googleapis.com/maps/api/directions/json"
_PLACES_NEARBY_URL = "https://maps.googleapis.com/maps/api/place/nearbysearch/json"
_GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
_PLACES_TEXT_URL = "https://maps.googleapis.com/maps/api/place/textsearch/json"
_ROUTE_MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix"

# One pooled client for every Google call: keeps TLS connections alive between requests (the old code
# opened a new client - a new TCP + TLS handshake - per call). Short timeouts, because the ride request
# waits on some of these: a slow Google answer falls back to an estimate instead of delaying dispatch.
_TIMEOUT = httpx.Timeout(connect=3.0, read=5.0, write=3.0, pool=2.0)
_client: Optional[httpx.AsyncClient] = None


def _http() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=_TIMEOUT, limits=httpx.Limits(max_connections=50, max_keepalive_connections=20))
    return _client


# Small in-process TTL caches keyed on rounded coordinates (4 dp ~ 11 m). The quote and the request
# for the same trip seconds apart cost one Directions call, not two; repeated reverse-geocodes of a
# parked phone cost nothing.
_CACHE: dict = {}
_CACHE_MAX = 5000


def _cache_get(key):
    hit = _CACHE.get(key)
    if hit and hit[0] > time.monotonic():
        return hit[1]
    return None


def _cache_put(key, value, ttl: float):
    if len(_CACHE) >= _CACHE_MAX:
        now = time.monotonic()
        for k in [k for k, v in _CACHE.items() if v[0] <= now] or list(_CACHE)[: _CACHE_MAX // 10]:
            _CACHE.pop(k, None)
    _CACHE[key] = (time.monotonic() + ttl, value)


def _r(x: float, dp: int = 4) -> float:
    return round(x, dp)

# Places that `type=hospital` returns but that can't take a maternity emergency.
_NOT_EMERGENCY = re.compile(
    r"pharm|chemist|drug ?store|optic|optical|eye (clinic|centre|center|hospital)|dental|dentist|"
    r"laborator|diagnostic|imaging|scan|x-?ray|physiotherap|veterinar|\bvet\b|herbal|spa\b|fertility|ivf",
    re.I)
_NOT_EMERGENCY_TYPES = {"pharmacy", "drugstore", "dentist", "veterinary_care", "physiotherapist", "spa"}
# Names that signal a facility that can: ranked first.
_EMERGENCY_OK = re.compile(r"hospital|maternity|medical cent|teaching|general|federal medical|specialist|"
                           r"women|mother|obstetric|primary health|phc\b", re.I)

# Rough average city speed (m/s) for the no-API-key duration fallback (~28 km/h).
_FALLBACK_SPEED_MPS = 7.8
_TAG_RE = re.compile(r"<[^>]+>")


def _strip_html(text: str) -> str:
    return _TAG_RE.sub("", text or "").replace("&nbsp;", " ").strip()


def _fallback_route(o_lat: float, o_lng: float, d_lat: float, d_lng: float) -> RouteInfo:
    dist = haversine_meters(o_lat, o_lng, d_lat, d_lng)
    # Inflate straight-line a little to approximate real road distance.
    dist = int(dist * 1.35)
    return RouteInfo(
        distance_meters=dist,
        duration_seconds=int(dist / _FALLBACK_SPEED_MPS),
        polyline=None,
        steps=[],
        is_estimate=True,
    )


async def get_directions(
    o_lat: float, o_lng: float, d_lat: float, d_lng: float
) -> RouteInfo:
    if not settings.GOOGLE_MAPS_API_KEY:
        return _fallback_route(o_lat, o_lng, d_lat, d_lng)
    key = ("dir", _r(o_lat), _r(o_lng), _r(d_lat), _r(d_lng))
    cached = _cache_get(key)
    if cached is not None:
        return cached

    params = {
        "origin": f"{o_lat},{o_lng}",
        "destination": f"{d_lat},{d_lng}",
        "mode": "driving",
        "key": settings.GOOGLE_MAPS_API_KEY,
    }
    try:
        resp = await _http().get(_DIRECTIONS_URL, params=params)
        body = resp.json()
        if body.get("status") != "OK" or not body.get("routes"):
            logger.warning("Directions non-OK: %s %s", body.get("status"), body.get("error_message"))
            return _fallback_route(o_lat, o_lng, d_lat, d_lng)

        route = body["routes"][0]
        leg = route["legs"][0]
        steps = []
        for s in leg.get("steps", []):
            steps.append(RouteStep(
                instruction=_strip_html(s.get("html_instructions", "")),
                maneuver=s.get("maneuver"),
                distance_meters=int(s.get("distance", {}).get("value", 0)),
                duration_seconds=int(s.get("duration", {}).get("value", 0)),
                start=LatLng(lat=s["start_location"]["lat"], lng=s["start_location"]["lng"]),
                end=LatLng(lat=s["end_location"]["lat"], lng=s["end_location"]["lng"]),
                polyline=s.get("polyline", {}).get("points"),
            ))
        info = RouteInfo(
            distance_meters=int(leg.get("distance", {}).get("value", 0)),
            duration_seconds=int(leg.get("duration", {}).get("value", 0)),
            polyline=route.get("overview_polyline", {}).get("points"),
            steps=steps,
            is_estimate=False,
        )
        _cache_put(key, info, 300)
        return info
    except Exception as e:  # network, JSON, schema - all non-fatal
        logger.warning("Directions failed: %s", e)
        return _fallback_route(o_lat, o_lng, d_lat, d_lng)


async def nearest_hospitals(lat: float, lng: float, limit: int = 5) -> list[HospitalInfo]:
    if not settings.GOOGLE_MAPS_API_KEY:
        return []
    ckey = ("hosp", _r(lat, 3), _r(lng, 3), limit)
    cached = _cache_get(ckey)
    if cached is not None:
        return cached
    params = {
        "location": f"{lat},{lng}",
        "rankby": "distance",
        "type": "hospital",
        "key": settings.GOOGLE_MAPS_API_KEY,
    }
    try:
        resp = await _http().get(_PLACES_NEARBY_URL, params=params)
        body = resp.json()
        if body.get("status") not in ("OK", "ZERO_RESULTS"):
            logger.warning("Places non-OK: %s %s", body.get("status"), body.get("error_message"))
            return []
        # `type=hospital` also returns pharmacies, eye/dental clinics, labs and scan centres. For a
        # maternity emergency: drop those, then put real hospitals / maternity / medical centres first
        # (still nearest-first within each group, as Google returned them).
        ranked: list[tuple[int, int, dict]] = []
        for i, r in enumerate(body.get("results", [])):
            loc = r.get("geometry", {}).get("location", {})
            if "lat" not in loc or "lng" not in loc:
                continue
            if r.get("business_status") not in (None, "OPERATIONAL"):
                continue
            name = r.get("name") or ""
            types = set(r.get("types") or [])
            if _NOT_EMERGENCY.search(name) or (types & _NOT_EMERGENCY_TYPES and "hospital" not in types):
                continue
            ranked.append((0 if _EMERGENCY_OK.search(name) else 1, i, r))
        ranked.sort(key=lambda t: (t[0], t[1]))
        out: list[HospitalInfo] = []
        for _, _, r in ranked[:limit]:
            loc = r["geometry"]["location"]
            h_lat, h_lng = loc["lat"], loc["lng"]
            out.append(HospitalInfo(
                name=r.get("name", "Hospital"),
                address=r.get("vicinity"),
                place_id=r.get("place_id"),
                location=LatLng(lat=h_lat, lng=h_lng),
                distance_meters=haversine_meters(lat, lng, h_lat, h_lng),
            ))
        _cache_put(ckey, out, 600)
        return out
    except Exception as e:
        logger.warning("Places failed: %s", e)
        return []


async def reverse_geocode(lat: float, lng: float) -> Optional[str]:
    if not settings.GOOGLE_MAPS_API_KEY:
        return None
    ckey = ("rev", _r(lat), _r(lng))
    cached = _cache_get(ckey)
    if cached is not None:
        return cached
    params = {"latlng": f"{lat},{lng}", "key": settings.GOOGLE_MAPS_API_KEY}
    try:
        resp = await _http().get(_GEOCODE_URL, params=params)
        body = resp.json()
        results = body.get("results", [])
        if results:
            addr = results[0].get("formatted_address")
            _cache_put(ckey, addr, 3600)
            return addr
    except Exception as e:
        logger.warning("Reverse geocode failed: %s", e)
    return None


async def search_places(query: str, lat: float, lng: float, limit: int = 6) -> list[HospitalInfo]:
    """Free-text place search for the pickup pin, biased to (lat, lng) and Nigeria. Same shape as a
    hospital result. Empty list on no key / error (the app then falls back to on-device geocoding)."""
    query = (query or "").strip()
    if not settings.GOOGLE_MAPS_API_KEY or len(query) < 3:
        return []
    params = {
        "query": query,
        "location": f"{lat},{lng}",
        "radius": 30000,
        "region": "ng",
        "key": settings.GOOGLE_MAPS_API_KEY,
    }
    try:
        resp = await _http().get(_PLACES_TEXT_URL, params=params)
        body = resp.json()
        if body.get("status") not in ("OK", "ZERO_RESULTS"):
            logger.warning("Place search non-OK: %s %s", body.get("status"), body.get("error_message"))
            return []
        out: list[HospitalInfo] = []
        for r in body.get("results", [])[:limit]:
            loc = r.get("geometry", {}).get("location", {})
            if "lat" not in loc or "lng" not in loc:
                continue
            out.append(HospitalInfo(
                name=r.get("name", "Place"),
                address=r.get("formatted_address") or r.get("vicinity"),
                place_id=r.get("place_id"),
                location=LatLng(lat=loc["lat"], lng=loc["lng"]),
                distance_meters=haversine_meters(lat, lng, loc["lat"], loc["lng"]),
            ))
        return out
    except Exception as e:
        logger.warning("Place search failed: %s", e)
        return []


_matrix_disabled_until = 0.0


async def route_matrix(origins: list[tuple[float, float]], dest: tuple[float, float],
                       timeout: float = 2.5) -> Optional[list[Optional[tuple[int, int]]]]:
    """Traffic-aware road (duration_seconds, distance_meters) from each origin to `dest`, via the
    Routes API computeRouteMatrix (the successor of the legacy Distance Matrix API). One call for up
    to 25 origins. Used to rank drivers by real arrival time instead of straight-line distance.

    Returns None when unavailable (no key, Routes API not enabled on the key, timeout, error) - the
    caller keeps straight-line ranking; a None entry means that origin has no route. Never raises.
    A 403 (API not enabled) switches the matrix off for 10 minutes instead of failing every dispatch."""
    global _matrix_disabled_until
    if not settings.GOOGLE_MAPS_API_KEY or not origins or time.monotonic() < _matrix_disabled_until:
        return None
    body = {
        "origins": [{"waypoint": {"location": {"latLng": {"latitude": a, "longitude": b}}}} for a, b in origins[:25]],
        "destinations": [{"waypoint": {"location": {"latLng": {"latitude": dest[0], "longitude": dest[1]}}}}],
        "travelMode": "DRIVE",
        "routingPreference": "TRAFFIC_AWARE",
    }
    headers = {
        "X-Goog-Api-Key": settings.GOOGLE_MAPS_API_KEY,
        # Without `status` every element looks OK; never use "*" in production.
        "X-Goog-FieldMask": "originIndex,status,condition,duration,distanceMeters",
    }
    try:
        resp = await asyncio.wait_for(_http().post(_ROUTE_MATRIX_URL, json=body, headers=headers), timeout)
        if resp.status_code in (401, 403):
            _matrix_disabled_until = time.monotonic() + 600
            logger.warning("Route matrix refused (%s): enable the Routes API on GOOGLE_MAPS_API_KEY", resp.status_code)
            return None
        if resp.status_code != 200:
            logger.warning("Route matrix HTTP %s", resp.status_code)
            return None
        out: list[Optional[tuple[int, int]]] = [None] * min(len(origins), 25)
        for el in resp.json():
            i = el.get("originIndex", 0)
            if el.get("condition") != "ROUTE_EXISTS" or (el.get("status") or {}).get("code") or i >= len(out):
                continue
            dur = str(el.get("duration", "0s")).rstrip("s")
            out[i] = (int(float(dur or 0)), int(el.get("distanceMeters", 0)))
        return out
    except (asyncio.TimeoutError, httpx.HTTPError, ValueError, TypeError) as e:
        logger.warning("Route matrix unavailable: %s", e)
        return None
