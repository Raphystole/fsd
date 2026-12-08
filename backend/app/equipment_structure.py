"""Persisted equipment hierarchy shared by equipment and work-order screens.

The hierarchy uses EquipmentComponent rows so editing a node never replaces its
condition or maintenance information.
"""

from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from .auth import require_permission
from .database import get_db


router = APIRouter(
    prefix="/api/equipment-structure",
    tags=["equipment-structure"],
    dependencies=[Depends(require_permission("equipment"))],
)


FUSION_COMPONENTS = (
    ("four-1", "Four 1", None),
    ("furnace-1", "Bobine Four 1", "four-1"),
    ("extraction-1", "Couvercle Four 1", "four-1"),
    ("lift-1", "Vérins de levage Four 1", "four-1"),
    ("frame-1", "Châssis Four 1", "four-1"),
    ("four-2", "Four 2", None),
    ("furnace-2", "Bobine Four 2", "four-2"),
    ("extraction-2", "Couvercle Four 2", "four-2"),
    ("lift-2", "Vérins de levage Four 2", "four-2"),
    ("frame-2", "Châssis Four 2", "four-2"),
    ("vip", "VIP", None),
    ("transformer-20kv", "Transformateur 20 kV", None),
)

CONVEYOR_COMPONENTS = (
    ("tail", "Tambour de pied", None),
    ("belt", "Bande transporteuse", None),
    ("head", "Tambour de tête", None),
    ("rollers", "Rouleaux porteurs et de retour", None),
    ("drive", "Motoréducteur", None),
    ("motor", "Moteur", "drive"),
    ("reducer", "Réducteur", "drive"),
)

SK60_COMPONENTS = (
    ("tourbillon-1", "Tourbillon 1", None),
    ("tourbillon-2", "Tourbillon 2", None),
    ("reducteur-1", "Réducteur 1", None),
    ("reducteur-2", "Réducteur 2", None),
    ("moteur", "Moteur", None),
)

ASPIRATION_BMD_COMPONENTS = (
    ("aspiration", "Filtres", None),
    ("turbine", "Turbine", None),
    ("bonbonne", "Bonbonne", None),
)

DEFAULT_COMPONENTS = {
    "fusion": FUSION_COMPONENTS,
    "conveyor": CONVEYOR_COMPONENTS,
    "sk60": SK60_COMPONENTS,
    "aspiration-bmd": ASPIRATION_BMD_COMPONENTS,
}


class ComponentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    parent_id: UUID | None = None
    code: str | None = Field(default=None, min_length=1, max_length=50)


class ComponentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    parent_id: UUID | None = None


def _models():
    # Local imports let equipment.py call the initializer after defining models.
    from .equipment import Equipment, EquipmentComponent

    return Equipment, EquipmentComponent


def _remove_bmd_chimney(db, component):
    from .work_orders import WorkOrder

    _, Component = _models()
    # Keep any subcomponents and work orders attached to the BMD.
    db.execute(update(Component).where(Component.parent_id == component.id).values(parent_id=None))
    db.execute(update(WorkOrder).where(WorkOrder.component_id == component.id).values(
        component_id=None, version=WorkOrder.version + 1,
    ))
    db.execute(delete(Component).where(Component.id == component.id))


def ensure_equipment_components(db, equipment):
    """Insert missing known nodes without replacing saved condition information.

    This function only flushes. The caller owns the transaction so catalog
    creation and its components are committed together.
    """
    from .equipment import EquipmentLayout

    _, Component = _models()
    layout = db.get(EquipmentLayout, equipment.id)
    kind = layout.kind if layout is not None else {
        "FUSION": "fusion", "1SB105": "conveyor", "SK60": "sk60", "ASPIRATION-BMD": "aspiration-bmd",
    }.get(equipment.code)
    definitions = DEFAULT_COMPONENTS.get(kind)
    if definitions is None:
        return
    existing = {
        component.code: component
        for component in db.query(Component).filter(Component.equipment_id == equipment.id).all()
    }
    if kind == "aspiration-bmd" and "cheminee" in existing:
        _remove_bmd_chimney(db, existing.pop("cheminee"))
    # Creating the logical Four parent is the one-time trigger for arranging
    # the formerly flat Fusion defaults. Subsequent root moves are respected.
    missing_fours = {code for code in ("four-1", "four-2") if code not in existing}
    for position, (code, name, parent_code) in enumerate(definitions):
        parent = existing.get(parent_code)
        component = existing.get(code)
        if component is None:
            component = Component(
                id=uuid4(),
                equipment_id=equipment.id,
                parent_id=parent.id if parent is not None else None,
                code=code,
                name=name,
                note="",
                sort_order=position,
            )
            db.add(component)
            existing[code] = component
        elif (
            kind == "fusion"
            and parent_code in missing_fours
            and component.parent_id is None
            and parent is not None
        ):
            component.parent_id = parent.id
        elif kind == "aspiration-bmd" and code == "aspiration" and component.name == "Aspiration":
            component.name = name
    db.flush()


def ensure_equipment_structure(db):
    """Idempotently initialize known components for existing equipment only."""
    Equipment, _ = _models()
    for equipment in db.query(Equipment).all():
        ensure_equipment_components(db, equipment)
    db.commit()


