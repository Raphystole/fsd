"""Tests HTTP réels des comptes, sessions, droits et changements de mot de passe."""
import hashlib
import re
from io import BytesIO
from datetime import timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from test_api import app
from app.auth import (COOKIE_NAME, RESOURCE_KEYS, User, UserSession, bootstrap_users,
                      hash_password, login_limiter, now, verify_password)
from app.database import Base, get_db


ADMIN = "f.tourtet@fsd-fonderies.fr"
MAINTENANCE = "maintenance@fsd-fonderies.fr"


@pytest.fixture()
def auth_env(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    target = tmp_path / "private" / "initial-users.txt"
    monkeypatch.setenv("AUTH_BOOTSTRAP_FILE", str(target))
    with Session(engine) as db:
        bootstrap_users(db)
    credentials = dict(re.findall(r"Identifiant : (.+)\nMot de passe temporaire : (.+)", target.read_text(encoding="utf-8")))

    def test_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    with login_limiter.lock:
        login_limiter.buckets.clear()
    try:
        with TestClient(app) as client:
            yield SimpleNamespace(client=client, engine=engine, credentials=credentials, file=target)
    finally:
        app.dependency_overrides.pop(get_db, None)
        engine.dispose()


def sign_in(client, email, password):
    response = client.post("/api/auth/login", json={"login": email, "password": password})
    assert response.status_code == 200
    client.headers["X-CSRF-Token"] = response.json()["csrf_token"]
    return response


def activate(env, email=ADMIN, client=None):
    client = client or env.client
    sign_in(client, email, env.credentials[email])
    replacement = "Local-tests-2026!" + email.split("@")[0]
    response = client.post("/api/auth/password", json={"current_password": env.credentials[email], "new_password": replacement})
    assert response.status_code == 200
    client.headers["X-CSRF-Token"] = response.json()["csrf_token"]
    env.credentials[email] = replacement
    return response.json()["user"]


def test_bootstrap_profiles_password_hash_and_idempotence(auth_env):
    env = auth_env
    contents = env.file.read_text(encoding="utf-8")
    assert set(env.credentials) == {ADMIN, MAINTENANCE}
    with Session(env.engine) as db:
        users = db.scalars(select(User)).all()
        assert len(users) == 2
        for user in users:
            assert len(env.credentials[user.email]) >= 12
            assert env.credentials[user.email] not in user.password_hash
            assert verify_password(env.credentials[user.email], user.password_hash)
            assert user.must_change_password
        admin = next(user for user in users if user.email == ADMIN)
        assert admin.first_name == "Flavien" and admin.last_name == "Tourtet"
        assert admin.role == "Responsable Maintenance" and admin.is_admin
        maintenance = next(user for user in users if user.email == MAINTENANCE)
        assert maintenance.nickname == "Maintenance"
        assert maintenance.role == "Service Maintenance" and not maintenance.is_admin
        stock_write = {"stocks.maintenance", "stocks.kardex", "stocks.lubricants", "stocks.outdoor"}
        assert {key for key, mode in maintenance.permissions.items() if mode == "write"} == stock_write
        assert maintenance.permissions["stocks.spare_parts_issue"] == "none"
        admin.first_name = "Prénom modifié"
        db.commit()
        bootstrap_users(db)
        assert db.get(User, admin.id).first_name == "Prénom modifié"
    assert env.file.read_text(encoding="utf-8") == contents
    assert hash_password("Another-test-2026!") != hash_password("Another-test-2026!")


def test_login_missing_auth_and_forced_password_change(auth_env):
    client = auth_env.client
    for path in ("/api/auth/me", "/api/users", "/api/equipments", "/api/stocks/oils", "/api/stocks/materials", "/api/demandes"):
        assert client.get(path).status_code == 401
    assert client.get("/api/health").status_code == 200
    response = sign_in(client, ADMIN.upper(), auth_env.credentials[ADMIN])
    assert response.json()["user"]["display_name"] == "Flavien Tourtet"
    assert response.json()["user"]["must_change_password"] is True
    assert "httponly" in response.headers["set-cookie"].lower()
    assert "samesite=lax" in response.headers["set-cookie"].lower()
    assert response.headers["cache-control"] == "no-store"
    assert client.get("/api/auth/me").status_code == 200
    assert {item["key"] for item in client.get("/api/auth/resources").json()} == RESOURCE_KEYS
    for path in ("/api/users", "/api/equipments", "/api/stocks/oils"):
        blocked = client.get(path)
        assert blocked.status_code == 403
        assert blocked.json()["detail"]["code"] == "password_change_required"
    same = client.post("/api/auth/password", json={"current_password": auth_env.credentials[ADMIN], "new_password": auth_env.credentials[ADMIN]})
    assert same.status_code == 422
    weak = client.post("/api/auth/password", json={"current_password": auth_env.credentials[ADMIN], "new_password": "short"})
    assert weak.status_code == 422 and "short" not in weak.text


def test_sessions_are_hashed_revoked_on_password_change_and_logout(auth_env):
    env, client = auth_env, auth_env.client
    response = sign_in(client, ADMIN, env.credentials[ADMIN])
    old_cookie, old_csrf = client.cookies[COOKIE_NAME], response.json()["csrf_token"]
    with Session(env.engine) as db:
        stored = db.scalars(select(UserSession)).one()
        assert stored.token_hash == hashlib.sha256(old_cookie.encode()).hexdigest()
        assert stored.token_hash != old_cookie
    second = TestClient(app)
    sign_in(second, ADMIN, env.credentials[ADMIN])
    activate(env)
    assert client.cookies[COOKIE_NAME] != old_cookie
    assert client.headers["X-CSRF-Token"] != old_csrf
    assert second.get("/api/auth/me").status_code == 401
    assert client.get("/api/equipments").status_code == 200
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    second.close()


def test_csrf_and_origins_are_enforced_but_local_proxy_is_supported(auth_env):
    env, client = auth_env, auth_env.client
    activate(env)
    good = client.headers.pop("X-CSRF-Token")
    assert client.post("/api/equipments/catalog/initialize").status_code == 403
    client.headers["X-CSRF-Token"] = "invalid"
    assert client.post("/api/auth/logout").status_code == 403
    client.headers["X-CSRF-Token"] = good
    assert client.post("/api/equipments/catalog/initialize", headers={"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert client.post("/api/auth/login", headers={"Origin": "https://evil.example"}, json={"login": ADMIN, "password": env.credentials[ADMIN]}).status_code == 403
    with TestClient(app, base_url="http://api:8000") as proxied:
        response = proxied.post("/api/auth/login", headers={"Origin": "http://localhost:5173"}, json={"login": ADMIN, "password": env.credentials[ADMIN]})
        assert response.status_code == 200
        csrf = response.json()["csrf_token"]
        assert proxied.post("/api/equipments/catalog/initialize", headers={"Origin": "http://localhost:5173", "X-CSRF-Token": csrf}).status_code == 200


def test_maintenance_has_stock_access_only(auth_env):
    env, client = auth_env, auth_env.client
    user = activate(env, MAINTENANCE)
    assert user["display_name"] == "Maintenance" and user["role"] == "Service Maintenance"
    assert all(user["permissions"][key] == "none" for key in ("dashboard", "planning", "equipment", "purchasing", "interventions"))
    for path in ("/api/equipments", "/api/demandes", "/api/users"):
        assert client.get(path).status_code == 403
    oil = client.post("/api/stocks/oils", json={"name": "Huile autorisée", "minimum": 0, "quantity": 10})
    assert oil.status_code == 201
    assert client.post(f"/api/stocks/oils/{oil.json()['id']}/movements", json={"kind": "sortie", "quantity": 1, "note": "Entretien"}).status_code == 201
    assert client.post("/api/stocks/materials", json={"category": "toles", "name": "Tôle", "quantity": 1}).status_code == 201
    assert client.get("/api/stocks/oils").status_code == 200
    assert client.get("/api/stocks/materials").status_code == 200


def test_admin_user_management_and_read_only_permission_revocation(auth_env):
    env, admin = auth_env, auth_env.client
    me = activate(env)
    created = admin.post("/api/users", json={"email": " VIEWER@example.test ", "nickname": "Lecture seule", "role": "Consultation", "permissions": {"equipment": "read"}})
    assert created.status_code == 201
    record = created.json()["user"]
    temporary = created.json()["temporary_password"]
    assert record["email"] == "viewer@example.test" and record["display_name"] == "Lecture seule"
    assert "password_hash" not in record
    assert set(record["permissions"]) == RESOURCE_KEYS
    env.credentials[record["email"]] = temporary
    viewer = TestClient(app)
    activate(env, record["email"], viewer)
    assert viewer.get("/api/equipments").status_code == 200
    assert viewer.post("/api/equipments/catalog/initialize").status_code == 403
    assert viewer.get("/api/stocks/oils").status_code == 403
    assert viewer.get("/api/users").status_code == 403
    updated = admin.put(f"/api/users/{record['id']}", json={"email": record["email"], "nickname": "Lecture seule", "role": "Consultation", "permissions": {"stocks.lubricants": "read"}})
    assert updated.status_code == 200
    assert viewer.get("/api/auth/me").status_code == 401
    sign_in(viewer, record["email"], env.credentials[record["email"]])
    assert viewer.get("/api/stocks/oils").status_code == 200
    assert viewer.get("/api/equipments").status_code == 403
    assert viewer.post("/api/stocks/oils", json={"name": "Interdit", "quantity": 0, "minimum": 0}).status_code == 403
    assert len(admin.get("/api/users").json()) == 3
    denied_self = admin.put(f"/api/users/{me['id']}", json={"email": ADMIN, "first_name": "Flavien", "is_admin": False})
    assert denied_self.status_code == 409
    viewer.close()


def test_admin_reset_revokes_sessions_and_deactivation_blocks_login(auth_env):
    env, admin = auth_env, auth_env.client
    activate(env)
    service = TestClient(app)
    maintenance = activate(env, MAINTENANCE, service)
    reset = admin.post(f"/api/users/{maintenance['id']}/reset-password")
    assert reset.status_code == 200 and reset.json()["user"]["must_change_password"]
    assert service.get("/api/auth/me").status_code == 401
    assert service.post("/api/auth/login", json={"login": MAINTENANCE, "password": env.credentials[MAINTENANCE]}).status_code == 401
    sign_in(service, MAINTENANCE, reset.json()["temporary_password"])
    assert service.get("/api/stocks/oils").json()["detail"]["code"] == "password_change_required"
    disabled = admin.put(f"/api/users/{maintenance['id']}", json={"email": MAINTENANCE, "nickname": "Maintenance", "role": "Service Maintenance", "is_active": False})
    assert disabled.status_code == 200
    assert service.get("/api/auth/me").status_code == 401
    assert service.post("/api/auth/login", json={"login": MAINTENANCE, "password": reset.json()["temporary_password"]}).status_code == 401
    service.close()


def test_expired_sessions_and_bounded_login_throttling(auth_env):
    env, client = auth_env, auth_env.client
    sign_in(client, ADMIN, env.credentials[ADMIN])
    digest = hashlib.sha256(client.cookies[COOKIE_NAME].encode()).hexdigest()
    with Session(env.engine) as db:
        db.get(UserSession, digest).expires_at = now() - timedelta(seconds=1)
        db.commit()
    assert client.get("/api/auth/me").status_code == 401
    for _ in range(8):
        rejected = client.post("/api/auth/login", json={"login": "unknown@example.test", "password": "Incorrect-2026!"})
        assert rejected.status_code == 401
        assert rejected.json()["detail"] == "Identifiant ou mot de passe incorrect."
    assert client.post("/api/auth/login", json={"login": "unknown@example.test", "password": "Incorrect-2026!"}).status_code == 429
    assert len(login_limiter.buckets) <= 4096


def test_planning_download_checks_permissions_before_network_and_handles_failure(auth_env, monkeypatch):
    from urllib.error import URLError
    import app.main as main

    env, client = auth_env, auth_env.client
    calls = []
    def workbook(source, timeout):
        calls.append((source, timeout))
        return BytesIO(b"PK-test-workbook")
    monkeypatch.setattr(main, "urlopen", workbook)
    activate(env, MAINTENANCE)
    assert client.get("/api/planning/workbook").status_code == 403
    assert calls == []
    activate(env, ADMIN)
    downloaded = client.get("/api/planning/workbook")
    assert downloaded.status_code == 200 and downloaded.content == b"PK-test-workbook"
    assert downloaded.headers["cache-control"] == "no-store"
    assert calls[0][1] == 15
    assert calls[0][0].startswith("https://docs.google.com/spreadsheets/")
    def failed_download(*args, **kwargs):
        raise URLError("Offline")
    monkeypatch.setattr(main, "urlopen", failed_download)
    assert client.get("/api/planning/workbook").status_code == 502


def test_user_validation_including_nickname_and_last_active_admin(auth_env):
    env, client = auth_env, auth_env.client
    me = activate(env)
    profile = dict(email="new@example.test", nickname="Pseudo", role="Maintenance")
    created = client.post("/api/users", json=profile)
    assert created.status_code == 201 and created.json()["user"]["first_name"] == ""
    assert client.post("/api/users", json={**profile, "email": "NEW@example.test"}).status_code == 409
    assert client.post("/api/users", json={**profile, "email": "different@example.test", "nickname": ""}).status_code == 422
    assert client.post("/api/users", json={**profile, "email": "invalid"}).status_code == 422
    assert client.post("/api/users", json={**profile, "email": "other@example.test", "permissions": {"unknown": "write"}}).status_code == 422
    assert client.post("/api/users", json={**profile, "email": "other@example.test", "permissions": {"equipment": "admin"}}).status_code == 422
    denied = client.put(f"/api/users/{me['id']}", json={"email": ADMIN, "first_name": "Flavien", "is_admin": True, "is_active": False})
    assert denied.status_code == 409
    assert client.post(f"/api/users/{me['id']}/reset-password").status_code == 409
    with Session(env.engine) as db:
        admins = db.scalars(select(User).where(User.is_active.is_(True), User.is_admin.is_(True))).all()
        assert len(admins) == 1 and admins[0].email == ADMIN

