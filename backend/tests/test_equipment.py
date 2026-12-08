"""Catalogue des équipements : conservation des fiches et implantation persistante."""
from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from test_api import app, authenticated_client
from app.database import Base, get_db


@pytest.fixture()
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)

    def test_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = test_db
    try:
        with authenticated_client(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)
        engine.dispose()


def test_catalog_initialization_is_idempotent_and_preserves_existing_records(client):
    existing = dict(code="DISA", name="DISA existante", kind="disa", zone="Zone corrigée", plan_x=31, plan_y=19)
    assert client.post("/api/equipments", json=existing).status_code == 201
    component = dict(name="Moteur existant", life="72.50", note="Observation à conserver", sort_order=0)
    assert client.put("/api/equipments/DISA/components/motor", json=component).status_code == 200

    first = client.post("/api/equipments/catalog/initialize")
    assert first.status_code == 200
    records = {equipment["code"]: equipment for equipment in first.json()}
    assert set(records) == {"DISA", "KUTTNER", "GRENAILLEUSE", "ASPIRATION-BMD", "SK60", "FUSION", "MAINTIEN", "MALAXEUR"}
    assert records["DISA"]["name"] == "DISA existante"
    assert records["DISA"]["zone"] == "Zone corrigée"
    assert (records["DISA"]["plan_x"], records["DISA"]["plan_y"]) == (31, 19)
    assert records["DISA"]["components"][0]["note"] == "Observation à conserver"
    assert Decimal(records["DISA"]["components"][0]["life"]) == Decimal("72.50")
    assert (records["SK60"]["plan_x"], records["SK60"]["plan_y"]) == (57, 48)
    assert len(records["FUSION"]["components"]) == 12
    assert all(part["life"] is None for part in records["FUSION"]["components"])
    assert next(part for part in records["FUSION"]["components"] if part["code"] == "furnace-1")["parent_code"] == "four-1"
    aspiration = records["ASPIRATION-BMD"]
    assert aspiration["name"] == "Aspiration BMD"
    assert aspiration["kind"] == "aspiration-bmd"
    assert aspiration["zone"] == ""
    assert aspiration["plan_x"] is None and aspiration["plan_y"] is None
    assert [(part["code"], part["name"], part["parent_code"], part["life"]) for part in aspiration["components"]] == [
        ("aspiration", "Filtres", None, None),
        ("turbine", "Turbine", None, None),
        ("bonbonne", "Bonbonne", None, None),
    ]
    assert client.post("/api/equipments/catalog/initialize").json() == first.json()
    assert client.get("/api/equipments/1SB105").status_code == 404


def test_aspiration_bmd_default_rename_preserves_component_data_and_custom_names(client):
    assert client.post("/api/equipments/catalog/initialize").status_code == 200
    equipment_url = "/api/equipments/ASPIRATION-BMD"
    component_url = f"{equipment_url}/components/aspiration"
    payload = {"name": "Aspiration", "life": "72.50", "note": "Observation à conserver"}
    saved = client.put(component_url, json=payload)
    assert saved.status_code == 200
    previous_component = next(part for part in saved.json()["components"] if part["code"] == "aspiration")

    assert client.post("/api/equipments/catalog/initialize").status_code == 200
    components = client.get(equipment_url).json()["components"]
    assert next(part for part in components if part["code"] == "aspiration") == {
        **previous_component, "name": "Filtres",
    }

    assert client.put(component_url, json={**payload, "name": "Filtres principaux"}).status_code == 200
    assert client.post("/api/equipments/catalog/initialize").status_code == 200
    components = client.get(equipment_url).json()["components"]
    assert next(part for part in components if part["code"] == "aspiration")["name"] == "Filtres principaux"


