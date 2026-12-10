"""Geographic ride dispatch: service regions, staged radius, offer expiry, ride versions, idempotency

Revision ID: a3e7d1c9f204
Revises: f2c6a9d4e811
Create Date: 2026-11-26

Additive only (new table, nullable / defaulted columns, indexes), safe to run on a live database.

Data changes:
  * open offers from before this migration have no expiry, so they are closed (EXPIRED). Rides still
    searching are picked up by the timeout sweeper within a stage and re-offered under the new rules;
  * rides still searching get search_started_at/stage_started_at = updated_at, so their deadline
    counts from when their search actually started;
  * two starter regions are inserted: Abuja FCT and Lagos State. THEIR BOUNDARIES ARE APPROXIMATE
    (hand-drawn, ~1-3 km error at the edges). Replace them with official boundaries through
    PUT /admin/dispatch/regions/{id} before relying on edge behaviour.

Rollback: `alembic downgrade f2c6a9d4e811` drops the new table, columns and indexes. Rides created
while this ran keep working on the old code (it ignores the new columns).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'a3e7d1c9f204'
down_revision: Union[str, Sequence[str], None] = 'f2c6a9d4e811'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


FCT = [[6.75, 8.85], [6.98, 9.20], [7.30, 9.45], [7.55, 9.32], [7.62, 9.05], [7.48, 8.70],
       [7.35, 8.42], [7.05, 8.40], [6.82, 8.55], [6.75, 8.85]]
LAGOS = [[2.70, 6.37], [2.70, 6.55], [2.95, 6.58], [3.10, 6.62], [3.25, 6.66], [3.35, 6.71],
         [3.50, 6.72], [3.65, 6.70], [3.85, 6.68], [4.10, 6.62], [4.35, 6.52], [4.35, 6.40],
         [4.00, 6.42], [3.60, 6.40], [3.40, 6.38], [3.10, 6.38], [2.70, 6.37]]


def _region(rid, name, state, ring, localities):
    lats = [p[1] for p in ring]
    lngs = [p[0] for p in ring]
    return {
        "id": rid, "name": name, "country": "NG", "state": state,
        "localities": localities,                                   # JSON columns take Python objects
        "boundary": {"type": "Polygon", "coordinates": [ring]},
        "bbox_min_lat": min(lats), "bbox_max_lat": max(lats),
        "bbox_min_lng": min(lngs), "bbox_max_lng": max(lngs),
        "is_active": True, "priority": 0,
    }


def upgrade() -> None:
    regions = op.create_table(
        'service_regions',
        sa.Column('id', sa.String(40), primary_key=True),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('country', sa.String(2), nullable=False, server_default='NG'),
        sa.Column('state', sa.String(120), nullable=True),
        sa.Column('localities', sa.JSON(), nullable=True),
        sa.Column('boundary', sa.JSON(), nullable=False),
        sa.Column('bbox_min_lat', sa.Float(), nullable=False),
        sa.Column('bbox_max_lat', sa.Float(), nullable=False),
        sa.Column('bbox_min_lng', sa.Float(), nullable=False),
        sa.Column('bbox_max_lng', sa.Float(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('priority', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('ride_categories', sa.JSON(), nullable=True),
        sa.Column('radius_stages_km', sa.JSON(), nullable=True),
        sa.Column('max_radius_km', sa.Float(), nullable=True),
        sa.Column('stage_seconds', sa.Integer(), nullable=True),
        sa.Column('offer_ttl_seconds', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.bulk_insert(regions, [
        _region("ng-fct", "Abuja (FCT)", "Federal Capital Territory", FCT,
                ["Garki", "Wuse", "Maitama", "Asokoro", "Gwarinpa", "Kubwa", "Lugbe", "Gwagwalada", "Bwari", "Kuje"]),
        _region("ng-lagos", "Lagos", "Lagos State", LAGOS,
                ["Ikeja", "Lekki", "Victoria Island", "Ikoyi", "Surulere", "Yaba", "Ikorodu", "Badagry", "Epe", "Ajah"]),
    ])

    op.add_column('rides', sa.Column('region_id', sa.String(40), sa.ForeignKey('service_regions.id'), nullable=True))
    op.add_column('rides', sa.Column('dispatch_stage', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('rides', sa.Column('search_started_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('rides', sa.Column('stage_started_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('rides', sa.Column('version', sa.Integer(), nullable=False, server_default='1'))
    op.add_column('rides', sa.Column('idempotency_key', sa.String(64), nullable=True))
    op.create_index('ix_rides_region_status', 'rides', ['region_id', 'status'])
    op.create_unique_constraint('uq_rides_rider_idempotency', 'rides', ['rider_id', 'idempotency_key'])

    op.add_column('ride_offers', sa.Column('stage', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('ride_offers', sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True))
    op.create_index('ix_ride_offers_driver_status', 'ride_offers', ['driver_id', 'status'])

    op.add_column('driver_profiles', sa.Column('location_accuracy_m', sa.Float(), nullable=True))
    op.add_column('driver_profiles', sa.Column('region_id', sa.String(40), nullable=True))
    op.add_column('driver_profiles', sa.Column('allowed_region_ids', sa.JSON(), nullable=True))
    op.create_index('ix_driver_profiles_region_id', 'driver_profiles', ['region_id'])
    # Bounding-box prefilter in candidate search.
    op.create_index('ix_driver_profiles_lat_lng', 'driver_profiles', ['current_lat', 'current_lng'])

    op.execute("UPDATE ride_offers SET status = 'EXPIRED', responded_at = CURRENT_TIMESTAMP WHERE status = 'OFFERED'")
    op.execute("UPDATE rides SET search_started_at = updated_at, stage_started_at = updated_at WHERE status = 'SEARCHING'")


def downgrade() -> None:
    op.drop_index('ix_driver_profiles_lat_lng', table_name='driver_profiles')
    op.drop_index('ix_driver_profiles_region_id', table_name='driver_profiles')
    op.drop_column('driver_profiles', 'allowed_region_ids')
    op.drop_column('driver_profiles', 'region_id')
    op.drop_column('driver_profiles', 'location_accuracy_m')
    op.drop_index('ix_ride_offers_driver_status', table_name='ride_offers')
    op.drop_column('ride_offers', 'expires_at')
    op.drop_column('ride_offers', 'stage')
    op.drop_constraint('uq_rides_rider_idempotency', 'rides', type_='unique')
    op.drop_index('ix_rides_region_status', table_name='rides')
    for col in ('idempotency_key', 'version', 'stage_started_at', 'search_started_at', 'dispatch_stage', 'region_id'):
        op.drop_column('rides', col)
    op.drop_table('service_regions')
