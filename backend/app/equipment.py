"""Équipements de maintenance et composants hiérarchiques."""
import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Date, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.types import Uuid

from .database import Base, get_db


class Equipment(Base):
    __tablename__ = "maintenance_equipments"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(150))


class EquipmentComponent(Base):
    __tablename__ = "maintenance_equipment_components"
    __table_args__ = (UniqueConstraint("equipment_id", "code", name="uq_equipment_component_code"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    equipment_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("maintenance_equipments.id", ondelete="CASCADE"), index=True)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("maintenance_equipment_components.id", ondelete="CASCADE"), nullable=True)
    code: Mapped[str] = mapped_column(String(50))
    name: Mapped[str] = mapped_column(String(150))
    life: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    last: Mapped[date | None] = mapped_column(Date, nullable=True)
    next: Mapped[date | None] = mapped_column(Date, nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class EquipmentComponentSeed(BaseModel):
    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=150)
    life: Decimal = Field(ge=0, le=100, decimal_places=2)
    last: date | None = None
    next: date | None = None
    note: str = Field(default="", max_length=2000)
    sort_order: int = Field(default=0, ge=0)


class EquipmentCreate(BaseModel):
    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=150)
    components: list[EquipmentComponentSeed] = Field(default_factory=list, max_length=100)

    @field_validator("code", "name")
    @classmethod
    def clean_required_text(cls, value):
        if not value.strip():
            raise ValueError("Ce champ est obligatoire")
        return value.strip()


class EquipmentComponentWrite(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    parent_code: str | None = Field(default=None, max_length=50)
    life: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=2)
    last: date | None = None
    next: date | None = None
    note: str = Field(default="", max_length=2000)
    sort_order: int = Field(default=0, ge=0)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value):
        if value is not None and not value.strip():
            raise ValueError("Le nom est obligatoire")
        return value.strip() if value is not None else value


class EquipmentComponentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    parent_code: str | None
    life: Decimal | None
    last: date | None
    next: date | None
    note: str
    sort_order: int


class EquipmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    components: list[EquipmentComponentRead]


router = APIRouter(prefix="/api/equipments", tags=["Équipements"])


def equipment_read(db: Session, equipment: Equipment) -> EquipmentRead:
    components = db.scalars(
        select(EquipmentComponent)
        .where(EquipmentComponent.equipment_id == equipment.id)
        .order_by(EquipmentComponent.sort_order, EquipmentComponent.code)
    ).all()
    codes = {component.id: component.code for component in components}
    return EquipmentRead(
        id=equipment.id,
        code=equipment.code,
        name=equipment.name,
        components=[
            EquipmentComponentRead(
                id=component.id,
                code=component.code,
                name=component.name,
                parent_code=codes.get(component.parent_id),
                life=component.life,
                last=component.last,
                next=component.next,
                note=component.note or "",
                sort_order=component.sort_order,
            )
            for component in components
        ],
    )


@router.get("", response_model=list[EquipmentRead])
def list_equipments(db: Session = Depends(get_db)):
    equipment = db.scalars(select(Equipment).order_by(Equipment.name, Equipment.code)).all()
    return [equipment_read(db, item) for item in equipment]


@router.get("/{equipment_code}", response_model=EquipmentRead)
def get_equipment(equipment_code: str, db: Session = Depends(get_db)):
    equipment = db.scalar(select(Equipment).where(Equipment.code == equipment_code))
    if equipment is None:
        raise HTTPException(404, "Équipement introuvable")
    return equipment_read(db, equipment)


@router.post("", response_model=EquipmentRead, status_code=201)
def create_equipment(payload: EquipmentCreate, db: Session = Depends(get_db)):
    if db.scalar(select(Equipment.id).where(Equipment.code == payload.code)) is not None:
        raise HTTPException(409, "Un équipement porte déjà ce code")
    equipment = Equipment(code=payload.code, name=payload.name)
    db.add(equipment)
    db.flush()
    for item in payload.components:
        db.add(EquipmentComponent(equipment_id=equipment.id, **item.model_dump()))
    db.commit()
    db.refresh(equipment)
    return equipment_read(db, equipment)


@router.put("/{equipment_code}/components/{component_code}", response_model=EquipmentRead)
def save_equipment_component(
    equipment_code: str,
    component_code: str,
    payload: EquipmentComponentWrite,
    db: Session = Depends(get_db),
):
    equipment = db.scalar(select(Equipment).where(Equipment.code == equipment_code))
    if equipment is None:
        raise HTTPException(404, "Équipement introuvable")

    component = db.scalar(
        select(EquipmentComponent).where(
            EquipmentComponent.equipment_id == equipment.id,
            EquipmentComponent.code == component_code,
        )
    )
    parent = None
    if payload.parent_code:
        parent = db.scalar(
            select(EquipmentComponent).where(
                EquipmentComponent.equipment_id == equipment.id,
                EquipmentComponent.code == payload.parent_code,
            )
        )
        if parent is None:
            raise HTTPException(422, "Le composant parent est introuvable")
        if parent.code == component_code:
            raise HTTPException(422, "Un composant ne peut pas être son propre parent")

    if component is None:
        component = EquipmentComponent(
            equipment_id=equipment.id,
            code=component_code,
            name=payload.name or component_code,
        )
        db.add(component)
    component.name = payload.name or component.name
    component.parent_id = parent.id if parent else None
    component.life = payload.life
    component.last = payload.last
    component.next = payload.next
    component.note = payload.note.strip()
    component.sort_order = payload.sort_order
    db.commit()
    db.refresh(equipment)
    return equipment_read(db, equipment)
