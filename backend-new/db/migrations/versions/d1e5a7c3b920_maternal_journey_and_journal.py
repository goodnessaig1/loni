"""Maternal journey: due-date fields on users, journal, saved hospitals, postpartum check-ins, birth readiness, concerns

Revision ID: d1e5a7c3b920
Revises: c8b2e4f6a913
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd1e5a7c3b920'
down_revision: Union[str, Sequence[str], None] = 'c8b2e4f6a913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('users') as b:
        b.add_column(sa.Column('edd', sa.Date(), nullable=True))
        b.add_column(sa.Column('edd_latest', sa.Date(), nullable=True))
        b.add_column(sa.Column('edd_method', sa.String(length=20), nullable=True))
        b.add_column(sa.Column('birth_recorded_at', sa.DateTime(timezone=True), nullable=True))

    op.create_table(
        'journal_entries',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('user_id', sa.String(length=12), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('title', sa.String(length=120), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('style', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_journal_user_updated', 'journal_entries', ['user_id', 'updated_at'])

    op.create_table(
        'user_hospitals',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('user_id', sa.String(length=12), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('address', sa.String(length=300), nullable=True),
        sa.Column('place_id', sa.String(length=200), nullable=True),
        sa.Column('lat', sa.String(length=32), nullable=True),
        sa.Column('lng', sa.String(length=32), nullable=True),
        sa.Column('is_primary', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('user_id', 'place_id', name='uq_user_hospital_place'),
    )
    op.create_index('ix_user_hospitals_user', 'user_hospitals', ['user_id'])

    op.create_table(
        'postpartum_checkins',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('user_id', sa.String(length=12), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('period_week', sa.Integer(), nullable=False),
        sa.Column('section', sa.String(length=20), nullable=False),
        sa.Column('answers', sa.JSON(), nullable=False),
        sa.Column('flags', sa.JSON(), nullable=False),
        sa.Column('level', sa.String(length=12), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('user_id', 'period_week', 'section', name='uq_pp_checkin_user_period_section'),
    )

    op.create_table(
        'birth_readiness',
        sa.Column('user_id', sa.String(length=12), sa.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('answers', sa.JSON(), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        'maternal_concerns',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('user_id', sa.String(length=12), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('text', sa.Text(), nullable=False),
        sa.Column('level', sa.String(length=12), nullable=False),
        sa.Column('signals', sa.JSON(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False, server_default='open'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_maternal_concerns_user', 'maternal_concerns', ['user_id'])


def downgrade() -> None:
    op.drop_index('ix_maternal_concerns_user', table_name='maternal_concerns')
    op.drop_table('maternal_concerns')
    op.drop_table('birth_readiness')
    op.drop_table('postpartum_checkins')
    op.drop_index('ix_user_hospitals_user', table_name='user_hospitals')
    op.drop_table('user_hospitals')
    op.drop_index('ix_journal_user_updated', table_name='journal_entries')
    op.drop_table('journal_entries')
    with op.batch_alter_table('users') as b:
        b.drop_column('birth_recorded_at')
        b.drop_column('edd_method')
        b.drop_column('edd_latest')
        b.drop_column('edd')
