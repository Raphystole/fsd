"""Authentification réelle des tests métier, sans désactiver les dépendances d’accès."""
from contextlib import contextmanager

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.auth import RESOURCE_KEYS, User, hash_password
from app.database import SessionLocal, get_db


TEST_ADMIN_PASSWORD = "Admin-tests-2026!Local"
TEST_ADMIN_HASH = hash_password(TEST_ADMIN_PASSWORD)


@contextmanager
def authenticated_client(app):
    override = app.dependency_overrides.get(get_db)
    if override:
        generator = override()
        db = next(generator)
    else:
        generator = None
        db = SessionLocal()
    try:
        # The global engine is initialized by TestClient's lifespan below; isolated
        # equipment fixtures already create their tables before this helper runs.
        with TestClient(app) as client:
            user = db.scalar(select(User).where(User.email == "tests-admin@example.test"))
            if user is None:
                db.add(User(email="tests-admin@example.test", first_name="Tests", last_name="API", nickname="",
                            role="Administrateur de test", password_hash=TEST_ADMIN_HASH, is_admin=True,
                            is_active=True, must_change_password=False,
                            permissions={key: "write" for key in RESOURCE_KEYS}))
                db.commit()
            response = client.post("/api/auth/login", json={"login": "tests-admin@example.test", "password": TEST_ADMIN_PASSWORD})
            assert response.status_code == 200
            client.headers["X-CSRF-Token"] = response.json()["csrf_token"]
            yield client
    finally:
        if generator:
            generator.close()
        else:
            db.close()
