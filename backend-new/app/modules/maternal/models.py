"""Mother-owned records for the pregnancy / postpartum journey. Every row is scoped to one user and only ever read by her
(partners see derived summaries through the partner endpoints, never these rows)."""
from sqlalchemy import JSON, Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.sql import func

from app.core.database import Base


class JournalEntry(Base):
    __tablename__ = 'journal_entries'

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(12), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    title = Column(String(120), nullable=False)
    body = Column(Text, nullable=False, default='')
    style = Column(JSON, nullable=True)  # {color, font, weight, size, align}
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    __table_args__ = (Index('ix_journal_user_updated', 'user_id', 'updated_at'),)


class UserHospital(Base):
    __tablename__ = 'user_hospitals'

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(12), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    name = Column(String(200), nullable=False)
    address = Column(String(300), nullable=True)
    place_id = Column(String(200), nullable=True)
    lat = Column(String(32), nullable=True)
    lng = Column(String(32), nullable=True)
    is_primary = Column(Boolean, nullable=False, default=False, server_default='false')
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint('user_id', 'place_id', name='uq_user_hospital_place'),
        Index('ix_user_hospitals_user', 'user_id'),
    )


class PostpartumCheckin(Base):
    """One section (physical | baby | wellbeing | routine) answered in one check-in period (postpartum week milestone)."""
    __tablename__ = 'postpartum_checkins'

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(12), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    period_week = Column(Integer, nullable=False)
    section = Column(String(20), nullable=False)
    answers = Column(JSON, nullable=False)
    flags = Column(JSON, nullable=False)  # server-computed, e.g. ["heavy_bleeding"]
    level = Column(String(12), nullable=False, default='ok')  # ok | attention | danger
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    __table_args__ = (UniqueConstraint('user_id', 'period_week', 'section', name='uq_pp_checkin_user_period_section'),)


class BirthReadiness(Base):
    __tablename__ = 'birth_readiness'

    user_id = Column(String(12), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    answers = Column(JSON, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class MaternalConcern(Base):
    """"Something else has happened": her own words, triaged on the server. Private to her and the care team."""
    __tablename__ = 'maternal_concerns'

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(12), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    text = Column(Text, nullable=False)
    level = Column(String(12), nullable=False)  # support | danger
    signals = Column(JSON, nullable=False)
    status = Column(String(20), nullable=False, default='open', server_default='open')
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (Index('ix_maternal_concerns_user', 'user_id'),)
