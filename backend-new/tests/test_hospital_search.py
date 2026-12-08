"""Nearest-hospital search for a maternity emergency: no pharmacies, labs or eye clinics; hospitals first (unit)."""
import httpx
import pytest

from app.core.config import settings
from app.modules.rides.services import maps_service

pytestmark = pytest.mark.anyio


class _Fake:
    def __init__(self, body):
        self.body = body

    async def get(self, url, params=None):
        return httpx.Response(200, json=self.body)


def _place(name, types=("hospital",), lat=6.60, lng=3.35, status="OPERATIONAL"):
    return {"name": name, "types": list(types), "business_status": status, "vicinity": "Ikeja",
            "place_id": name, "geometry": {"location": {"lat": lat, "lng": lng}}}


async def test_hospital_search_filters_and_ranks(monkeypatch):
    maps_service._CACHE.clear()
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "k")
    body = {"status": "OK", "results": [
        _place("MedPlus Pharmacy", ("pharmacy", "health")),
        _place("Clear Vision Eye Clinic"),
        _place("Synlab Diagnostic Laboratory"),
        _place("Grace Clinic"),
        _place("Lagos State University Teaching Hospital"),
        _place("Closed Down Hospital", status="CLOSED_PERMANENTLY"),
        _place("Ikeja General Hospital"),
    ]}
    monkeypatch.setattr(maps_service, "_http", lambda: _Fake(body))
    names = [h.name for h in await maps_service.nearest_hospitals(6.60, 3.35, limit=5)]
    assert names == ["Lagos State University Teaching Hospital", "Ikeja General Hospital", "Grace Clinic"]
