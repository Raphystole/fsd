"""Équipements de maintenance et composants hiérarchiques."""
import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import CheckConstraint, Date, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.types import Uuid

from .database import Base, get_db
from .auth import require_permission
from .equipment_structure import ensure_equipment_components, validate_component_parent


class Equipment(Base):
    __tablename__ = "maintenance_equipments"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(150))


class EquipmentLayout(Base):
    """Catalogue et implantation, sans modifier les fiches équipements existantes."""

    __tablename__ = "maintenance_equipment_layouts"
    __table_args__ = (
        CheckConstraint("plan_x IS NULL OR (plan_x >= 0 AND plan_x <= 100)", name="ck_equipment_plan_x"),
        CheckConstraint("plan_y IS NULL OR (plan_y >= 0 AND plan_y <= 100)", name="ck_equipment_plan_y"),
        CheckConstraint("(plan_x IS NULL) = (plan_y IS NULL)", name="ck_equipment_plan_coordinates"),
    )

    equipment_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("maintenance_equipments.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(50), default="other")
    zone: Mapped[str] = mapped_column(String(150), default="")
    plan_x: Mapped[Decimal | None] = mapped_column(Numeric(6, 3), nullable=True)
    plan_y: Mapped[Decimal | None] = mapped_column(Numeric(6, 3), nullable=True)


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


class EquipmentPlacement(BaseModel):
    kind: str = Field(default="other", min_length=1, max_length=50)
    zone: str = Field(default="", max_length=150)
    plan_x: float | None = Field(default=None, ge=0, le=100)
    plan_y: float | None = Field(default=None, ge=0, le=100)

    @field_validator("kind")
    @classmethod
    def clean_kind(cls, value):
        if not value.strip():
            raise ValueError("Le type est obligatoire")
        return value.strip()

    @field_validator("zone")
    @classmethod
    def clean_zone(cls, value):
        return value.strip()

    @model_validator(mode="after")
    def require_coordinate_pair(self):
        if (self.plan_x is None) != (self.plan_y is None):
            raise ValueError("Les deux coordonnées du plan doivent être renseignées ensemble")
        return self


class EquipmentCreate(EquipmentPlacement):
    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=150)
    components: list[EquipmentComponentSeed] = Field(default_factory=list, max_length=100)

    @field_validator("code", "name")
    @classmethod
    def clean_required_text(cls, value):
        if not value.strip():
            raise ValueError("Ce champ est obligatoire")
        return value.strip()


class EquipmentWrite(EquipmentPlacement):
    name: str = Field(min_length=1, max_length=150)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value):
        if not value.strip():
            raise ValueError("Le nom est obligatoire")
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
    kind: str = "other"
    zone: str = ""
    plan_x: float | None = None
    plan_y: float | None = None
    components: list[EquipmentComponentRead]


router = APIRouter(prefix="/api/equipments", tags=["Équipements"], dependencies=[Depends(require_permission("equipment"))])


CATALOG_EQUIPMENT = (
    dict(code="DISA", name="DISA", kind="disa", zone="Moulage", plan_x=34, plan_y=16),
    dict(code="KUTTNER", name="Décocheuse (Kuttner)", kind="knockout", zone="Décochage", plan_x=34, plan_y=66),
    dict(code="GRENAILLEUSE", name="Grenailleuse", kind="shotblast", zone="Grenaillage", plan_x=22, plan_y=81),
    dict(code="ASPIRATION-BMD", name="Aspiration BMD", kind="aspiration-bmd", zone="", plan_x=None, plan_y=None),
    dict(code="SK60", name="SK60", kind="sk60", zone="Sablerie", plan_x=57, plan_y=48),
    dict(code="FUSION", name="Fours Fusion", kind="fusion", zone="Fusion", plan_x=55, plan_y=15),
    dict(code="MAINTIEN", name="Four Maintien", kind="holding", zone="Fusion", plan_x=49, plan_y=29),
    dict(code="MALAXEUR", name="Malaxeur", kind="mixer", zone="Sablerie", plan_x=43, plan_y=50),
)
CONVEYOR_PLACEMENT = EquipmentPlacement(kind="conveyor", zone="Sablerie / convoyage", plan_x=32, plan_y=40)


def require_equipment(db: Session, equipment_code: str) -> Equipment:
    equipment = db.scalar(select(Equipment).where(Equipment.code == equipment_code))
    if equipment is None:
        raise HTTPException(404, "Équipement introuvable")
    return equipment


