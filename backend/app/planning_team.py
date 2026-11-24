"""Annuaire maintenance géré dans Planning, partagé avec les ordres de travail."""
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import ForeignKey, JSON, String, select
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.types import Uuid

from .auth import require_permission
from .database import Base, get_db
from .work_orders import MaintenanceTeamMember


WorkPattern = Literal["3x8", "journee"]
TIME_PATTERN = r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$"


class MaintenanceTeamMemberProfile(Base):
    __tablename__ = "maintenance_team_member_profiles"

    member_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("maintenance_team_members.id", ondelete="CASCADE"), primary_key=True
    )
    job_title: Mapped[str] = mapped_column(String(100), default="")
    team_name: Mapped[str] = mapped_column(String(100), default="")
    work_pattern: Mapped[str | None] = mapped_column(String(20), nullable=True)
    default_schedule: Mapped[list] = mapped_column(JSON, default=list)


class ScheduleDay(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day: int = Field(ge=1, le=7, strict=True)
    start: str | None = Field(default=None, pattern=TIME_PATTERN)
    end: str | None = Field(default=None, pattern=TIME_PATTERN)

    @model_validator(mode="after")
    def require_valid_pair(self):
        if (self.start is None) != (self.end is None):
            raise ValueError("Les heures de début et de fin doivent être renseignées ensemble")
        if self.start is not None and self.start == self.end:
            raise ValueError("Les heures de début et de fin doivent être différentes")
        return self


def validate_schedule(value):
    if value is None:
        raise ValueError("Les horaires doivent être une liste")
    if len({entry.day for entry in value}) != len(value):
        raise ValueError("Chaque jour ne peut figurer qu'une seule fois")
    return value


class TeamCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    is_active: bool = True
    job_title: str = Field(default="", max_length=100)
    team_name: str = Field(default="", max_length=100)
    work_pattern: WorkPattern | None = None
    default_schedule: list[ScheduleDay] = Field(default_factory=list, max_length=7)

    @field_validator("first_name", "last_name")
    @classmethod
    def clean_name(cls, value):
        if not value.strip():
            raise ValueError("Le prénom et le nom sont obligatoires")
        return value.strip()

    @field_validator("job_title", "team_name")
    @classmethod
    def clean_optional_text(cls, value):
        return value.strip()

    @field_validator("default_schedule")
    @classmethod
    def unique_days(cls, value):
        return validate_schedule(value)


class TeamPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, min_length=1, max_length=100)
    is_active: bool | None = None
    job_title: str | None = Field(default=None, max_length=100)
    team_name: str | None = Field(default=None, max_length=100)
    work_pattern: WorkPattern | None = None
    default_schedule: list[ScheduleDay] | None = Field(default=None, max_length=7)

    @field_validator("first_name", "last_name")
    @classmethod
    def clean_name(cls, value):
        if value is None or not value.strip():
            raise ValueError("Le prénom et le nom sont obligatoires")
        return value.strip()

    @field_validator("job_title", "team_name", "is_active")
    @classmethod
    def disallow_null(cls, value):
        if value is None:
            raise ValueError("Ce champ ne peut pas être nul")
        return value.strip() if isinstance(value, str) else value

    @field_validator("default_schedule")
    @classmethod
    def unique_days(cls, value):
        return validate_schedule(value)


PROFILE_FIELDS = {"job_title", "team_name", "work_pattern", "default_schedule"}
router = APIRouter(
    prefix="/api/planning/team",
    tags=["Équipe maintenance"],
    dependencies=[Depends(require_permission("planning"))],
)


def member_read(member, profile=None):
    return {
        "id": member.id,
        "first_name": member.first_name,
        "last_name": member.last_name,
        "display_name": member.display_name,
        "is_active": member.is_active,
        "job_title": profile.job_title if profile else "",
        "team_name": profile.team_name if profile else "",
        "work_pattern": profile.work_pattern if profile else None,
        "default_schedule": profile.default_schedule if profile else [],
    }


@router.get("")
def list_team(db: Session = Depends(get_db)):
    rows = db.execute(
        select(MaintenanceTeamMember, MaintenanceTeamMemberProfile)
        .outerjoin(MaintenanceTeamMemberProfile, MaintenanceTeamMemberProfile.member_id == MaintenanceTeamMember.id)
        .order_by(MaintenanceTeamMember.last_name, MaintenanceTeamMember.first_name, MaintenanceTeamMember.id)
    ).all()
    return [member_read(member, profile) for member, profile in rows]


@router.post("", status_code=201)
def create_member(payload: TeamCreate, db: Session = Depends(get_db)):
    member = MaintenanceTeamMember(first_name=payload.first_name, last_name=payload.last_name, is_active=payload.is_active)
    db.add(member)
    db.flush()
    profile = MaintenanceTeamMemberProfile(
        member_id=member.id,
        job_title=payload.job_title,
        team_name=payload.team_name,
        work_pattern=payload.work_pattern,
        default_schedule=[entry.model_dump() for entry in payload.default_schedule],
    )
    db.add(profile)
    db.commit()
    db.refresh(member)
    db.refresh(profile)
    return member_read(member, profile)


@router.patch("/{member_id}")
def patch_member(member_id: uuid.UUID, payload: TeamPatch, db: Session = Depends(get_db)):
    member = db.scalar(
        select(MaintenanceTeamMember).where(MaintenanceTeamMember.id == member_id).with_for_update()
    )
    if member is None:
        raise HTTPException(404, "Membre de l'équipe introuvable")
    changes = payload.model_dump(exclude_unset=True)
    for field in ("first_name", "last_name", "is_active"):
        if field in changes:
            setattr(member, field, changes[field])
    profile = db.get(MaintenanceTeamMemberProfile, member_id)
    if PROFILE_FIELDS.intersection(changes):
        if profile is None:
            profile = MaintenanceTeamMemberProfile(member_id=member_id)
            db.add(profile)
        for field in PROFILE_FIELDS.intersection(changes):
            setattr(profile, field, changes[field])
    db.commit()
    db.refresh(member)
    if profile is not None:
        db.refresh(profile)
    return member_read(member, profile)
