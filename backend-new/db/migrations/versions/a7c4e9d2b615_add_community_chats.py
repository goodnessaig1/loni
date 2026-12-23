"""Add one-on-one community chats

Revision ID: a7c4e9d2b615
Revises: e3f1b9c4d270
Create Date: 2026-12-23

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7c4e9d2b615'
down_revision: Union[str, Sequence[str], None] = 'e3f1b9c4d270'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'community_conversations',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('user_a_id', sa.String(length=12), nullable=False),
        sa.Column('user_b_id', sa.String(length=12), nullable=False),
        sa.Column('last_message_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('user_a_id < user_b_id', name='ck_community_conversation_order'),
        sa.ForeignKeyConstraint(['user_a_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_b_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_a_id', 'user_b_id', name='uq_community_conversation_pair'),
    )
    op.create_index('ix_community_conversations_a', 'community_conversations', ['user_a_id', 'last_message_id'])
    op.create_index('ix_community_conversations_b', 'community_conversations', ['user_b_id', 'last_message_id'])

    op.create_table(
        'community_messages',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('conversation_id', sa.Integer(), nullable=False),
        sa.Column('sender_id', sa.String(length=12), nullable=False),
        sa.Column('client_id', sa.String(length=64), nullable=False),
        sa.Column('body', sa.Text(), server_default='', nullable=False),
        sa.Column('image_url', sa.String(length=500), nullable=True),
        sa.Column('audio_url', sa.String(length=500), nullable=True),
        sa.Column('audio_ms', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['conversation_id'], ['community_conversations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['sender_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('conversation_id', 'sender_id', 'client_id', name='uq_community_message_client'),
    )
    op.create_index('ix_community_messages_thread', 'community_messages', ['conversation_id', 'id'])
    op.create_index('ix_community_messages_sender', 'community_messages', ['sender_id'])

    op.create_table(
        'community_conversation_reads',
        sa.Column('conversation_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.String(length=12), nullable=False),
        sa.Column('last_read_message_id', sa.Integer(), server_default='0', nullable=False),
        sa.ForeignKeyConstraint(['conversation_id'], ['community_conversations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('conversation_id', 'user_id'),
    )
    op.create_index(op.f('ix_community_conversation_reads_user_id'), 'community_conversation_reads', ['user_id'])

    op.create_table(
        'community_blocks',
        sa.Column('blocker_id', sa.String(length=12), nullable=False),
        sa.Column('blocked_id', sa.String(length=12), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['blocker_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['blocked_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('blocker_id', 'blocked_id'),
    )
    op.create_index(op.f('ix_community_blocks_blocked_id'), 'community_blocks', ['blocked_id'])


def downgrade() -> None:
    op.drop_table('community_blocks')
    op.drop_table('community_conversation_reads')
    op.drop_table('community_messages')
    op.drop_table('community_conversations')
