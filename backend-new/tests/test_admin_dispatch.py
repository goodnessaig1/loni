"""Admin dispatch controls: service regions, driver region restrictions, per-region overview (integration)."""
import pytest
from sqlalchemy import select

from app.modules.staff.models import StaffAuditLog
from app.modules.users.models import DriverProfile
from tests.test_admin_staff import API, api, bearer, mail, make_staff, sign_in  # noqa: F401  (fixtures)

pytestmark = pytest.mark.anyio

RIVERS = {"type": "Polygon", "coordinates": [[[6.85, 4.70], [7.15, 4.70], [7.15, 4.95], [6.85, 4.95], [6.85, 4.70]]]}


async def test_viewers_can_read_but_only_dispatch_managers_can_change(api, mail, make_staff):
    await make_staff("view@lonimum.com", ["rides.view"], role_name="Viewer")
    view = bearer(await sign_in(api, mail, "view@lonimum.com"))
    assert (await api.get(f"{API}/dispatch/regions", headers=view)).status_code == 200
    assert (await api.get(f"{API}/dispatch/overview", headers=view)).status_code == 200
    body = {"id": "ng-rivers", "name": "Port Harcourt", "boundary": RIVERS}
    assert (await api.post(f"{API}/dispatch/regions", headers=view, json=body)).status_code == 403

    await make_staff("ops@lonimum.com", ["rides.view", "dispatch.manage"], role_name="Dispatch")
    ops = bearer(await sign_in(api, mail, "ops@lonimum.com"))
    r = await api.post(f"{API}/dispatch/regions", headers=ops, json=body)
    assert r.status_code == 201, r.text
    assert r.json()["data"]["bbox"] == [4.70, 4.95, 6.85, 7.15]
    assert (await api.post(f"{API}/dispatch/regions", headers=ops, json=body)).status_code == 409


async def test_region_settings_are_validated_and_audited(api, mail, make_staff, session_factory):
    await make_staff("ops@lonimum.com", ["rides.view", "dispatch.manage"], role_name="Dispatch")
    ops = bearer(await sign_in(api, mail, "ops@lonimum.com"))
    await api.post(f"{API}/dispatch/regions", headers=ops, json={"id": "ng-rivers", "name": "Port Harcourt", "boundary": RIVERS})

    bad = [
        {"boundary": {"type": "Point", "coordinates": [7, 4.8]}},
        {"radius_stages_km": [8, 3]},
        {"radius_stages_km": [3, 80]},
        {"stage_seconds": 1},
    ]
    for b in bad:
        assert (await api.put(f"{API}/dispatch/regions/ng-rivers", headers=ops, json=b)).status_code in (400, 422), b
    assert (await api.post(f"{API}/dispatch/regions", headers=ops,
                           json={"id": "Bad Id!", "name": "x", "boundary": RIVERS})).status_code in (400, 422)

    r = await api.put(f"{API}/dispatch/regions/ng-rivers", headers=ops,
                      json={"radius_stages_km": [2, 4, 6], "is_active": False})
    assert r.status_code == 200 and r.json()["data"]["radius_stages_km"] == [2, 4, 6] and r.json()["data"]["is_active"] is False
    async with session_factory() as s:
        actions = (await s.execute(select(StaffAuditLog.action))).scalars().all()
    assert "dispatch.region_created" in actions and "dispatch.region_updated" in actions


async def test_driver_region_restriction(api, mail, make_staff, make_user, session_factory):
    await make_staff("ops@lonimum.com", ["rides.view", "dispatch.manage"], role_name="Dispatch")
    ops = bearer(await sign_in(api, mail, "ops@lonimum.com"))
    await api.post(f"{API}/dispatch/regions", headers=ops, json={"id": "ng-rivers", "name": "Port Harcourt", "boundary": RIVERS})
    d = await make_user("Driver")
    async with session_factory() as s:
        s.add(DriverProfile(user_id=d.id))
        await s.commit()
    assert (await api.put(f"{API}/dispatch/drivers/{d.id}/regions", headers=ops,
                          json={"allowed_region_ids": ["ng-nowhere"]})).status_code == 422
    r = await api.put(f"{API}/dispatch/drivers/{d.id}/regions", headers=ops, json={"allowed_region_ids": ["ng-rivers"]})
    assert r.status_code == 200 and r.json()["data"]["allowed_region_ids"] == ["ng-rivers"]
    async with session_factory() as s:
        p = (await s.execute(select(DriverProfile).where(DriverProfile.user_id == d.id))).scalar_one()
    assert p.allowed_region_ids == ["ng-rivers"]
