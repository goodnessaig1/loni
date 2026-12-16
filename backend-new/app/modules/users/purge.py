"""Removing an app account and every row that points at it.

Most tables reference users.id (and calls/rides) without ON DELETE, so on Postgres a bare `DELETE FROM users` fails
with a foreign-key error as soon as the person ever posted, liked, called a nurse, started a trial, etc. This walks the
foreign keys from the model metadata instead of a hand-kept list, so a new table can't be forgotten:
nullable references are set to NULL, required ones are deleted, children before parents.
"""
import logging

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import Base
from app.modules.users.models import User

logger = logging.getLogger("users.purge")


def _referencing(table):
    for t in Base.metadata.sorted_tables:
        for fk in t.foreign_keys:
            if fk.column.table is table:
                yield t, fk


async def _delete_rows(db: AsyncSession, table, where, depth: int = 0) -> None:
    """Delete rows of `table` matching `where`, first clearing whatever references them."""
    if depth > 6:  # the schema is shallow; this only guards against a cycle
        raise RuntimeError(f"purge: reference chain too deep at {table.name}")
    pk = list(table.primary_key.columns)
    for child, fk in _referencing(table):
        if child is table or fk.ondelete and fk.ondelete.upper() in ("CASCADE", "SET NULL"):
            continue
        if len(pk) != 1 or fk.column is not pk[0]:
            continue
        ids = select(pk[0]).where(where).scalar_subquery()
        if fk.parent.nullable:
            await db.execute(update(child).where(fk.parent.in_(ids)).values({fk.parent.name: None}))
        else:
            await _delete_rows(db, child, fk.parent.in_(ids), depth + 1)
    await db.execute(delete(table).where(where))


async def purge_user(db: AsyncSession, user: User) -> None:
    """Remove `user` and everything that references it. The caller commits."""
    users = User.__table__
    uid = user.id
    for table, fk in list(_referencing(users)):
        if table is users:
            continue
        if fk.parent.nullable:
            await db.execute(update(table).where(fk.parent == uid).values({fk.parent.name: None}))
        else:
            await _delete_rows(db, table, fk.parent == uid)
    await db.flush()
    if user in db:
        db.expunge(user)  # its relationships were removed in SQL above; let the ORM forget the object
    await db.execute(delete(users).where(users.c.id == uid))


async def purge_user_documents(user_id: str) -> None:
    """Best effort: her Loni AI chats live in Mongo."""
    try:
        from app.core.mongo_db import get_mongo_db
        mdb = get_mongo_db()
        if mdb is None:
            return
        ids = [s["id"] async for s in mdb["sessions"].find({"user_id": user_id}, {"id": 1})]
        if ids:
            await mdb["messages"].delete_many({"session_id": {"$in": ids}})
        await mdb["sessions"].delete_many({"user_id": user_id})
    except Exception as e:  # never block the account deletion on Mongo
        logger.warning("purge: mongo cleanup for %s failed: %s", user_id, e)
