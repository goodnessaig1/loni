"""Audit regressions: admin community restore and the legacy /admin/users list permissions."""
import pytest

from app.modules.community.models import CommunityPost
from app.modules.users.models import User, UserTypeEnum
from tests.test_admin_ops import world  # noqa: F401  (fixture)
from tests.test_admin_staff import API, api, bearer, mail, make_staff, sign_in  # noqa: F401  (fixtures)

pytestmark = pytest.mark.anyio


async def test_restore_never_resurrects_a_post_its_author_deleted(api, mail, make_staff, world, as_user, session_factory):
    w = await world()
    assert (await (await as_user(w["mum"])).post(f"/api/v1/community/posts/{w['post_id']}/report",
                                                 json={"reason": "spam"})).status_code == 200
    author = await as_user(w["other"])
    assert (await author.delete(f"/api/v1/community/posts/{w['post_id']}")).status_code == 200

    await make_staff("mod@lonimum.com", ["community.moderate"])
    h = bearer(await sign_in(api, mail, "mod@lonimum.com"))
    r = await api.post(f"{API}/community/posts/{w['post_id']}/action", headers=h, json={"action": "restore"})
    assert r.status_code == 400
    async with session_factory() as s:
        assert (await s.get(CommunityPost, w["post_id"])).deleted_at is not None


async def test_restore_undoes_a_moderator_removal(api, mail, make_staff, world, as_user, session_factory):
    w = await world()
    await (await as_user(w["mum"])).post(f"/api/v1/community/posts/{w['post_id']}/report", json={"reason": "spam"})
    await make_staff("mod@lonimum.com", ["community.moderate"])
    h = bearer(await sign_in(api, mail, "mod@lonimum.com"))
    url = f"{API}/community/posts/{w['post_id']}/action"
    assert (await api.post(url, headers=h, json={"action": "remove", "note": "Spam link."})).status_code == 200
    assert (await api.post(url, headers=h, json={"action": "restore"})).status_code == 200
    async with session_factory() as s:
        assert (await s.get(CommunityPost, w["post_id"])).deleted_at is None


async def test_legacy_users_list_hides_nurses_and_drivers_from_users_view_only(api, mail, make_staff, world):
    w = await world()
    await make_staff("ops@lonimum.com", ["users.view"])
    h = bearer(await sign_in(api, mail, "ops@lonimum.com"))
    r = await api.get(f"{API}/users", headers=h)
    assert r.status_code == 200
    types = {u["user_type"] for u in r.json()}
    assert types == {UserTypeEnum.user.value}
    ids = {u["id"] for u in r.json()}
    assert w["nurse"].id not in ids and w["driver"].id not in ids
    assert (await api.get(f"{API}/users?user_type=nurse", headers=h)).status_code == 403

    await make_staff("boss@lonimum.com", super_admin=True)
    hb = bearer(await sign_in(api, mail, "boss@lonimum.com"))
    all_ids = {u["id"] for u in (await api.get(f"{API}/users", headers=hb)).json()}
    assert {w["nurse"].id, w["driver"].id} <= all_ids