def validate_component_parent(db, equipment_id, component_id, parent_id):
    """Return a same-equipment parent, rejecting self and descendant cycles."""
    if parent_id is None:
        return None
    _, Component = _models()
    parent = db.get(Component, parent_id)
    if parent is None or parent.equipment_id != equipment_id:
        raise HTTPException(status_code=400, detail="Le parent doit appartenir au même équipement.")
    seen = set()
    current = parent
    while current is not None:
        if current.id == component_id or current.id in seen:
            raise HTTPException(status_code=400, detail="Ce déplacement créerait une boucle dans l’arborescence.")
        seen.add(current.id)
        if current.parent_id is None:
            break
        current = db.get(Component, current.parent_id)
        if current is not None and current.equipment_id != equipment_id:
            raise HTTPException(status_code=400, detail="Le parent doit appartenir au même équipement.")
    return parent


def _ordered_components(components):
    """Produce deterministic preorder, retaining malformed legacy nodes as roots."""
    by_id = {row.id: row for row in components}
    children = {}
    for row in components:
        parent = row.parent_id if row.parent_id in by_id and row.parent_id != row.id else None
        children.setdefault(parent, []).append(row)
    for siblings in children.values():
        siblings.sort(key=lambda row: (row.sort_order or 0, row.code or "", str(row.id)))
    output = []
    seen = set()

    def visit(row, path):
        if row.id in seen:
            return
        seen.add(row.id)
        current_path = path + [row.name]
        output.append({
            "id": str(row.id),
            "code": row.code,
            "name": row.name,
            "parent_id": str(row.parent_id) if row.parent_id is not None else None,
            "path": current_path,
            "depth": len(path),
        })
        for child in children.get(row.id, []):
            visit(child, current_path)

    for row in children.get(None, []):
        visit(row, [])
    # An old cycle must not make records disappear from selectors.
    for row in sorted(components, key=lambda row: (row.sort_order or 0, row.code or "", str(row.id))):
        visit(row, [])
    return output


def equipment_tree_data(db):
    Equipment, Component = _models()
    components = db.query(Component).all()
    by_equipment = {}
    for component in components:
        by_equipment.setdefault(component.equipment_id, []).append(component)
    equipments = db.query(Equipment).all()
    equipments.sort(key=lambda row: (row.code or "", row.name or "", str(row.id)))
    return [
        {
            "id": str(equipment.id),
            "code": equipment.code,
            "name": equipment.name,
            "components": _ordered_components(by_equipment.get(equipment.id, [])),
        }
        for equipment in equipments
    ]


def _equipment_or_404(db, equipment_id):
    Equipment, _ = _models()
    equipment = db.get(Equipment, equipment_id)
    if equipment is None:
        raise HTTPException(status_code=404, detail="Équipement introuvable.")
    return equipment


def _component_data(db, equipment_id, component_id):
    _, Component = _models()
    rows = db.query(Component).filter(Component.equipment_id == equipment_id).all()
    return next(row for row in _ordered_components(rows) if row["id"] == str(component_id))


@router.get("")
def get_equipment_structure(db: Session = Depends(get_db)):
    return equipment_tree_data(db)


@router.post("/{equipment_id}/components", status_code=201)
def create_component(equipment_id: UUID, payload: ComponentCreate, db: Session = Depends(get_db)):
    _equipment_or_404(db, equipment_id)
    _, Component = _models()
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Le nom est obligatoire.")
    component_id = uuid4()
    validate_component_parent(db, equipment_id, component_id, payload.parent_id)
    code = payload.code.strip() if payload.code is not None else "node-" + component_id.hex
    if not code:
        raise HTTPException(status_code=400, detail="Le code ne peut pas être vide.")
    if db.query(Component).filter(Component.equipment_id == equipment_id, Component.code == code).first():
        raise HTTPException(status_code=409, detail="Ce code de composant existe déjà.")
    siblings = db.query(Component).filter(Component.equipment_id == equipment_id).all()
    component = Component(
        id=component_id,
        equipment_id=equipment_id,
        parent_id=payload.parent_id,
        code=code,
        name=name,
        note="",
        sort_order=max((row.sort_order or 0 for row in siblings), default=-1) + 1,
    )
    db.add(component)
    db.commit()
    return _component_data(db, equipment_id, component_id)


@router.patch("/{equipment_id}/components/{component_id}")
def update_component(
    equipment_id: UUID,
    component_id: UUID,
    payload: ComponentUpdate,
    db: Session = Depends(get_db),
):
    _equipment_or_404(db, equipment_id)
    _, Component = _models()
    component = db.get(Component, component_id)
    if component is None or component.equipment_id != equipment_id:
        raise HTTPException(status_code=404, detail="Composant introuvable pour cet équipement.")
    fields = payload.model_fields_set
    if "name" in fields:
        name = (payload.name or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Le nom est obligatoire.")
        component.name = name
    if "parent_id" in fields:
        validate_component_parent(db, equipment_id, component_id, payload.parent_id)
        component.parent_id = payload.parent_id
    db.commit()
    return _component_data(db, equipment_id, component_id)
