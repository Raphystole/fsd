"""Tests HTTP isolés : aucune connexion à la base de production."""
import hashlib
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import COOKIE_NAME, User, UserSession
from app.database import Base, get_db
from app.equipment import Equipment, EquipmentComponent
from app.planning_team import router as planning_team_router
from app.spare_parts import SparePartMovement, orders_router as order_parts_router, stocks_router as spare_parts_router
from app.work_orders import MaintenanceTeamMember, WorkOrder, router


@pytest.fixture
def orders_env():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    app = FastAPI()
    app.include_router(order_parts_router)
    app.include_router(spare_parts_router)
    app.include_router(router)
    app.include_router(planning_team_router)

    def temporary_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = temporary_db
    now = datetime.now(timezone.utc)
    tokens = {}
    with Session(engine) as db:
        levels = {
            "write": {"interventions": "write", "planning": "write"},
            "read": {"interventions": "read", "planning": "read"},
            "none": {},
            "interventions": {"interventions": "write"},
            "planning": {"planning": "write"},
            "storekeeper": {"stocks.maintenance": "write"},
            "manager": {"interventions": "write", "stocks.spare_parts_issue": "write"},
        }
        for level, permissions in levels.items():
            user = User(email=f"{level}@example.test", first_name="Compte", last_name=level, nickname="", password_hash="not-used-by-session-tests", must_change_password=False, permissions=permissions)
            db.add(user)
            db.flush()
            token, csrf = f"work-orders-{level}-session", f"work-orders-{level}-csrf"
            db.add(UserSession(token_hash=hashlib.sha256(token.encode()).hexdigest(), user_id=user.id, csrf_token=csrf, created_at=now, expires_at=now + timedelta(hours=1)))
            tokens[level] = (token, csrf)
        equipment = Equipment(code="TEST-OT", name="Machine essai")
        other = Equipment(code="OTHER-OT", name="Autre machine")
        db.add_all([equipment, other])
        db.flush()
        assembly = EquipmentComponent(equipment_id=equipment.id, code="assembly", name="Ensemble", note="")
        db.add(assembly)
        db.flush()
        component = EquipmentComponent(equipment_id=equipment.id, parent_id=assembly.id, code="motor", name="Moteur", note="")
        db.add(component)
        db.commit()
        ids = {"equipment": str(equipment.id), "other": str(other.id), "assembly": str(assembly.id), "component": str(component.id)}
    with TestClient(app) as client:
        def login(level="write", csrf=True):
            token, csrf_token = tokens[level]
            client.cookies.set(COOKIE_NAME, token)
            client.headers.pop("X-CSRF-Token", None)
            if csrf:
                client.headers["X-CSRF-Token"] = csrf_token

        login()
        yield client, engine, ids, login
    engine.dispose()


def add_person(client, first_name="Alice", last_name="Martin", **profile):
    response = client.post("/api/planning/team", json={"first_name": first_name, "last_name": last_name, **profile})
    assert response.status_code == 201, response.text
    return response.json()


