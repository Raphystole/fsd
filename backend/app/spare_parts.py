"""Catalogue, stock par état et source, et pièces prévues pour les OT."""
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint, or_, select
from sqlalchemy.orm import Mapped, Session, mapped_column, relationship, selectinload
from sqlalchemy.types import Uuid

from .auth import require_permission
from .database import Base, get_db
from .work_orders import require_order, utc_now


MAX_QUANTITY = 2_147_483_647
Quantity = Annotated[int, Field(strict=True, ge=0, le=MAX_QUANTITY)]
PositiveQuantity = Annotated[int, Field(strict=True, gt=0, le=MAX_QUANTITY)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Condition = Literal["neuf", "repare", "a_reparer", "occasion", "autre"]


class SparePart(Base):
    __tablename__ = "stock_spare_parts"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(150))
    category: Mapped[str] = mapped_column(String(150))
    reference: Mapped[str] = mapped_column(String(150), default="")
    balances: Mapped[list["SparePartBalance"]] = relationship(order_by="SparePartBalance.source, SparePartBalance.condition")


class SparePartBalance(Base):
    __tablename__ = "stock_spare_part_balances"
    __table_args__ = (
        UniqueConstraint("part_id", "source", "condition"),
        CheckConstraint("quantity >= 0"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    part_id: Mapped[UUID] = mapped_column(ForeignKey("stock_spare_parts.id"), index=True)
    source: Mapped[str] = mapped_column(String(150))
    condition: Mapped[str] = mapped_column(String(20))
    quantity: Mapped[int] = mapped_column(Integer)


class WorkOrderSparePart(Base):
    __tablename__ = "work_order_spare_parts"
    __table_args__ = (
        UniqueConstraint("order_id", "balance_id"),
        CheckConstraint("quantity > 0 AND issued_quantity >= 0 AND issued_quantity <= quantity"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    order_id: Mapped[int] = mapped_column(ForeignKey("work_orders.id"), index=True)
    balance_id: Mapped[UUID] = mapped_column(ForeignKey("stock_spare_part_balances.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    issued_quantity: Mapped[int] = mapped_column(Integer, default=0)


class SparePartMovement(Base):
    __tablename__ = "stock_spare_part_movements"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    balance_id: Mapped[UUID] = mapped_column(ForeignKey("stock_spare_part_balances.id"), index=True)
    order_line_id: Mapped[UUID | None] = mapped_column(ForeignKey("work_order_spare_parts.id"), index=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    delta: Mapped[int] = mapped_column(Integer)
    balance_after: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class PartFields(BaseModel):
    name: Name
    category: Name
    reference: Annotated[str, StringConstraints(strip_whitespace=True, max_length=150)] = ""


class StockEntry(BaseModel):
    source: Name
    condition: Condition
    quantity: Quantity


class PartCreate(PartFields):
    initial_stock: StockEntry


class PlanQuantity(BaseModel):
    quantity: PositiveQuantity


class IssueQuantity(PlanQuantity):
    expected_issued_quantity: Quantity


catalog_access = require_permission("stocks.maintenance")
issue_access = require_permission("stocks.spare_parts_issue", "write")
stocks_router = APIRouter(prefix="/api/stocks/spare-parts", dependencies=[Depends(catalog_access)])
orders_router = APIRouter(prefix="/api/work-orders", dependencies=[Depends(require_permission("interventions"))])


def balance_read(balance):
    return {key: getattr(balance, key) for key in ("id", "source", "condition", "quantity")}


def part_read(part):
    return {
        "id": part.id, "name": part.name, "reference": part.reference, "category": part.category,
        "balances": [balance_read(balance) for balance in part.balances],
    }


def list_catalog(db, search):
    statement = select(SparePart).options(selectinload(SparePart.balances)).order_by(SparePart.name, SparePart.id)
    if search.strip():
        term = search.strip()
        statement = statement.where(or_(
            SparePart.name.icontains(term, autoescape=True),
            SparePart.reference.icontains(term, autoescape=True),
            SparePart.category.icontains(term, autoescape=True),
            SparePart.balances.any(SparePartBalance.source.icontains(term, autoescape=True)),
        ))
    return [part_read(part) for part in db.scalars(statement)]


def require_part(db, part_id, lock=False):
    statement = select(SparePart).where(SparePart.id == part_id)
    part = db.scalar(statement.with_for_update() if lock else statement)
    if part is None:
        raise HTTPException(404, "Pièce introuvable.")
    return part


def record_movement(db, balance, delta, actor, line=None):
    db.add(SparePartMovement(
        balance_id=balance.id, delta=delta, balance_after=balance.quantity,
        user_id=actor.user.id, order_line_id=line.id if line else None,
    ))


def add_stock(db, part, payload, actor):
    source = payload.source.upper()
    if len(source) > 150:
        raise HTTPException(422, "Le nom de la source est trop long.")
    balance = db.scalar(select(SparePartBalance).where(
        SparePartBalance.part_id == part.id, SparePartBalance.source == source,
        SparePartBalance.condition == payload.condition,
    ).with_for_update())
    if balance is None:
        balance = SparePartBalance(part_id=part.id, source=source, condition=payload.condition, quantity=0)
        db.add(balance)
        db.flush()
    if balance.quantity + payload.quantity > MAX_QUANTITY:
        raise HTTPException(422, "La quantité totale dépasse la limite autorisée.")
    balance.quantity += payload.quantity
    if payload.quantity:
        record_movement(db, balance, payload.quantity, actor)


@stocks_router.get("")
def get_stock(db: Session = Depends(get_db), search: str = Query("", max_length=150)):
    return list_catalog(db, search)


@stocks_router.post("", status_code=201)
def create_part(payload: PartCreate, db: Session = Depends(get_db), actor=Depends(catalog_access)):
    part = SparePart(**payload.model_dump(exclude={"initial_stock"}))
    db.add(part)
    db.flush()
    add_stock(db, part, payload.initial_stock, actor)
    db.commit()
    return part_read(part)


@stocks_router.put("/{part_id}")
def edit_part(part_id: UUID, payload: PartFields, db: Session = Depends(get_db)):
    part = require_part(db, part_id, lock=True)
    for key, value in payload.model_dump().items():
        setattr(part, key, value)
    db.commit()
    return part_read(part)


@stocks_router.post("/{part_id}/entries")
def enter_stock(part_id: UUID, payload: StockEntry, db: Session = Depends(get_db), actor=Depends(catalog_access)):
    part = require_part(db, part_id, lock=True)
    add_stock(db, part, payload, actor)
    db.commit()
    return part_read(part)


@orders_router.get("/spare-part-options", dependencies=[Depends(require_permission("interventions", "write"))])
def spare_part_options(db: Session = Depends(get_db), search: str = Query("", max_length=150)):
    return list_catalog(db, search)


@orders_router.get("/{order_id}/spare-parts")
def list_order_parts(order_id: int, db: Session = Depends(get_db)):
    require_order(db, order_id)
    rows = db.execute(
        select(WorkOrderSparePart, SparePartBalance, SparePart)
        .join(SparePartBalance, WorkOrderSparePart.balance_id == SparePartBalance.id)
        .join(SparePart, SparePartBalance.part_id == SparePart.id)
        .where(WorkOrderSparePart.order_id == order_id)
        .order_by(SparePart.name, SparePartBalance.source, SparePartBalance.condition)
    ).all()
    return [{
        "balance": balance_read(balance), "name": part.name, "reference": part.reference,
        "quantity": line.quantity, "issued_quantity": line.issued_quantity,
    } for line, balance, part in rows]


def lock_open_order(db, order_id):
    order = require_order(db, order_id, lock=True)
    if order.status == "annule":
        raise HTTPException(409, "Cet ordre de travail est annulé.")


def order_line(db, order_id, balance_id):
    return db.scalar(select(WorkOrderSparePart).where(
        WorkOrderSparePart.order_id == order_id, WorkOrderSparePart.balance_id == balance_id,
    ).with_for_update())


@orders_router.put("/{order_id}/spare-parts/{balance_id}", status_code=204)
def plan_order_part(order_id: int, balance_id: UUID, payload: PlanQuantity, db: Session = Depends(get_db)):
    lock_open_order(db, order_id)
    if db.get(SparePartBalance, balance_id) is None:
        raise HTTPException(404, "Stock de la pièce introuvable.")
    line = order_line(db, order_id, balance_id)
    if line is None:
        db.add(WorkOrderSparePart(order_id=order_id, balance_id=balance_id, quantity=payload.quantity))
    elif payload.quantity < line.issued_quantity:
        raise HTTPException(409, "La quantité prévue ne peut pas être inférieure à la quantité déjà sortie.")
    else:
        line.quantity = payload.quantity
    db.commit()
    return Response(status_code=204)


@orders_router.delete("/{order_id}/spare-parts/{balance_id}", status_code=204)
def remove_order_part(order_id: int, balance_id: UUID, db: Session = Depends(get_db)):
    lock_open_order(db, order_id)
    line = order_line(db, order_id, balance_id)
    if line is not None:
        if line.issued_quantity:
            raise HTTPException(409, "Cette ligne contient déjà une sortie enregistrée.")
        db.delete(line)
        db.commit()
    return Response(status_code=204)


@orders_router.post("/{order_id}/spare-parts/{balance_id}/issue", status_code=204)
def issue_order_part(
    order_id: int, balance_id: UUID, payload: IssueQuantity,
    db: Session = Depends(get_db), actor=Depends(issue_access),
):
    lock_open_order(db, order_id)
    line = order_line(db, order_id, balance_id)
    if line is None:
        raise HTTPException(404, "Cette pièce n’est pas prévue sur l’OT.")
    if line.issued_quantity != payload.expected_issued_quantity:
        raise HTTPException(409, "Les sorties de cette pièce ont changé. Actualisez la liste avant de réessayer.")
    if payload.quantity > line.quantity - line.issued_quantity:
        raise HTTPException(409, "La quantité dépasse le reste à sortir.")
    balance = db.scalar(select(SparePartBalance).where(SparePartBalance.id == balance_id).with_for_update())
    if payload.quantity > balance.quantity:
        raise HTTPException(409, "Stock insuffisant pour cette sortie.")
    balance.quantity -= payload.quantity
    line.issued_quantity += payload.quantity
    record_movement(db, balance, -payload.quantity, actor, line)
    db.commit()
    return Response(status_code=204)
