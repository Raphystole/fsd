"""Ordres de travail et affectations à l'équipe de maintenance."""
import uuid
from datetime import date, datetime, timezone
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, delete, func, or_, select, update
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.types import Uuid

from .auth import User, require_permission
from .database import Base, get_db
from .equipment import Equipment, EquipmentComponent
from .equipment_structure import equipment_tree_data


CATEGORIES = {"correctif": "Correctif", "preventif": "Préventif", "amelioration": "Amélioration", "reglementaire": "Contrôle réglementaire", "autre": "Autre"}
LEGACY_PRIORITY_NUMBERS = {"urgente": 1, "haute": 2, "normale": 3, "basse": 4}
MAX_PRIORITY = 2_147_483_647
STATUSES = {"a_faire": "À faire", "planifie": "Planifié", "en_cours": "En cours", "en_attente": "En attente", "termine": "Terminé", "annule": "Annulé"}
Category = Literal["correctif", "preventif", "amelioration", "reglementaire", "autre"]
Status = Literal["a_faire", "planifie", "en_cours", "en_attente", "termine", "annule"]


def utc_now():
    return datetime.now(timezone.utc)


def paris_today():
    return datetime.now(ZoneInfo("Europe/Paris")).date()


class MaintenanceTeamMember(Base):
    __tablename__ = "maintenance_team_members"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"), nullable=True)

    @property
    def display_name(self):
        return f"{self.first_name} {self.last_name}".strip()


class WorkOrder(Base):
    __tablename__ = "work_orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(30), default="correctif", index=True)
    # Keep compatibility with the existing PostgreSQL column and older labels.
    priority: Mapped[str] = mapped_column(String(20), index=True)
    status: Mapped[str] = mapped_column(String(20), default="a_faire", index=True)
    order_date: Mapped[date] = mapped_column(Date, default=paris_today)
    equipment_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("maintenance_equipments.id"), nullable=True, index=True)
    component_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("maintenance_equipment_components.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer, default=1)

    @property
    def reference(self):
        return f"OT-{self.id:06d}"


class WorkOrderAssignee(Base):
    __tablename__ = "work_order_assignees"

    work_order_id: Mapped[int] = mapped_column(Integer, ForeignKey("work_orders.id", ondelete="CASCADE"), primary_key=True)
    member_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("maintenance_team_members.id"), primary_key=True)


class WorkOrderWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=20000)
    category: Category = "correctif"
    priority: int = Field(strict=True, ge=0, le=MAX_PRIORITY)
    status: Status = "a_faire"
    order_date: date = Field(default_factory=paris_today)
    equipment_id: uuid.UUID | None = None
    component_id: uuid.UUID | None = None
    assignee_ids: list[uuid.UUID] = Field(default_factory=list, max_length=200)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value):
        if not value.strip():
            raise ValueError("Le titre est obligatoire")
        return value.strip()

    @field_validator("description")
    @classmethod
    def clean_description(cls, value):
        return value.strip()

    @field_validator("assignee_ids")
    @classmethod
    def unique_assignees(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("Une personne ne peut être affectée qu'une seule fois")
        return value


class WorkOrderUpdate(WorkOrderWrite):
    version: int = Field(ge=1)


router = APIRouter(prefix="/api/work-orders", tags=["Ordres de travail"], dependencies=[Depends(require_permission("interventions"))])


def current_assignee_ids(db, order_id):
    return set(db.scalars(select(WorkOrderAssignee.member_id).where(WorkOrderAssignee.work_order_id == order_id)).all())


def validate_targets(db, payload, historical_assignees=None):
    if payload.equipment_id is not None and db.get(Equipment, payload.equipment_id) is None:
        raise HTTPException(422, "L'équipement est introuvable")
    if payload.component_id is not None:
        component = db.get(EquipmentComponent, payload.component_id)
        if component is None or payload.equipment_id is None or component.equipment_id != payload.equipment_id:
            raise HTTPException(422, "Le composant doit appartenir à l'équipement sélectionné")
    if payload.assignee_ids:
        members = db.scalars(select(MaintenanceTeamMember).where(MaintenanceTeamMember.id.in_(payload.assignee_ids)).with_for_update()).all()
        by_id = {member.id: member for member in members}
        historical_assignees = historical_assignees or set()
        for member_id in payload.assignee_ids:
            member = by_id.get(member_id)
            if member is None or (not member.is_active and member_id not in historical_assignees):
                raise HTTPException(422, "Les personnes affectées doivent exister et être actives")


def replace_assignees(db, order_id, member_ids):
    db.execute(delete(WorkOrderAssignee).where(WorkOrderAssignee.work_order_id == order_id))
    db.add_all([WorkOrderAssignee(work_order_id=order_id, member_id=member_id) for member_id in member_ids])


def as_utc(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def work_order_read(db, order):
    path = []
    if order.equipment_id is not None:
        equipment = db.get(Equipment, order.equipment_id)
        if equipment is not None:
            path = [equipment.name]
        components = db.scalars(select(EquipmentComponent).where(EquipmentComponent.equipment_id == order.equipment_id)).all()
        by_id = {component.id: component for component in components}
        component = by_id.get(order.component_id)
        chain, seen = [], set()
        while component is not None and component.id not in seen:
            seen.add(component.id)
            chain.append(component.name)
            component = by_id.get(component.parent_id)
        path.extend(reversed(chain))
    members = db.scalars(select(MaintenanceTeamMember).join(WorkOrderAssignee, WorkOrderAssignee.member_id == MaintenanceTeamMember.id).where(WorkOrderAssignee.work_order_id == order.id).order_by(MaintenanceTeamMember.last_name, MaintenanceTeamMember.first_name, MaintenanceTeamMember.id)).all()
    creator = db.get(User, order.created_by)
    priority = LEGACY_PRIORITY_NUMBERS.get(order.priority)
    if priority is None:
        priority = int(order.priority)
    return {
        "id": order.id, "reference": order.reference, "title": order.title, "description": order.description,
        "category": order.category, "priority": priority, "status": order.status, "order_date": order.order_date,
        "equipment_id": order.equipment_id, "component_id": order.component_id, "target_path": path,
        "assignees": [{"id": member.id, "display_name": member.display_name, "is_active": member.is_active} for member in members],
        "created_at": as_utc(order.created_at), "updated_at": as_utc(order.updated_at),
        "created_by": {"id": order.created_by, "display_name": (creator.nickname or f"{creator.first_name} {creator.last_name}".strip()) if creator else "Utilisateur supprimé"}, "version": order.version,
    }


def require_order(db, order_id, lock=False):
    query = select(WorkOrder).where(WorkOrder.id == order_id)
    if lock:
        query = query.with_for_update()
    order = db.scalar(query)
    if order is None:
        raise HTTPException(404, "Ordre de travail introuvable")
    return order


@router.get("/options")
def work_order_options(db: Session = Depends(get_db)):
    members = db.scalars(select(MaintenanceTeamMember).where(MaintenanceTeamMember.is_active.is_(True)).order_by(MaintenanceTeamMember.last_name, MaintenanceTeamMember.first_name)).all()
    return {
        "categories": [{"value": value, "label": label} for value, label in CATEGORIES.items()],
        "statuses": [{"value": value, "label": label} for value, label in STATUSES.items()],
        "team_members": [
            {"id": member.id, "display_name": member.display_name, "is_active": member.is_active, "user_id": member.user_id}
            for member in members
        ],
        "equipments": equipment_tree_data(db),
    }


@router.get("")
def list_work_orders(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    search: str | None = Query(None, max_length=200),
    status: Status | None = None,
    category: Category | None = None,
    priority: int | None = Query(None, ge=0, le=MAX_PRIORITY),
    assignee_id: uuid.UUID | None = None,
    equipment_id: uuid.UUID | None = None,
    db: Session = Depends(get_db),
):
    filters = []
    for field, value in ((WorkOrder.status, status), (WorkOrder.category, category), (WorkOrder.equipment_id, equipment_id)):
        if value is not None:
            filters.append(field == value)
    if priority is not None:
        matches = [str(priority)]
        matches.extend(name for name, number in LEGACY_PRIORITY_NUMBERS.items() if number == priority)
        filters.append(WorkOrder.priority.in_(matches))
    if assignee_id is not None:
        filters.append(WorkOrder.id.in_(select(WorkOrderAssignee.work_order_id).where(WorkOrderAssignee.member_id == assignee_id)))
    if search and search.strip():
        term = search.strip()
        escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        parts = [WorkOrder.title.ilike(f"%{escaped}%", escape="\\"), WorkOrder.description.ilike(f"%{escaped}%", escape="\\")]
        if term.upper().startswith("OT-") and term[3:].isdigit():
            parts.append(WorkOrder.id == int(term[3:]))
        filters.append(or_(*parts))
    total = db.scalar(select(func.count()).select_from(WorkOrder).where(*filters))
    orders = db.scalars(select(WorkOrder).where(*filters).order_by(WorkOrder.created_at.desc(), WorkOrder.id.desc()).limit(limit).offset(offset)).all()
    return {"items": [work_order_read(db, order) for order in orders], "total": total, "limit": limit, "offset": offset}


@router.post("", status_code=201)
def create_work_order(payload: WorkOrderWrite, db: Session = Depends(get_db), actor=Depends(require_permission("interventions"))):
    validate_targets(db, payload)
    fields = payload.model_dump(exclude={"assignee_ids", "priority"})
    order = WorkOrder(**fields, priority=str(payload.priority), created_by=actor.user.id)
    db.add(order)
    db.flush()
    replace_assignees(db, order.id, payload.assignee_ids)
    db.commit()
    db.refresh(order)
    return work_order_read(db, order)


@router.get("/{order_id}")
def get_work_order(order_id: int, db: Session = Depends(get_db)):
    return work_order_read(db, require_order(db, order_id))


@router.put("/{order_id}")
def update_work_order(order_id: int, payload: WorkOrderUpdate, db: Session = Depends(get_db)):
    order = require_order(db, order_id, lock=True)
    conflict = "Cet ordre de travail a été modifié. Rechargez-le avant de réessayer."
    if order.version != payload.version:
        raise HTTPException(409, conflict)
    validate_targets(db, payload, current_assignee_ids(db, order_id))
    fields = payload.model_dump(exclude={"assignee_ids", "version"})
    fields.update(priority=str(payload.priority), updated_at=utc_now(), version=payload.version + 1)
    changed = db.execute(update(WorkOrder).where(WorkOrder.id == order_id, WorkOrder.version == payload.version).values(**fields).execution_options(synchronize_session=False))
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(409, conflict)
    replace_assignees(db, order_id, payload.assignee_ids)
    db.commit()
    db.refresh(order)
    return work_order_read(db, order)