def write_equipment_layout(db: Session, equipment: Equipment, payload: EquipmentPlacement):
    layout = db.get(EquipmentLayout, equipment.id)
    if layout is None:
        layout = EquipmentLayout(equipment_id=equipment.id)
        db.add(layout)
    for field in ("kind", "zone", "plan_x", "plan_y"):
        setattr(layout, field, getattr(payload, field))


def equipment_read(db: Session, equipment: Equipment) -> EquipmentRead:
    components = db.scalars(
        select(EquipmentComponent)
        .where(EquipmentComponent.equipment_id == equipment.id)
        .order_by(EquipmentComponent.sort_order, EquipmentComponent.code)
    ).all()
    layout = db.get(EquipmentLayout, equipment.id)
    codes = {component.id: component.code for component in components}
    return EquipmentRead(
        id=equipment.id,
        code=equipment.code,
        name=equipment.name,
        kind=layout.kind if layout else ("conveyor" if equipment.code == "1SB105" else "other"),
        zone=layout.zone if layout else "",
        plan_x=float(layout.plan_x) if layout and layout.plan_x is not None else None,
        plan_y=float(layout.plan_y) if layout and layout.plan_y is not None else None,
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


@router.post("/catalog/initialize", response_model=list[EquipmentRead])
def initialize_equipment_catalog(db: Session = Depends(get_db)):
    """Ajoute les machines initiales, sans réinitialiser une fiche ou un placement."""
    catalog = (*CATALOG_EQUIPMENT, dict(code="1SB105", name="Tapis 1SB105", **CONVEYOR_PLACEMENT.model_dump()))
    for fields in catalog:
        equipment = db.scalar(select(Equipment).where(Equipment.code == fields["code"]))
        if equipment is None:
            if fields["code"] == "1SB105":
                # Sa première ouverture importe ses fiches locales depuis Conveyor.
                continue
            try:
                with db.begin_nested():
                    equipment = Equipment(code=fields["code"], name=fields["name"])
                    db.add(equipment)
                    db.flush()
            except IntegrityError:
                # Deux onglets peuvent initialiser le catalogue en même temps.
                equipment = require_equipment(db, fields["code"])
        if db.get(EquipmentLayout, equipment.id) is None:
            try:
                with db.begin_nested():
                    write_equipment_layout(db, equipment, EquipmentPlacement(**{
                        key: fields[key] for key in ("kind", "zone", "plan_x", "plan_y")
                    }))
                    db.flush()
            except IntegrityError:
                # Le placement créé par l'autre requête est conservé.
                if db.get(EquipmentLayout, equipment.id) is None:
                    raise
        db.flush()
        ensure_equipment_components(db, equipment)
    db.commit()
    return list_equipments(db)


@router.get("/{equipment_code}", response_model=EquipmentRead)
def get_equipment(equipment_code: str, db: Session = Depends(get_db)):
    return equipment_read(db, require_equipment(db, equipment_code))


@router.post("", response_model=EquipmentRead, status_code=201)
def create_equipment(payload: EquipmentCreate, db: Session = Depends(get_db)):
    if db.scalar(select(Equipment.id).where(Equipment.code == payload.code)) is not None:
        raise HTTPException(409, "Un équipement porte déjà ce code")
    equipment = Equipment(code=payload.code, name=payload.name)
    db.add(equipment)
    db.flush()
    placement = payload
    if equipment.code == "1SB105" and not ({"kind", "zone", "plan_x", "plan_y"} & payload.model_fields_set):
        placement = CONVEYOR_PLACEMENT
    write_equipment_layout(db, equipment, placement)
    for item in payload.components:
        db.add(EquipmentComponent(equipment_id=equipment.id, **item.model_dump()))
    db.flush()
    ensure_equipment_components(db, equipment)
    db.commit()
    db.refresh(equipment)
    return equipment_read(db, equipment)


@router.put("/{equipment_code}", response_model=EquipmentRead)
def update_equipment(equipment_code: str, payload: EquipmentWrite, db: Session = Depends(get_db)):
    equipment = require_equipment(db, equipment_code)
    equipment.name = payload.name
    write_equipment_layout(db, equipment, payload)
    db.flush()
    ensure_equipment_components(db, equipment)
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
    if "parent_code" in payload.model_fields_set:
        validate_component_parent(db, equipment.id, component.id, parent.id if parent else None)
        component.parent_id = parent.id if parent else None
    component.life = payload.life
    component.last = payload.last
    component.next = payload.next
    component.note = payload.note.strip()
    component.sort_order = payload.sort_order
    db.commit()
    db.refresh(equipment)
    return equipment_read(db, equipment)
