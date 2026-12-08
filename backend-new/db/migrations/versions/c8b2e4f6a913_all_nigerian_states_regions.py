"""Service regions for all 36 states + FCT with official boundaries; metro adjacency

Revision ID: c8b2e4f6a913
Revises: a3e7d1c9f204
Create Date: 2026-11-26

* adds service_regions.adjacent_region_ids (drivers of a neighbouring region may serve pickups here,
  still capped by the search radius);
* replaces the hand-drawn Abuja/Lagos outlines with official boundaries (geoBoundaries / GRID3,
  CC BY 4.0 - app/modules/rides/data/ng_states.geojson) and adds the other 35 states, all active;
* seeds metro adjacency: Lagos<->Ogun, FCT<->Nasarawa, FCT<->Niger.

Existing rows keep their id and any dispatch settings ops changed (radius stages, timeouts, on/off);
only name/state/boundary/bbox are refreshed, and adjacency is only set where it is still empty.
Rollback: downgrade restores nothing of the old outlines (they were approximate); it drops the 35 new
states that no ride references and the adjacency column.
"""
import json
from pathlib import Path
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c8b2e4f6a913'
down_revision: Union[str, Sequence[str], None] = 'a3e7d1c9f204'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DATA = Path(__file__).resolve().parents[3] / "app" / "modules" / "rides" / "data" / "ng_states.geojson"
ADJACENT = {
    "ng-lagos": ["ng-ogun"], "ng-ogun": ["ng-lagos"],
    "ng-fct": ["ng-nasarawa", "ng-niger"], "ng-nasarawa": ["ng-fct"], "ng-niger": ["ng-fct"],
}

regions = sa.table(
    'service_regions',
    sa.column('id', sa.String), sa.column('name', sa.String), sa.column('country', sa.String),
    sa.column('state', sa.String), sa.column('boundary', sa.JSON), sa.column('is_active', sa.Boolean),
    sa.column('priority', sa.Integer), sa.column('adjacent_region_ids', sa.JSON),
    sa.column('bbox_min_lat', sa.Float), sa.column('bbox_max_lat', sa.Float),
    sa.column('bbox_min_lng', sa.Float), sa.column('bbox_max_lng', sa.Float),
)


def _bbox(geometry):
    polys = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    lngs = [p[0] for poly in polys for p in poly[0]]
    lats = [p[1] for poly in polys for p in poly[0]]
    return min(lats), max(lats), min(lngs), max(lngs)


def upgrade() -> None:
    op.add_column('service_regions', sa.Column('adjacent_region_ids', sa.JSON(), nullable=True))
    bind = op.get_bind()
    existing = {r[0]: r[1] for r in bind.execute(sa.select(regions.c.id, regions.c.adjacent_region_ids))}
    for f in json.loads(DATA.read_text())["features"]:
        p, geom = f["properties"], f["geometry"]
        mn_lat, mx_lat, mn_lng, mx_lng = _bbox(geom)
        values = dict(name=p["name"], state=p["state"], boundary=geom,
                      bbox_min_lat=mn_lat, bbox_max_lat=mx_lat, bbox_min_lng=mn_lng, bbox_max_lng=mx_lng)
        if p["id"] in existing:
            if not existing[p["id"]] and p["id"] in ADJACENT:
                values["adjacent_region_ids"] = ADJACENT[p["id"]]
            bind.execute(regions.update().where(regions.c.id == p["id"]).values(**values))
        else:
            if p["id"] in ADJACENT:
                values["adjacent_region_ids"] = ADJACENT[p["id"]]
            bind.execute(regions.insert().values(id=p["id"], country="NG", is_active=True, priority=0, **values))


def downgrade() -> None:
    ids = [f["properties"]["id"] for f in json.loads(DATA.read_text())["features"]
           if f["properties"]["id"] not in ("ng-fct", "ng-lagos")]
    bind = op.get_bind()
    used = {r[0] for r in bind.execute(sa.text("SELECT DISTINCT region_id FROM rides WHERE region_id IS NOT NULL"))}
    bind.execute(regions.delete().where(regions.c.id.in_([i for i in ids if i not in used])))
    op.drop_column('service_regions', 'adjacent_region_ids')
