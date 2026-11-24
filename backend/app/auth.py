"""Comptes locaux, sessions opaques et autorisations vérifiées côté serveur."""
import base64
import hashlib
import hmac
import os
import re
import secrets
import threading
import time
import uuid
from collections import OrderedDict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr, field_validator, model_validator
from sqlalchemy import Boolean, DateTime, ForeignKey, JSON, String, delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.types import Uuid

from .database import Base, get_db


RESOURCES = (
    ("dashboard", "Vue d’ensemble", "Maintenance"),
    ("planning", "Planning des équipes", "Maintenance"),
    ("equipment", "Équipements", "Maintenance"),
    ("stocks.maintenance", "Magasin maintenance", "Stocks"),
    ("stocks.kardex", "KARDEX", "Stocks"),
    ("stocks.lubricants", "Huiles et graisses", "Stocks"),
    ("stocks.outdoor", "Matières premières", "Stocks"),
    ("stocks.spare_parts_issue", "Valider les sorties de pièces", "Stocks"),
    ("purchasing", "Demandes d’achat", "Maintenance"),
    ("interventions", "Interventions", "Maintenance"),
)
RESOURCE_KEYS = {item[0] for item in RESOURCES}
COOKIE_NAME = "fsd_session"
SESSION_SECONDS = 12 * 60 * 60
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
SCRYPT_N, SCRYPT_R, SCRYPT_P = 32768, 8, 3
_bootstrap_lock = threading.Lock()


def now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100), default="")
    nickname: Mapped[str] = mapped_column(String(100), default="")
    role: Mapped[str] = mapped_column(String(100), default="Service Maintenance")
    password_hash: Mapped[str] = mapped_column(String(255))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=True)
    permissions: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class UserSession(Base):
    __tablename__ = "user_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    csrf_token: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


Permission = Literal["none", "read", "write"]


class UserFields(BaseModel):
    email: str = Field(max_length=254)
    first_name: str = Field(default="", max_length=100)
    last_name: str = Field(default="", max_length=100)
    nickname: str = Field(default="", max_length=100)
    role: str = Field(default="Service Maintenance", min_length=1, max_length=100)
    is_admin: bool = False
    is_active: bool = True
    permissions: dict[str, Permission] = Field(default_factory=dict)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value):
        value = value.strip().casefold()
        if not value.isascii() or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Adresse e-mail invalide")
        return value

    @field_validator("role")
    @classmethod
    def required_text(cls, value):
        if not value.strip():
            raise ValueError("Ce champ est obligatoire")
        return value.strip()

    @field_validator("first_name", "last_name", "nickname")
    @classmethod
    def clean_text(cls, value):
        return value.strip()

    @model_validator(mode="after")
    def require_display_name(self):
        if not (self.first_name or self.last_name or self.nickname):
            raise ValueError("Renseignez un prénom, un nom ou un pseudo")
        return self

    @field_validator("permissions")
    @classmethod
    def valid_permissions(cls, value):
        if set(value) - RESOURCE_KEYS:
            raise ValueError("Ressource d’autorisation inconnue")
        return {key: value.get(key, "none") for key in sorted(RESOURCE_KEYS)}


class UserCreate(UserFields):
    password: SecretStr | None = None


class UserRead(BaseModel):
    id: uuid.UUID
    email: str
    first_name: str
    last_name: str
    nickname: str
    display_name: str
    initials: str
    role: str
    is_admin: bool
    is_active: bool
    must_change_password: bool
    permissions: dict[str, Permission]


class LoginBody(BaseModel):
    login: str = Field(min_length=1, max_length=254)
    password: SecretStr


class PasswordBody(BaseModel):
    current_password: SecretStr
    new_password: SecretStr


def validate_password(password):
    if not 12 <= len(password) <= 128 or not password.strip():
        raise HTTPException(422, "Le mot de passe doit contenir entre 12 et 128 caractères.")


def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, maxmem=64 * 1024 * 1024, dklen=32)
    return "$".join(("scrypt", str(SCRYPT_N), str(SCRYPT_R), str(SCRYPT_P), base64.b64encode(salt).decode(), base64.b64encode(digest).decode()))


