"""Pickup place search on the mother's request screen (Google Places text-search passthrough)."""
import httpx
import pytest

from app.core.config import settings
from app.modules.rides.services import maps_service

pytestmark = pytest.mark.anyio

LAGOS = (6.5244, 3.3792)


class _FakeClient:
    """Stands in for httpx.AsyncClient; records the params Google would have received."""
    seen: dict = {}

    def __init__(self, body):
        self._body = body

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def get(self, url, params=None):
        _FakeClient.seen = {"url": url, **(params or {})}
        return httpx.Response(200, json=self._body)


def _google(monkeypatch, body):
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "test-key")
    # maps_service sends every Google call through one shared client (`_http()`); swap that, not
    # httpx itself (the test client is an httpx client too).
    monkeypatch.setattr(maps_service, "_http", lambda: _FakeClient(body))


async def test_places_parsed_and_biased_to_her_position(monkeypatch, make_user, as_user):
    _google(monkeypatch, {"status": "OK", "results": [
        {"name": "Ikeja City Mall", "formatted_address": "Obafemi Awolowo Way, Ikeja", "place_id": "p1",
         "geometry": {"location": {"lat": 6.6142, "lng": 3.3577}}},
        {"name": "no geometry", "geometry": {}},
    ]})
    c = await as_user(await make_user("Amara"))
    r = await c.get("/api/v1/rides/places", params={"q": "ikeja mall", "lat": LAGOS[0], "lng": LAGOS[1]})
    assert r.status_code == 200
    places = r.json()["data"]["places"]
    assert [p["name"] for p in places] == ["Ikeja City Mall"]
    assert places[0]["location"] == {"lat": 6.6142, "lng": 3.3577}
    assert places[0]["distance_meters"] > 9000
    assert _FakeClient.seen["location"] == f"{LAGOS[0]},{LAGOS[1]}"
    assert _FakeClient.seen["region"] == "ng"


async def test_places_google_error_is_empty_not_500(monkeypatch, make_user, as_user):
    _google(monkeypatch, {"status": "REQUEST_DENIED", "error_message": "nope"})
    c = await as_user(await make_user("Amara"))
    r = await c.get("/api/v1/rides/places", params={"q": "ikeja", "lat": LAGOS[0], "lng": LAGOS[1]})
    assert r.status_code == 200 and r.json()["data"]["places"] == []


async def test_places_validation(monkeypatch, make_user, as_user):
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "")
    c = await as_user(await make_user("Amara"))
    assert (await c.get("/api/v1/rides/places", params={"q": "ab", "lat": 6.5, "lng": 3.3})).status_code in (400, 422)
    assert (await c.get("/api/v1/rides/places", params={"q": "ikeja", "lat": 95, "lng": 3.3})).status_code in (400, 422)
    r = await c.get("/api/v1/rides/places", params={"q": "ikeja", "lat": 6.5, "lng": 3.3})
    assert r.status_code == 200 and r.json()["data"]["places"] == []