def create_order(client, **fields):
    response = client.post("/api/work-orders", json={"title": "Remplacer le moteur", "priority": 3, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def edit_payload(order, **changes):
    return {"title": order["title"], "description": order["description"], "category": order["category"], "priority": order["priority"], "status": order["status"], "order_date": order["order_date"], "equipment_id": order["equipment_id"], "component_id": order["component_id"], "assignee_ids": [person["id"] for person in order["assignees"]], "version": order["version"], **changes}


def test_auth_permissions_and_csrf(orders_env):
    client, _, _, login = orders_env
    client.cookies.clear()
    assert client.get("/api/work-orders").status_code == 401
    login("none")
    assert client.get("/api/work-orders/options").status_code == 403
    login("read")
    assert client.get("/api/work-orders").status_code == 200
    assert client.get("/api/work-orders/options").status_code == 200
    assert client.post("/api/work-orders", json={"title": "Interdit", "priority": 3}).status_code == 403
    assert client.get("/api/planning/team").status_code == 200
    assert client.post("/api/planning/team", json={"first_name": "A", "last_name": "B"}).status_code == 403
    login("write", csrf=False)
    assert client.post("/api/work-orders", json={"title": "Sans CSRF", "priority": 3}).status_code == 403
    assert client.post("/api/planning/team", json={"first_name": "A", "last_name": "B"}).status_code == 403
    login()
    assert client.get("/api/planning/team").json() == []
    assert client.get("/api/work-orders/options").json()["team_members"] == []


def test_create_multiassign_and_nested_target(orders_env):
    client, _, ids, _ = orders_env
    alice = add_person(client)
    bob = add_person(client, "Bob", "Durand")
    order = create_order(client, equipment_id=ids["equipment"], component_id=ids["component"], assignee_ids=[alice["id"], bob["id"]])
    assert isinstance(order["id"], int)
    assert order["reference"] == f"OT-{order['id']:06d}"
    assert order["target_path"] == ["Machine essai", "Ensemble", "Moteur"]
    assert {person["id"] for person in order["assignees"]} == {alice["id"], bob["id"]}
    assert order["version"] == 1
    assert set(order["created_by"]) == {"id", "display_name"}
    assert client.get(f"/api/work-orders/{order['id']}").json() == order
    options = client.get("/api/work-orders/options").json()
    equipment = next(item for item in options["equipments"] if item["id"] == ids["equipment"])
    component = next(item for item in equipment["components"] if item["id"] == ids["component"])
    assert component["path"][-2:] == ["Ensemble", "Moteur"]
    assert component["parent_id"] == ids["assembly"]
    assert "password_hash" not in str(options) and "email" not in str(options)


def test_edit_date_reference_creation_time_and_version_conflict(orders_env):
    client, engine, _, _ = orders_env
    order = create_order(client, order_date="2024-03-11")
    response = client.put(f"/api/work-orders/{order['id']}", json=edit_payload(order, order_date="2027-07-19", status="termine", priority=0))
    assert response.status_code == 200, response.text
    updated = response.json()
    assert updated["order_date"] == "2027-07-19"
    assert updated["priority"] == 0
    assert updated["created_at"] == order["created_at"]
    assert updated["reference"] == order["reference"]
    assert updated["updated_at"] >= order["updated_at"]
    assert updated["version"] == 2
    assert client.put(f"/api/work-orders/{order['id']}", json=edit_payload(order, title="Écrasement ancien")).status_code == 409
    with Session(engine) as db:
        saved = db.get(WorkOrder, order["id"])
        assert saved.title == order["title"] and saved.version == 2


@pytest.mark.parametrize("fields", [
    {"title": "   "}, {"category": "invalid"}, {"priority": "invalid"}, {"status": "invalid"},
    {"priority": -1}, {"priority": 1.5}, {"priority": True},
    {"equipment_id": str(uuid.uuid4())}, {"component_id": str(uuid.uuid4())},
    {"assignee_ids": [str(uuid.uuid4())]}, {"created_at": "2020-01-01T00:00:00Z"},
])
def test_invalid_order_fields_are_rejected(orders_env, fields):
    client, _, _, _ = orders_env
    assert client.post("/api/work-orders", json={"title": "Test", "priority": 3, **fields}).status_code == 422
    assert client.get("/api/work-orders").json()["total"] == 0


def test_association_validation_and_inactive_assignment_history(orders_env):
    client, _, ids, _ = orders_env
    person = add_person(client)
    for fields in ({"component_id": ids["component"]}, {"equipment_id": ids["other"], "component_id": ids["component"]}, {"assignee_ids": [person["id"], person["id"]]}):
        assert client.post("/api/work-orders", json={"title": "Invalide", "priority": 3, **fields}).status_code == 422
    order = create_order(client, assignee_ids=[person["id"]])
    changed = client.patch(f"/api/planning/team/{person['id']}", json={"is_active": False, "first_name": "Alicia"})
    assert changed.status_code == 200
    assert client.get("/api/work-orders/options").json()["team_members"] == []
    assert client.get("/api/planning/team").json()[0]["is_active"] is False
    assert client.post("/api/work-orders", json={"title": "Nouvelle affectation inactive", "priority": 3, "assignee_ids": [person["id"]]}).status_code == 422
    response = client.put(f"/api/work-orders/{order['id']}", json=edit_payload(order, title="Historique conservé"))
    assert response.status_code == 200, response.text
    retained = response.json()
    assert retained["assignees"] == [{"id": person["id"], "display_name": "Alicia Martin", "is_active": False}]
    response = client.put(f"/api/work-orders/{order['id']}", json=edit_payload(retained, assignee_ids=[]))
    assert response.status_code == 200 and response.json()["assignees"] == []
    assert client.put(f"/api/work-orders/{order['id']}", json=edit_payload(response.json(), assignee_ids=[person["id"]])).status_code == 422


def test_filters_and_server_pagination(orders_env):
    client, _, ids, _ = orders_env
    person = add_person(client)
    first = create_order(client, title="Moteur urgent", priority=17, status="planifie", category="preventif", equipment_id=ids["equipment"], assignee_ids=[person["id"]])
    second = create_order(client, title="Inspection générale")
    third = create_order(client, title="Contrôle terminé", status="termine")
    page = client.get("/api/work-orders", params={"limit": 1, "offset": 1}).json()
    assert (page["total"], page["limit"], page["offset"]) == (3, 1, 1)
    assert [order["id"] for order in page["items"]] == [second["id"]]
    for filters in ({"status": "planifie"}, {"category": "preventif"}, {"priority": 17}, {"assignee_id": person["id"]}, {"equipment_id": ids["equipment"]}, {"search": "moteur"}, {"search": first["reference"]}):
        result = client.get("/api/work-orders", params=filters).json()
        assert result["total"] == 1
        assert result["items"][0]["id"] == first["id"]
    assert client.get("/api/work-orders", params={"limit": 101}).status_code == 422
    assert client.get("/api/work-orders", params={"offset": -1}).status_code == 422
    assert client.get("/api/work-orders", params={"status": "invalide"}).status_code == 422
    assert client.get(f"/api/work-orders/{third['id'] + 100}").status_code == 404


def test_manual_priority_required_and_legacy_priority_stays_filterable(orders_env):
    client, engine, _, _ = orders_env
    assert client.post("/api/work-orders", json={"title": "Priorité manquante"}).status_code == 422
    legacy = create_order(client, priority=4)
    current = create_order(client, priority=4)
    with Session(engine) as db:
        db.get(WorkOrder, legacy["id"]).priority = "basse"
        db.commit()

    result = client.get("/api/work-orders", params={"priority": 4}).json()
    assert {item["id"]: item["priority"] for item in result["items"]} == {
        legacy["id"]: 4, current["id"]: 4,
    }


def test_order_parts_plan_is_separate_from_authorized_stock_issues(orders_env):
    client, engine, _, login = orders_env
    stock_path = "/api/stocks/spare-parts"
    login("storekeeper")
    response = client.post(stock_path, json={
        "name": "Roulement", "category": "Mécanique", "reference": "6204",
        "initial_stock": {"source": "Kardex", "condition": "neuf", "quantity": 3},
    })
    assert response.status_code == 201, response.text
    part = response.json()
    new_id = part["balances"][0]["id"]
    for condition, quantity in [("a_reparer", 2), ("occasion", 1)]:
        response = client.post(f"{stock_path}/{part['id']}/entries", json={
            "source": "KARDEX", "condition": condition, "quantity": quantity,
        })
        assert response.status_code == 200, response.text
    assert {b["condition"]: b["quantity"] for b in response.json()["balances"]} == {
        "neuf": 3, "a_reparer": 2, "occasion": 1,
    }

    login("interventions")
    assert client.get(stock_path).status_code == 403
    assert client.get("/api/work-orders/spare-part-options").json()[0]["reference"] == "6204"
    order = create_order(client)
    order_path = f"/api/work-orders/{order['id']}"
    lines_path = f"{order_path}/spare-parts"
    line_path = f"{lines_path}/{new_id}"
    assert client.put(line_path, json={"quantity": 5}).status_code == 204
    response = client.put(order_path, json=edit_payload(order, status="termine"))
    assert response.status_code == 200
    line = client.get(lines_path).json()[0]
    assert (line["quantity"], line["issued_quantity"], line["balance"]["quantity"]) == (5, 0, 3)
    with Session(engine) as db:
        assert all(m.delta > 0 for m in db.scalars(select(SparePartMovement)))
    issue = {"quantity": 2, "expected_issued_quantity": 0}
    assert client.post(f"{line_path}/issue", json=issue).status_code == 403

    login("manager")
    assert client.post(f"{line_path}/issue", json={**issue, "quantity": 4}).status_code == 409
    assert client.post(f"{line_path}/issue", json=issue).status_code == 204
    assert client.post(f"{line_path}/issue", json=issue).status_code == 409
    assert client.delete(line_path).status_code == 409
    assert client.put(line_path, json={"quantity": 1}).status_code == 409
    line = client.get(lines_path).json()[0]
    assert (line["quantity"], line["issued_quantity"], line["balance"]["quantity"]) == (5, 2, 1)
    with Session(engine) as db:
        movement = db.scalars(select(SparePartMovement).where(SparePartMovement.delta < 0)).one()
        assert (movement.delta, movement.balance_after) == (-2, 1)
        assert movement.order_line_id and movement.user_id

    login("storekeeper")
    balances = client.get(stock_path, params={"search": "6204"}).json()[0]["balances"]
    assert {b["condition"]: b["quantity"] for b in balances} == {
        "neuf": 1, "a_reparer": 2, "occasion": 1,
    }


def test_planning_team_profiles_and_separate_permissions(orders_env):
    client, engine, _, login = orders_env
    with Session(engine) as db:
        existing = MaintenanceTeamMember(first_name="Alice", last_name="Martin")
        db.add(existing)
        db.commit()
        member_id = str(existing.id)

    login("planning")
    assert client.get("/api/work-orders").status_code == 403
    legacy = client.get("/api/planning/team").json()[0]
    assert legacy["id"] == member_id and legacy["default_schedule"] == []
    assert legacy["work_pattern"] is None
    schedule = [{"day": 1, "start": "21:00", "end": "05:00"}, {"day": 5, "start": None, "end": None}]
    path = f"/api/planning/team/{member_id}"
    response = client.patch(path, json={
        "last_name": "Dupont", "job_title": " Électromécanicienne ", "team_name": "Équipe 2",
        "work_pattern": "3x8", "default_schedule": schedule,
    })
    assert response.status_code == 200
    profile = client.get("/api/planning/team").json()[0]
    assert profile == response.json()
    assert profile["display_name"] == "Alice Dupont" and profile["job_title"] == "Électromécanicienne"
    assert profile["team_name"] == "Équipe 2" and profile["work_pattern"] == "3x8"
    assert profile["default_schedule"] == schedule
    for invalid in (
        {"first_name": None}, {"work_pattern": "inconnu"},
        {"default_schedule": [{"day": 1, "start": "08:00"}]},
        {"default_schedule": [{"day": 3, "start": "08:00", "end": "08:00"}]},
        {"default_schedule": [{"day": 8, "start": "08:00", "end": "17:00"}]},
        {"default_schedule": [{"day": 2}, {"day": 2}]},
    ):
        assert client.patch(path, json=invalid).status_code == 422

    login("interventions")
    assert client.get("/api/planning/team").status_code == 403
    assert client.patch(path, json={"is_active": False}).status_code == 403
    assert client.post("/api/work-orders/team", json={"first_name": "A", "last_name": "B"}).status_code == 405
    person = client.get("/api/work-orders/options").json()["team_members"][0]
    assert person["id"] == member_id and person["display_name"] == "Alice Dupont"
    assert "default_schedule" not in person
    assert create_order(client, assignee_ids=[member_id])["assignees"][0]["id"] == member_id
