from decimal import Decimal
from types import SimpleNamespace
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from test_api import app, authenticated_client
from auth_test_helpers import TEST_ADMIN_HASH, TEST_ADMIN_PASSWORD
from app.auth import User
from app.database import Base, get_db
from app.stocks import Oil, OilMovement, RawMaterial


def test_oil_movements_and_inventory():
    with authenticated_client(app) as client:
        fields = dict(name="Hydraulique test", reference="REF", grade="ISO VG 46", location="Bac 2", minimum="10")
        created = client.post('/api/stocks/oils', json={**fields, 'quantity': '20.125'})
        assert created.status_code == 201
        oil_id = created.json()['id']
        path = f'/api/stocks/oils/{oil_id}'
        def move(kind, quantity):
            return client.post(path + '/movements', json=dict(kind=kind, quantity=quantity, note='Test'))
        assert Decimal(move('sortie', '5.125').json()['quantity']) == 15
        assert Decimal(move('entree', '0.1').json()['quantity']) == Decimal('15.1')
        assert move('sortie', '16').status_code == 409
        assert move('sortie', '0').status_code == 422
        assert move('entree', '-1').status_code == 422
        assert move('entree', '0.0001').status_code == 422
        assert Decimal(move('inventaire', '0').json()['quantity']) == 0
        updated = client.put(path, json={**fields, 'minimum': '25'})
        assert updated.status_code == 200
        assert Decimal(updated.json()['quantity']) == 0
        assert Decimal(updated.json()['minimum']) == 25
        journal = [m for m in client.get('/api/stocks/movements').json() if m['oil_id'] == oil_id]
        assert len(journal) == 4  # Initial inventory + three successful movements.
        assert [Decimal(m['balance']) for m in journal] == [0, Decimal('15.1'), 15, Decimal('20.125')]
        assert any(o['id'] == oil_id for o in client.get('/api/stocks/oils').json())


def test_oil_validation():
    with authenticated_client(app) as client:
        assert client.post('/api/stocks/oils', json=dict(name=' ', quantity=1, minimum=0)).status_code == 422
        assert client.post('/api/stocks/oils', json=dict(name='X', quantity=-1, minimum=0)).status_code == 422
        assert client.post('/api/stocks/oils/00000000-0000-0000-0000-000000000001/movements', json=dict(kind='entree', quantity=1, note='Test')).status_code == 404


def test_capacity_limits_and_movements():
    with authenticated_client(app) as client:
        fields = dict(name='Fût 200 L', capacity=200, minimum=20)
        for capacity in [0, 1001]:
            assert client.post('/api/stocks/oils', json={**fields, 'capacity': capacity, 'quantity': 0}).status_code == 422
        assert client.post('/api/stocks/oils', json={**fields, 'quantity': 201}).status_code == 422
        created = client.post('/api/stocks/oils', json={**fields, 'quantity': 150}).json()
        assert created['capacity'] == 200
        path = f"/api/stocks/oils/{created['id']}"
        assert client.put(path, json={**fields, 'capacity': 0}).status_code == 422
        assert client.put(path, json={**fields, 'minimum': 201}).status_code == 422
        for kind in ['entree', 'inventaire']:
            assert client.post(path + '/movements', json=dict(kind=kind, quantity=201, note='Test')).status_code == 422
        response = client.post(path + '/movements', json=dict(kind='entree', quantity=50, note='Remplissage'))
        assert Decimal(response.json()['quantity']) == 200
        assert response.json()['capacity'] == 200
        assert client.put(path, json={**fields, 'capacity': 1000}).status_code == 200


def test_capacity_migration_preserves_old_stock():
    from sqlalchemy import create_engine, text
    from app.stocks import migrate_oil_capacity
    engine = create_engine('sqlite://')
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE stock_oils (id INTEGER, quantity NUMERIC)'))
        connection.execute(text('INSERT INTO stock_oils VALUES (1, 125.5)'))
    migrate_oil_capacity(engine)
    migrate_oil_capacity(engine)
    with engine.connect() as connection:
        assert connection.execute(text('SELECT quantity, capacity FROM stock_oils')).one() == (125.5, None)
    engine.dispose()