def verify_password(password, stored):
    if not 1 <= len(password) <= 128:
        return False
    try:
        algorithm, n, r, p, salt, expected = stored.split("$")
        if (algorithm, int(n), int(r), int(p)) != ("scrypt", SCRYPT_N, SCRYPT_R, SCRYPT_P):
            return False
        digest = hashlib.scrypt(password.encode("utf-8"), salt=base64.b64decode(salt, validate=True), n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, maxmem=64 * 1024 * 1024, dklen=32)
        return hmac.compare_digest(digest, base64.b64decode(expected, validate=True))
    except (ValueError, TypeError):
        return False


_DUMMY_HASH = hash_password(secrets.token_urlsafe(24))


def effective_permissions(user):
    return {key: "write" if user.is_admin else (user.permissions or {}).get(key, "none") for key in sorted(RESOURCE_KEYS)}


def user_read(user):
    display_name = user.nickname or " ".join(part for part in (user.first_name, user.last_name) if part) or user.email
    return UserRead(
        id=user.id, email=user.email, first_name=user.first_name, last_name=user.last_name,
        nickname=user.nickname, display_name=display_name,
        initials="".join(part[0] for part in display_name.split()[:2]).upper(), role=user.role,
        is_admin=user.is_admin, is_active=user.is_active, must_change_password=user.must_change_password,
        permissions=effective_permissions(user),
    )


class LoginLimiter:
    """Petite fenêtre glissante bornée, commune aux tentatives d’un processus."""
    def __init__(self):
        self.buckets = OrderedDict()
        self.lock = threading.Lock()

    def check(self, address, login, failure=False):
        timestamp = time.monotonic()
        with self.lock:
            for key, maximum in (("ip:" + address, 60), ("account:" + address + ":" + login, 8)):
                attempts = self.buckets.setdefault(key, deque())
                while attempts and attempts[0] < timestamp - 900:
                    attempts.popleft()
                if len(attempts) >= maximum:
                    raise HTTPException(429, "Trop de tentatives. Réessayez dans quelques minutes.", headers={"Retry-After": "900"})
                if failure:
                    attempts.append(timestamp)
                self.buckets.move_to_end(key)
            while len(self.buckets) > 4096:
                self.buckets.popitem(last=False)

    def success(self, address, login):
        with self.lock:
            self.buckets.pop("account:" + address + ":" + login, None)


login_limiter = LoginLimiter()


def check_origin(request):
    """Sec-Fetch-Site reste fiable quand le proxy réécrit le Host interne."""
    origin = request.headers.get("origin")
    site = request.headers.get("sec-fetch-site", "").lower()
    if not origin:
        if site == "cross-site":
            raise HTTPException(403, "Origine de requête non autorisée.")
        return
    if site == "same-origin":
        return
    allowed = {str(request.base_url).rstrip("/"), "http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:9191", "http://127.0.0.1:9191"}
    allowed.update(value.strip().rstrip("/") for value in os.environ.get("AUTH_ALLOWED_ORIGINS", "").split(",") if value.strip())
    if origin.rstrip("/") not in allowed or site == "cross-site":
        raise HTTPException(403, "Origine de requête non autorisée.")


@dataclass
class SessionContext:
    user: User
    session: UserSession


def session_context(request: Request, db: Session = Depends(get_db)):
    raw = request.cookies.get(COOKIE_NAME, "")
    session = db.get(UserSession, hashlib.sha256(raw.encode()).hexdigest()) if raw and len(raw) <= 128 else None
    user = db.get(User, session.user_id) if session else None
    expires = session.expires_at.replace(tzinfo=timezone.utc) if session and session.expires_at.tzinfo is None else session.expires_at if session else None
    if not session or not user or not user.is_active or expires <= now():
        raise HTTPException(401, "Connexion requise.")
    if request.method in UNSAFE_METHODS:
        check_origin(request)
        provided = request.headers.get("x-csrf-token", "")
        if not hmac.compare_digest(provided.encode(), session.csrf_token.encode()):
            raise HTTPException(403, {"code": "csrf_invalid", "message": "Jeton de sécurité invalide. Actualisez la page."})
    return SessionContext(user, session)


def active_context(context: SessionContext = Depends(session_context)):
    if context.user.must_change_password:
        raise HTTPException(403, {"code": "password_change_required", "message": "Choisissez un nouveau mot de passe pour continuer."})
    return context


def require_permission(resource, mode=None):
    if resource not in RESOURCE_KEYS:
        raise ValueError("Unknown authorization resource")
    def permission(request: Request, context: SessionContext = Depends(active_context)):
        requested = mode or ("write" if request.method in UNSAFE_METHODS else "read")
        granted = effective_permissions(context.user)[resource]
        if granted == "none" or (requested == "write" and granted != "write"):
            raise HTTPException(403, "Vous ne disposez pas des droits nécessaires pour cette section.")
        return context
    return permission


