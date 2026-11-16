from decimal import Decimal

from test_api import app
from fastapi.testclient import TestClient


def test_oil_movements_and_inventory():
    with TestClient(app) as client:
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
    with TestClient(app) as client:
        assert client.post('/api/stocks/oils', json=dict(name=' ', quantity=1, minimum=0)).status_code == 422
        assert client.post('/api/stocks/oils', json=dict(name='X', quantity=-1, minimum=0)).status_code == 422
        assert client.post('/api/stocks/oils/00000000-0000-0000-0000-000000000001/movements', json=dict(kind='entree', quantity=1, note='Test')).status_code == 404


def test_capacity_limits_and_movements():
    with TestClient(app) as client:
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
