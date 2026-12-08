from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.equipment import Equipment, EquipmentComponent
from app.equipment_structure import ensure_equipment_structure
from test_api import app, authenticated_client


@pytest.fixture
def structure_client():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)

    def override_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    try:
        with authenticated_client(app) as client:
            yield client, engine
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def add_equipment(engine, code="CUSTOM"):
    equipment_id = uuid4()
    with Session(engine) as db:
        db.add(Equipment(id=equipment_id, code=code, name=f"Équipement {code}"))
        db.commit()
    return equipment_id


def test_seed_is_complete_and_preserves_existing_condition_and_user_moves(structure_client):
    _, engine = structure_client
    equipment_id = add_equipment(engine, "FUSION")
    saved_id = uuid4()
    with Session(engine) as db:
        db.add(EquipmentComponent(
            id=saved_id, equipment_id=equipment_id, code="furnace-1", name="Bobine suivie",
            life=Decimal("68.5"), last=date(2026, 1, 2), next=date(2027, 1, 2),
            note="Relevé existant", sort_order=9,
        ))
        db.commit()
        ensure_equipment_structure(db)
        components = db.query(EquipmentComponent).filter_by(equipment_id=equipment_id).all()
        assert len(components) == 12
        by_code = {component.code: component for component in components}
        saved = by_code["furnace-1"]
        assert saved.id == saved_id
        assert saved.parent_id == by_code["four-1"].id
        assert saved.name == "Bobine suivie"
        assert saved.note == "Relevé existant"
        assert saved.life == Decimal("68.5")
        assert saved.last == date(2026, 1, 2)
        assert saved.next == date(2027, 1, 2)
        assert saved.sort_order == 9
        assert by_code["vip"].name == "VIP"
        # A deliberate move to the root after initial organization persists.
        saved.parent_id = None
        by_code["four-1"].name = "Four principal"
        db.commit()
        ensure_equipment_structure(db)
        db.refresh(saved)
        assert saved.parent_id is None
        assert db.get(EquipmentComponent, by_code["four-1"].id).name == "Four principal"
        assert db.query(EquipmentComponent).filter_by(equipment_id=equipment_id).count() == 12
        assert db.query(Equipment).count() == 1


def test_conveyor_seed_has_drive_children_without_creating_equipment(structure_client):
    _, engine = structure_client
    equipment_id = add_equipment(engine, "1SB105")
    with Session(engine) as db:
        ensure_equipment_structure(db)
        by_code = {
            component.code: component
            for component in db.query(EquipmentComponent).filter_by(equipment_id=equipment_id)
        }
        assert set(by_code) == {"tail", "belt", "head", "rollers", "drive", "motor", "reducer"}
        assert by_code["motor"].parent_id == by_code["drive"].id
        assert by_code["reducer"].parent_id == by_code["drive"].id
        ensure_equipment_structure(db)
        assert db.query(EquipmentComponent).count() == 7
        assert db.query(Equipment).count() == 1


def test_sk60_tree_includes_unconfigured_components_and_preserves_existing_records(structure_client):
    client, engine = structure_client
    equipment_id = add_equipment(engine, "SK60")
    saved_id = uuid4()
    with Session(engine) as db:
        db.add(EquipmentComponent(
            id=saved_id, equipment_id=equipment_id, code="moteur", name="Moteur suivi",
            life=Decimal("72"), note="Contrôle effectué", sort_order=4,
        ))
        db.commit()
        ensure_equipment_structure(db)
        ensure_equipment_structure(db)
        saved = db.get(EquipmentComponent, saved_id)
        assert saved.life == Decimal("72")
        assert saved.note == "Contrôle effectué"

    response = client.get("/api/equipment-structure")
    assert response.status_code == 200
    sk60 = next(item for item in response.json() if item["id"] == str(equipment_id))
    assert [(item["code"], item["path"]) for item in sk60["components"]] == [
        ("tourbillon-1", ["Tourbillon 1"]),
        ("tourbillon-2", ["Tourbillon 2"]),
        ("reducteur-1", ["Réducteur 1"]),
        ("reducteur-2", ["Réducteur 2"]),
        ("moteur", ["Moteur suivi"]),
    ]
    assert sk60["components"][-1]["id"] == str(saved_id)


def test_tree_http_paths_reparenting_and_preserved_condition(structure_client):
    client, engine = structure_client
    equipment_id = add_equipment(engine)
    base = f"/api/equipment-structure/{equipment_id}/components"
    parent_response = client.post(base, json={"name": "Zone"})
    assert parent_response.status_code == 201
    parent = parent_response.json()
    assert parent["code"].startswith("node-")
    child_response = client.post(base, json={"name": "Pompe", "parent_id": parent["id"]})
    assert child_response.status_code == 201
    child = child_response.json()
    assert child["path"] == ["Zone", "Pompe"]
    assert child["depth"] == 1
    with Session(engine) as db:
        saved = db.get(EquipmentComponent, UUID(child["id"]))
        saved.life = Decimal("72")
        saved.last = date(2026, 2, 3)
        saved.next = date(2027, 2, 3)
        saved.note = "À conserver"
        db.commit()
    response = client.patch(f"{base}/{child['id']}", json={"name": "Pompe principale", "parent_id": None})
    assert response.status_code == 200
    assert response.json()["path"] == ["Pompe principale"]
    # A name-only edit leaves the current parent untouched.
    client.patch(f"{base}/{child['id']}", json={"parent_id": parent["id"]})
    response = client.patch(f"{base}/{child['id']}", json={"name": "Pompe suivie"})
    assert response.status_code == 200
    assert response.json()["parent_id"] == parent["id"]
    tree = client.get("/api/equipment-structure")
    assert tree.status_code == 200
    equipment = next(item for item in tree.json() if item["id"] == str(equipment_id))
    assert [item["name"] for item in equipment["components"]] == ["Zone", "Pompe suivie"]
    assert equipment["components"][1]["path"] == ["Zone", "Pompe suivie"]
    with Session(engine) as db:
        saved = db.get(EquipmentComponent, UUID(child["id"]))
        assert saved.life == Decimal("72")
        assert saved.last == date(2026, 2, 3)
        assert saved.next == date(2027, 2, 3)
        assert saved.note == "À conserver"


def test_tree_http_rejects_cycles_and_foreign_equipment_parents(structure_client):
    client, engine = structure_client
    first_id = add_equipment(engine, "FIRST")
    second_id = add_equipment(engine, "SECOND")
    first = f"/api/equipment-structure/{first_id}/components"
    second = f"/api/equipment-structure/{second_id}/components"
    parent = client.post(first, json={"name": "Parent"}).json()
    child = client.post(first, json={"name": "Enfant", "parent_id": parent["id"]}).json()
    foreign = client.post(second, json={"name": "Autre équipement"}).json()
    for parent_id in (parent["id"], child["id"]):
        assert client.patch(f"{first}/{parent['id']}", json={"parent_id": parent_id}).status_code == 400
    assert client.patch(f"{first}/{child['id']}", json={"parent_id": foreign["id"]}).status_code == 400
    assert client.post(first, json={"name": "Invalide", "parent_id": foreign["id"]}).status_code == 400
    assert client.post(first, json={"name": "Invalide", "parent_id": str(uuid4())}).status_code == 400
    assert client.patch(f"{second}/{child['id']}", json={"name": "Déplacé"}).status_code == 404


def test_tree_requires_authentication(structure_client):
    _, _ = structure_client
    with TestClient(app) as anonymous:
        assert anonymous.get("/api/equipment-structure").status_code == 401