def require_admin(context: SessionContext = Depends(active_context)):
    if not context.user.is_admin:
        raise HTTPException(403, "L’administration des utilisateurs est réservée aux administrateurs.")
    return context


def revoke_sessions(db, user_id):
    db.execute(delete(UserSession).where(UserSession.user_id == user_id))


def issue_session(request, response, db, user):
    raw = secrets.token_urlsafe(32)
    session = UserSession(token_hash=hashlib.sha256(raw.encode()).hexdigest(), user_id=user.id,
                          csrf_token=secrets.token_urlsafe(32), expires_at=now() + timedelta(seconds=SESSION_SECONDS))
    db.add(session)
    # Expired tokens are no longer useful and must not accumulate indefinitely.
    db.execute(delete(UserSession).where(UserSession.expires_at <= now()))
    secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto", "").split(",")[0].strip() == "https" or os.environ.get("AUTH_COOKIE_SECURE", "").lower() in {"1", "true", "yes"}
    response.set_cookie(COOKIE_NAME, raw, max_age=SESSION_SECONDS, httponly=True, secure=secure, samesite="lax", path="/")
    response.headers["Cache-Control"] = "no-store"
    return {"user": user_read(user), "csrf_token": session.csrf_token}


router = APIRouter(prefix="/api", tags=["Comptes et accès"])


@router.post("/auth/login")
def login(payload: LoginBody, request: Request, response: Response, db: Session = Depends(get_db)):
    check_origin(request)
    email = payload.login.strip().casefold()
    address = request.client.host if request.client else "unknown"
    # Reserve the attempt before scrypt so parallel failures cannot bypass the
    # limit while several password checks are still running.
    login_limiter.check(address, email, failure=True)
    user = db.scalar(select(User).where(User.email == email))
    valid = verify_password(payload.password.get_secret_value(), user.password_hash if user else _DUMMY_HASH)
    if not valid or not user or not user.is_active:
        raise HTTPException(401, "Identifiant ou mot de passe incorrect.")
    login_limiter.success(address, email)
    previous = request.cookies.get(COOKIE_NAME, "")
    if previous:
        db.execute(delete(UserSession).where(UserSession.token_hash == hashlib.sha256(previous.encode()).hexdigest()))
    result = issue_session(request, response, db, user)
    db.commit()
    return result


@router.get("/auth/me")
def me(response: Response, context: SessionContext = Depends(session_context)):
    response.headers["Cache-Control"] = "no-store"
    return {"user": user_read(context.user), "csrf_token": context.session.csrf_token}


@router.post("/auth/logout", status_code=204)
def logout(response: Response, context: SessionContext = Depends(session_context), db: Session = Depends(get_db)):
    db.delete(context.session)
    db.commit()
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, samesite="lax")
    response.headers["Cache-Control"] = "no-store"


@router.post("/auth/password")
def change_password(payload: PasswordBody, request: Request, response: Response,
                    context: SessionContext = Depends(session_context), db: Session = Depends(get_db)):
    current, replacement = payload.current_password.get_secret_value(), payload.new_password.get_secret_value()
    validate_password(replacement)
    if not verify_password(current, context.user.password_hash):
        raise HTTPException(403, "Le mot de passe actuel est incorrect.")
    if hmac.compare_digest(current.encode(), replacement.encode()):
        raise HTTPException(422, "Le nouveau mot de passe doit être différent du mot de passe actuel.")
    context.user.password_hash = hash_password(replacement)
    context.user.must_change_password = False
    revoke_sessions(db, context.user.id)
    result = issue_session(request, response, db, context.user)
    db.commit()
    return result


@router.get("/auth/resources")
def resources(context: SessionContext = Depends(session_context)):
    return [{"key": key, "label": label, "group": group} for key, label, group in RESOURCES]


@router.get("/users", response_model=list[UserRead])
def list_users(context: SessionContext = Depends(require_admin), db: Session = Depends(get_db)):
    return [user_read(user) for user in db.scalars(select(User).order_by(User.last_name, User.first_name, User.email)).all()]