@pytest.fixture()
def oil_order_env():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)

    def test_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    try:
        with authenticated_client(app) as client:
            yield SimpleNamespace(client=client, engine=engine)
    finally:
        app.dependency_overrides.pop(get_db, None)
        engine.dispose()


def create_ordered_oil(client, name, quantity):
    response = client.post("/api/stocks/oils", json={"name": name, "quantity": quantity, "minimum": 0})
    assert response.status_code == 201
    return response.json()


def test_raw_material_requires_whole_quantity_and_preserves_legacy_amounts(oil_order_env):
    client = oil_order_env.client
    url = "/api/stocks/materials"
    fields = {"name": "Tôle acier", "category": "toles", "specification": "2000 × 1000 × 10 mm"}

    assert client.post(url, json={**fields, "quantity": 2.5}).status_code == 422
    response = client.post(url, json={**fields, "quantity": 3})
    assert response.status_code == 201, response.text
    material = response.json()
    assert Decimal(material["quantity"]) == 3
    assert "unit" not in material

    with Session(oil_order_env.engine) as db:
        previous = db.get(RawMaterial, uuid.UUID(material["id"]))
        previous.quantity = Decimal("2.5")
        db.commit()

    path = f"{url}/{material['id']}"
    assert client.put(path, json={**fields, "quantity": 2.5}).status_code == 422
    assert Decimal(client.get(url).json()[0]["quantity"]) == Decimal("2.5")
    edited = client.put(path, json={**fields, "quantity": 2})
    assert edited.status_code == 200, edited.text
    assert Decimal(edited.json()["quantity"]) == 2


def test_visual_oil_order_persists_after_edit_movement_and_new_append(oil_order_env):
    client = oil_order_env.client
    first, second, third = [create_ordered_oil(client, name, amount) for name, amount in (("Zulu", 10), ("Alpha", 20), ("Milieu", 30))]
    assert [oil["id"] for oil in client.get("/api/stocks/oils").json()] == [first["id"], second["id"], third["id"]]
    assert [first["display_order"], second["display_order"], third["display_order"]] == [0, 1, 2]
    previous_movements = client.get("/api/stocks/movements", params={"limit": 100}).json()
    chosen_order = [third["id"], first["id"], second["id"]]
    reordered = client.put("/api/stocks/oils/order", json={"oil_ids": chosen_order})
    assert reordered.status_code == 200
    assert [oil["id"] for oil in reordered.json()] == chosen_order
    assert [oil["display_order"] for oil in reordered.json()] == [0, 1, 2]
    assert {oil["id"]: oil["quantity"] for oil in reordered.json()} == {oil["id"]: oil["quantity"] for oil in (first, second, third)}
    assert client.get("/api/stocks/movements", params={"limit": 100}).json() == previous_movements

    edited = client.put(f"/api/stocks/oils/{first['id']}", json={"name": "Nouvelle référence", "minimum": 0, "display_order": 99})
    assert edited.status_code == 200 and edited.json()["display_order"] == 1
    moved = client.post(f"/api/stocks/oils/{second['id']}/movements", json={"kind": "sortie", "quantity": 5, "note": "Mouvement après classement"})
    assert moved.status_code == 201 and moved.json()["display_order"] == 2
    appended = create_ordered_oil(client, "A classer à la fin", 40)
    assert appended["display_order"] == 3
    persisted = client.get("/api/stocks/oils").json()
    assert [oil["id"] for oil in persisted] == chosen_order + [appended["id"]]
    assert [Decimal(oil["quantity"]) for oil in persisted] == [30, 10, 15, 40]
    with Session(oil_order_env.engine) as db:
        assert db.get(Oil, uuid.UUID(first["id"])).display_order == 1
        assert db.get(Oil, uuid.UUID(appended["id"])).display_order == 3


