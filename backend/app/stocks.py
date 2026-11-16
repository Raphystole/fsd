"""Stock d'huiles : quantités en litres et journal des mouvements."""
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import DateTime, ForeignKey, Integer, Numeric, String, inspect, select, text
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.types import Uuid

from .database import Base, get_db


class Oil(Base):
    __tablename__ = "stock_oils"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(150))
    reference: Mapped[str] = mapped_column(String(150))
    grade: Mapped[str] = mapped_column(String(100))
    location: Mapped[str] = mapped_column(String(150))
    minimum: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)


def migrate_oil_capacity(engine):
    """Preserve existing quantities; old reserves need an explicit capacity."""
    with engine.begin() as connection:
        columns = {column['name'] for column in inspect(connection).get_columns('stock_oils')}
        if 'capacity' not in columns:
            connection.execute(text('ALTER TABLE stock_oils ADD COLUMN capacity INTEGER'))


class OilMovement(Base):
    __tablename__ = "stock_oil_movements"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    oil_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("stock_oils.id"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    balance: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    note: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class RawMaterial(Base):
    __tablename__ = "stock_raw_materials"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    category: Mapped[str] = mapped_column(String(20), index=True)
    name: Mapped[str] = mapped_column(String(150))
    reference: Mapped[str] = mapped_column(String(150))
    specification: Mapped[str] = mapped_column(String(200))
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    unit: Mapped[str] = mapped_column(String(30))
    location: Mapped[str] = mapped_column(String(150))


class OilFields(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    reference: str = Field(default="", max_length=150)
    grade: str = Field(default="", max_length=100)
    location: str = Field(default="", max_length=150)
    minimum: Decimal = Field(ge=0, le=999999999, decimal_places=3)
    capacity: int | None = Field(default=None, ge=1, le=1000)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value):
        if not value.strip():
            raise ValueError("Le nom est obligatoire")
        return value.strip()


class OilCreate(OilFields):
    quantity: Decimal = Field(ge=0, le=999999999, decimal_places=3)


class OilRead(OilCreate):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID


class MovementCreate(BaseModel):
    kind: Literal["entree", "sortie", "inventaire"]
    quantity: Decimal = Field(ge=0, le=999999999, decimal_places=3)
    note: str = Field(min_length=1, max_length=500)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value):
        if not value.strip():
            raise ValueError("Précisez le motif du mouvement")
        return value.strip()


class MovementRead(MovementCreate):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    oil_id: uuid.UUID
    balance: Decimal
    created_at: datetime


class RawMaterialFields(BaseModel):
    category: Literal["toles", "profils", "autres"]
    name: str = Field(min_length=1, max_length=150)
    reference: str = Field(default="", max_length=150)
    specification: str = Field(default="", max_length=200)
    quantity: Decimal = Field(ge=0, le=999999999, decimal_places=3)
    unit: str = Field(min_length=1, max_length=30, default="pièce")
    location: str = Field(default="", max_length=150)

    @field_validator("name", "unit")
    @classmethod
    def clean_required_text(cls, value):
        if not value.strip():
            raise ValueError("Ce champ est obligatoire")
        return value.strip()


class RawMaterialRead(RawMaterialFields):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID


router = APIRouter(prefix="/api/stocks", tags=["Stocks"])


@router.get("/oils", response_model=list[OilRead])
def list_oils(db: Session = Depends(get_db)):
    return db.scalars(select(Oil).order_by(Oil.name)).all()


@router.get("/materials", response_model=list[RawMaterialRead])
def list_materials(db: Session = Depends(get_db)):
    return db.scalars(
        select(RawMaterial).order_by(RawMaterial.category, RawMaterial.name)
    ).all()


@router.post("/materials", response_model=RawMaterialRead, status_code=201)
def create_material(payload: RawMaterialFields, db: Session = Depends(get_db)):
    material = RawMaterial(**payload.model_dump())
    db.add(material)
    db.commit()
    db.refresh(material)
    return material


@router.put("/materials/{material_id}", response_model=RawMaterialRead)
def edit_material(material_id: uuid.UUID, payload: RawMaterialFields, db: Session = Depends(get_db)):
    material = db.get(RawMaterial, material_id)
    if material is None:
        raise HTTPException(404, "Article introuvable")
    for key, value in payload.model_dump().items():
        setattr(material, key, value)
    db.commit()
    db.refresh(material)
    return material


@router.post("/oils", response_model=OilRead, status_code=201)
def create_oil(payload: OilCreate, db: Session = Depends(get_db)):
    validate_capacity(payload.capacity, payload.quantity, payload.minimum)
    oil = Oil(**payload.model_dump())
    db.add(oil)
    db.flush()
    db.add(OilMovement(oil_id=oil.id, kind="inventaire", quantity=oil.quantity,
                       balance=oil.quantity, note="Stock initial"))
    db.commit()
    return oil


def require_oil(db, oil_id):
    oil = db.scalar(select(Oil).where(Oil.id == oil_id).with_for_update())
    if oil is None:
        raise HTTPException(404, "Huile introuvable")
    return oil


@router.put("/oils/{oil_id}", response_model=OilRead)
def edit_oil(oil_id: uuid.UUID, payload: OilFields, db: Session = Depends(get_db)):
    oil = require_oil(db, oil_id)
    validate_capacity(payload.capacity, oil.quantity, payload.minimum)
    for key, value in payload.model_dump().items():
        setattr(oil, key, value)
    db.commit()
    return oil


@router.get("/movements", response_model=list[MovementRead])
def list_movements(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    oil_id: uuid.UUID | None = None,
    db: Session = Depends(get_db),
):
    statement = select(OilMovement)
    if oil_id is not None:
        statement = statement.where(OilMovement.oil_id == oil_id)
    return db.scalars(
        statement.order_by(OilMovement.created_at.desc(), OilMovement.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()


@router.post("/oils/{oil_id}/movements", response_model=OilRead, status_code=201)
def create_movement(oil_id: uuid.UUID, payload: MovementCreate, db: Session = Depends(get_db)):
    oil = require_oil(db, oil_id)
    if payload.kind != "inventaire" and payload.quantity == 0:
        raise HTTPException(422, "La quantité doit être supérieure à zéro")
    balance = payload.quantity if payload.kind == "inventaire" else oil.quantity + (
        payload.quantity if payload.kind == "entree" else -payload.quantity)
    if balance < 0:
        raise HTTPException(409, "Stock insuffisant pour cette sortie")
    if balance > Decimal("999999999"):
        raise HTTPException(422, "Quantité maximale dépassée")
    validate_capacity(oil.capacity, balance, oil.minimum)
    oil.quantity = balance
    db.add(OilMovement(oil_id=oil.id, balance=balance, **payload.model_dump()))
    db.commit()
    return oil


def validate_capacity(capacity, quantity, minimum):
    if capacity is not None and quantity > capacity:
        raise HTTPException(422, "Le stock dépasse la capacité du contenant")
    if capacity is not None and minimum > capacity:
        raise HTTPException(422, "Le seuil minimum dépasse la capacité du contenant")