def test_legacy_bmd_chimney_is_removed_without_deleting_children_or_orders(client):
    client.post("/api/equipments/catalog/initialize").raise_for_status()
    equipment_url = "/api/equipments/ASPIRATION-BMD"
    legacy = client.put(f"{equipment_url}/components/cheminee", json={"name": "Cheminée"}).raise_for_status().json()
    chimney = next(part for part in legacy["components"] if part["code"] == "cheminee")
    tree_url = f"/api/equipment-structure/{legacy['id']}/components"
    child = client.post(tree_url, json={"name": "Capteur", "parent_id": chimney["id"]}).raise_for_status().json()
    order = client.post("/api/work-orders", json={
        "title": "Contrôler le débit", "priority": 2,
        "equipment_id": legacy["id"], "component_id": chimney["id"],
    }).raise_for_status().json()

    client.post("/api/equipments/catalog/initialize").raise_for_status()

    tree = client.get("/api/equipment-structure").raise_for_status().json()
    bmd = next(entry for entry in tree if entry["id"] == legacy["id"])
    assert {part["code"] for part in bmd["components"]} == {"aspiration", "turbine", "bonbonne", child["code"]}
    assert next(part for part in bmd["components"] if part["id"] == child["id"])["parent_id"] is None
    kept_order = client.get(f"/api/work-orders/{order['id']}").raise_for_status().json()
    assert kept_order["target_path"] == ["Aspiration BMD"]
    assert kept_order["title"] == order["title"]
    assert kept_order["component_id"] is None


def test_legacy_conveyor_import_keeps_components_and_receives_layout(client):
    imported = client.post("/api/equipments", json={
        "code": "1SB105", "name": "Tapis 1SB105", "components": [
            dict(code="drive", name="Motoréducteur", life="91", note="Fiche importée"),
        ],
    })
    assert imported.status_code == 201
    fields = imported.json()
    assert fields["kind"] == "conveyor"
    assert (fields["plan_x"], fields["plan_y"]) == (32, 40)
    child = client.put("/api/equipments/1SB105/components/motor", json={
        "name": "Moteur", "parent_code": "drive", "life": "82", "note": "Moteur renseigné",
    })
    assert child.status_code == 200
    assert client.post("/api/equipments/catalog/initialize").status_code == 200
    loaded = client.get("/api/equipments/1SB105").json()
    assert {part["code"] for part in loaded["components"]} == {"tail", "belt", "head", "rollers", "drive", "motor", "reducer"}
    assert next(part for part in loaded["components"] if part["code"] == "motor")["parent_code"] == "drive"
    assert next(part for part in loaded["components"] if part["code"] == "drive")["note"] == "Fiche importée"


def test_create_and_update_equipment_persists_layout_and_preserves_components(client):
    created = client.post("/api/equipments", json={
        "code": "CUSTOM-1", "name": "Machine ajoutée", "kind": "other", "zone": "Atelier",
        "plan_x": 53.125, "plan_y": 72.5,
    })
    assert created.status_code == 201
    assert created.json()["plan_x"] == 53.125
    assert client.post("/api/equipments", json={"code": "CUSTOM-1", "name": "Doublon"}).status_code == 409
    assert client.put("/api/equipments/CUSTOM-1/components/body", json={"name": "Corps", "note": "Conservé"}).status_code == 200
    updated = client.put("/api/equipments/CUSTOM-1", json={
        "name": "Machine renommée", "kind": "mixer", "zone": "Sablerie", "plan_x": None, "plan_y": None,
    })
    assert updated.status_code == 200
    record = client.get("/api/equipments/CUSTOM-1").json()
    assert record["name"] == "Machine renommée"
    assert record["kind"] == "mixer"
    assert record["zone"] == "Sablerie"
    assert record["plan_x"] is None and record["plan_y"] is None
    assert record["components"][0]["note"] == "Conservé"


@pytest.mark.parametrize("fields", [
    dict(plan_x=10), dict(plan_y=20), dict(plan_x=-1, plan_y=0),
    dict(plan_x=0, plan_y=101), dict(kind=" "), dict(name=" "),
])
def test_equipment_placement_validation(client, fields):
    assert client.post("/api/equipments", json={"code": "INVALID", "name": "Test", **fields}).status_code == 422
    assert client.get("/api/equipments/MISSING").status_code == 404