def test_invalid_or_stale_oil_orders_do_not_change_stock_or_history(oil_order_env):
    client = oil_order_env.client
    records = [create_ordered_oil(client, name, amount) for name, amount in (("Huile A", 11), ("Huile B", 22), ("Huile C", 33))]
    identifiers = [oil["id"] for oil in records]
    before = client.get("/api/stocks/oils").json()
    previous_movements = client.get("/api/stocks/movements", params={"limit": 100}).json()
    for payload, expected_status in (
        ([identifiers[2], identifiers[2], identifiers[0]], 422),
        (identifiers[:-1], 409),
        ([str(uuid.uuid4()), identifiers[1], identifiers[0]], 409),
        ([], 409),
        (["not-a-uuid", *identifiers], 422),
    ):
        assert client.put("/api/stocks/oils/order", json={"oil_ids": payload}).status_code == expected_status
        assert client.get("/api/stocks/oils").json() == before
        assert client.get("/api/stocks/movements", params={"limit": 100}).json() == previous_movements
    # A new container added after the order form was opened invalidates that full list.
    create_ordered_oil(client, "Huile ajoutée entre-temps", 44)
    after_append = client.get("/api/stocks/oils").json()
    assert client.put("/api/stocks/oils/order", json={"oil_ids": list(reversed(identifiers))}).status_code == 409
    assert client.get("/api/stocks/oils").json() == after_append


def test_visual_oil_order_requires_auth_write_permission_and_csrf(oil_order_env):
    client = oil_order_env.client
    oil = create_ordered_oil(client, "Huile protégée", 10)
    body = {"oil_ids": [oil["id"]]}
    anonymous = TestClient(app)
    reader = TestClient(app)
    try:
        assert anonymous.put("/api/stocks/oils/order", json=body).status_code == 401
        with Session(oil_order_env.engine) as db:
            db.add(User(email="oil-reader@example.test", first_name="Lecture", last_name="", nickname="",
                        role="Consultation huiles", password_hash=TEST_ADMIN_HASH, is_admin=False,
                        is_active=True, must_change_password=False, permissions={"stocks.lubricants": "read"}))
            db.commit()
        logged = reader.post("/api/auth/login", json={"login": "oil-reader@example.test", "password": TEST_ADMIN_PASSWORD})
        assert logged.status_code == 200
        reader.headers["X-CSRF-Token"] = logged.json()["csrf_token"]
        assert reader.get("/api/stocks/oils").status_code == 200
        assert reader.put("/api/stocks/oils/order", json=body).status_code == 403
        csrf = client.headers.pop("X-CSRF-Token")
        assert client.put("/api/stocks/oils/order", json=body).status_code == 403
        client.headers["X-CSRF-Token"] = csrf
        assert client.put("/api/stocks/oils/order", json=body).status_code == 200
    finally:
        anonymous.close()
        reader.close()


def test_empty_order_and_null_fallback_sort(oil_order_env):
    client = oil_order_env.client
    assert client.put("/api/stocks/oils/order", json={"oil_ids": []}).status_code == 200
    first = create_ordered_oil(client, "Zulu avec ordre", 1)
    second = create_ordered_oil(client, "Même nom", 2)
    third = create_ordered_oil(client, "Même nom", 3)
    fourth = create_ordered_oil(client, "Alpha sans ordre", 4)
    with Session(oil_order_env.engine) as db:
        for record in (second, third, fourth):
            db.get(Oil, uuid.UUID(record["id"])).display_order = None
        db.commit()
    ordered = client.get("/api/stocks/oils").json()
    assert [oil["id"] for oil in ordered] == [first["id"], fourth["id"], *sorted([second["id"], third["id"]])]
    assert ordered[0]["display_order"] == 0
    assert all(oil["display_order"] is None for oil in ordered[1:])


