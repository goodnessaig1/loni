"""users.birth_date: the baby's birthday as a local calendar date (postpartum day counts use her own calendar)

Revision ID: e3f1b9c4d270
Revises: d1e5a7c3b920
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'e3f1b9c4d270'
down_revision: Union[str, Sequence[str], None] = 'd1e5a7c3b920'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('users') as b:
        b.add_column(sa.Column('birth_date', sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('users') as b:
        b.drop_column('birth_date')