@router.post("/users", status_code=201)
def create_user(payload: UserCreate, response: Response, context: SessionContext = Depends(require_admin), db: Session = Depends(get_db)):
    if db.scalar(select(User.id).where(User.email == payload.email)):
        raise HTTPException(409, "Un compte utilise déjà cette adresse e-mail.")
    generated = payload.password is None
    password = secrets.token_urlsafe(18) if generated else payload.password.get_secret_value()
    validate_password(password)
    user = User(**payload.model_dump(exclude={"password"}), password_hash=hash_password(password), must_change_password=True)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Un compte utilise déjà cette adresse e-mail.")
    db.refresh(user)
    response.headers["Cache-Control"] = "no-store"
    result = {"user": user_read(user)}
    if generated:
        result["temporary_password"] = password
    return result


def require_user(db, user_id):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "Utilisateur introuvable.")
    return user


@router.put("/users/{user_id}", response_model=UserRead)
def update_user(user_id: uuid.UUID, payload: UserFields, context: SessionContext = Depends(require_admin), db: Session = Depends(get_db)):
    user = require_user(db, user_id)
    if user.id == context.user.id and (not payload.is_active or not payload.is_admin):
        raise HTTPException(409, "Vous ne pouvez pas désactiver votre compte ni retirer vos propres droits d’administration.")
    # Lock every active administrator in a deterministic order before changing access.
    admins = db.scalars(select(User).where(User.is_admin.is_(True), User.is_active.is_(True)).order_by(User.id).with_for_update()).all()
    if user.is_admin and user.is_active and (not payload.is_admin or not payload.is_active) and len(admins) <= 1:
        raise HTTPException(409, "Au moins un administrateur actif doit être conservé.")
    if db.scalar(select(User.id).where(User.email == payload.email, User.id != user.id)):
        raise HTTPException(409, "Un compte utilise déjà cette adresse e-mail.")
    fields = payload.model_dump()
    access_changed = any(getattr(user, key) != fields[key] for key in ("email", "role", "is_admin", "is_active", "permissions"))
    for key, value in fields.items():
        setattr(user, key, value)
    if access_changed:
        revoke_sessions(db, user.id)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Un compte utilise déjà cette adresse e-mail.")
    db.refresh(user)
    return user_read(user)


@router.post("/users/{user_id}/reset-password")
def reset_password(user_id: uuid.UUID, response: Response, context: SessionContext = Depends(require_admin), db: Session = Depends(get_db)):
    user = require_user(db, user_id)
    if user.id == context.user.id:
        raise HTTPException(409, "Utilisez Mon compte pour modifier votre propre mot de passe.")
    password = secrets.token_urlsafe(18)
    user.password_hash = hash_password(password)
    user.must_change_password = True
    revoke_sessions(db, user.id)
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return {"user": user_read(user), "temporary_password": password}


def bootstrap_users(db: Session):
    """Première création uniquement ; identifiants remis dans un fichier local privé."""
    with _bootstrap_lock:
        if db.bind.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(732041952)"))
        initial = (
            dict(email="f.tourtet@fsd-fonderies.fr", first_name="Flavien", last_name="Tourtet", nickname="", role="Responsable Maintenance", is_admin=True,
                 permissions={key: "write" for key in RESOURCE_KEYS}),
            dict(email="maintenance@fsd-fonderies.fr", first_name="Maintenance", last_name="", nickname="Maintenance", role="Service Maintenance", is_admin=False,
                 permissions={key: "write" if key.startswith("stocks.") and key != "stocks.spare_parts_issue" else "none" for key in RESOURCE_KEYS}),
        )
        created = []
        for fields in initial:
            if db.scalar(select(User.id).where(User.email == fields["email"])):
                continue
            password = secrets.token_urlsafe(18)
            db.add(User(**fields, password_hash=hash_password(password), is_active=True, must_change_password=True))
            created.append((fields["email"], password))
        if not created:
            db.commit()
            return
        db.flush()
        target = Path(os.environ.get("AUTH_BOOTSTRAP_FILE", str(Path(__file__).parent / ".local" / "initial-users.txt")))
        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        # The file is written before committing: an unwritable destination must not
        # create accounts whose initial password cannot be recovered by the owner.
        descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
        with os.fdopen(descriptor, "a", encoding="utf-8") as stream:
            stream.write("\nComptes initiaux — mot de passe à changer à la première connexion\n")
            for email, password in created:
                stream.write(f"Identifiant : {email}\nMot de passe temporaire : {password}\n\n")
            stream.flush()
            os.fsync(stream.fileno())
        db.commit()