def test_oil_deletion_is_persistent_and_preserves_named_movement_history(oil_order_env):
    client = oil_order_env.client
    removed = create_ordered_oil(client, "Huile retirée du suivi", "20.125")
    retained = create_ordered_oil(client, "Huile conservée", 30)
    path = f"/api/stocks/oils/{removed['id']}"
    assert client.post(path + "/movements", json={"kind": "sortie", "quantity": "5.125", "note": "Sortie avant suppression"}).status_code == 201
    previous_history = client.get("/api/stocks/movements", params={"oil_id": removed["id"], "limit": 100}).json()
    assert len(previous_history) == 2
    assert all(movement["oil_deleted"] is False for movement in previous_history)
    deleted = client.delete(path)
    assert deleted.status_code == 204 and deleted.content == b""
    assert [oil["id"] for oil in client.get("/api/stocks/oils").json()] == [retained["id"]]
    history = client.get("/api/stocks/movements", params={"oil_id": removed["id"], "limit": 100}).json()
    assert history == [{**movement, "oil_deleted": True} for movement in previous_history]
    assert all(movement["oil_name"] == "Huile retirée du suivi" for movement in history)
    assert {Decimal(movement["balance"]) for movement in history} == {Decimal("20.125"), Decimal("15")}
    journal = client.get("/api/stocks/movements").json()
    assert {movement["oil_id"]: movement["oil_deleted"] for movement in journal} == {
        removed["id"]: True, retained["id"]: False,
    }
    with Session(oil_order_env.engine) as db:
        stored = db.get(Oil, uuid.UUID(removed["id"]))
        assert stored is not None and stored.deleted_at is not None
        assert stored.quantity == 15
        assert len(db.query(OilMovement).filter(OilMovement.oil_id == stored.id).all()) == 2

    assert client.put(path, json={"name": "Réactivation interdite", "minimum": 0}).status_code == 404
    assert client.post(path + "/movements", json={"kind": "entree", "quantity": 1, "note": "Interdit"}).status_code == 404
    assert client.delete(path).status_code == 404
    assert client.delete("/api/stocks/oils/00000000-0000-0000-0000-000000000001").status_code == 404


def test_oil_deletion_requires_auth_write_permission_and_csrf(oil_order_env):
    client = oil_order_env.client
    oil = create_ordered_oil(client, "Suppression protégée", 10)
    path = f"/api/stocks/oils/{oil['id']}"
    anonymous, reader = TestClient(app), TestClient(app)
    try:
        assert anonymous.delete(path).status_code == 401
        with Session(oil_order_env.engine) as db:
            db.add(User(email="oil-delete-reader@example.test", first_name="Lecture", last_name="", nickname="",
                        role="Consultation huiles", password_hash=TEST_ADMIN_HASH, is_admin=False,
                        is_active=True, must_change_password=False, permissions={"stocks.lubricants": "read"}))
            db.commit()
        logged = reader.post("/api/auth/login", json={"login": "oil-delete-reader@example.test", "password": TEST_ADMIN_PASSWORD})
        assert logged.status_code == 200
        reader.headers["X-CSRF-Token"] = logged.json()["csrf_token"]
        assert reader.delete(path).status_code == 403
        csrf = client.headers.pop("X-CSRF-Token")
        assert client.delete(path).status_code == 403
        client.headers["X-CSRF-Token"] = csrf
        assert client.get("/api/stocks/oils").json()[0]["id"] == oil["id"]
        assert client.delete(path).status_code == 204
    finally:
        anonymous.close()
        reader.close()


def test_ordering_ignores_archived_oils_and_appends_new_containers(oil_order_env):
    client = oil_order_env.client
    first = create_ordered_oil(client, "Huile A", 10)
    archived = create_ordered_oil(client, "Huile B retirée", 20)
    last = create_ordered_oil(client, "Huile C", 30)
    assert client.delete(f"/api/stocks/oils/{archived['id']}").status_code == 204
    chosen = [last["id"], first["id"]]
    reordered = client.put("/api/stocks/oils/order", json={"oil_ids": chosen})
    assert reordered.status_code == 200
    assert [oil["id"] for oil in reordered.json()] == chosen
    assert [oil["display_order"] for oil in reordered.json()] == [0, 1]
    assert client.put("/api/stocks/oils/order", json={"oil_ids": [archived["id"], *chosen]}).status_code == 409
    assert [oil["id"] for oil in client.get("/api/stocks/oils").json()] == chosen
    appended = create_ordered_oil(client, "Huile D ajoutée", 40)
    assert appended["display_order"] > 1
    assert [oil["id"] for oil in client.get("/api/stocks/oils").json()] == chosen + [appended["id"]]
    history = client.get("/api/stocks/movements", params={"oil_id": archived["id"]}).json()
    assert len(history) == 1 and history[0]["oil_name"] == archived["name"]
