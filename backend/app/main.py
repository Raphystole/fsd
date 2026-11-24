from contextlib import asynccontextmanager
import os
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import urlopen
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Response, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .database import Base, SessionLocal, engine, get_db
from .models import DemandeAchat, HistoriqueStatut
from .schemas import DemandeCreate, DemandeRead, HistoriqueRead, StatutChange
from .stocks import router as stocks_router, migrate_oil_capacity
from .equipment import router as equipment_router
from .equipment_structure import ensure_equipment_structure, router as equipment_structure_router
from .work_orders import router as work_orders_router
from .spare_parts import orders_router as order_parts_router, stocks_router as spare_parts_router
from .planning_team import router as planning_team_router
from .auth import bootstrap_users, require_permission, router as auth_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialisation adaptée à un prototype local ; utiliser Alembic pour les futures migrations.
    Base.metadata.create_all(bind=engine)
    migrate_oil_capacity(engine)
    with SessionLocal() as db:
        bootstrap_users(db)
        ensure_equipment_structure(db)
    yield


app = FastAPI(
    title="FSD Maintenance — API",
    description="Équipements, stocks, interventions et gestion de la maintenance.",
    version="1.0.0",
    lifespan=lifespan,
)
app.include_router(stocks_router)
app.include_router(equipment_router)
app.include_router(equipment_structure_router)
app.include_router(spare_parts_router)
app.include_router(order_parts_router)
app.include_router(work_orders_router)
app.include_router(planning_team_router)
app.include_router(auth_router)


@app.middleware("http")
async def private_auth_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.get("/api/planning/workbook", dependencies=[Depends(require_permission("planning", "read"))])
def planning_workbook():
    source = os.environ.get("PLANNING_WORKBOOK_URL", "https://docs.google.com/spreadsheets/d/1UYQFHYg5YOIV-nhL14_cTz8Rnhn9Ec2obnFE42HsS_o/export?format=xlsx")
    if urlsplit(source).scheme not in {"https", "http"}:
        raise HTTPException(502, "La source du planning n’est pas disponible.")
    try:
        with urlopen(source, timeout=15) as workbook:
            content = workbook.read(20 * 1024 * 1024 + 1)
        if len(content) > 20 * 1024 * 1024 or not content.startswith(b"PK"):
            raise HTTPException(502, "Le planning reçu n’est pas un classeur Excel valide.")
    except (URLError, OSError, TimeoutError):
        raise HTTPException(502, "Le planning est temporairement indisponible. Réessayez dans quelques instants.")
    return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Cache-Control": "no-store"})


@app.get("/api/demandes", response_model=list[DemandeRead], dependencies=[Depends(require_permission("purchasing"))])
def list_demandes(db: Session = Depends(get_db)):
    return db.scalars(
        select(DemandeAchat).order_by(DemandeAchat.created_at.desc(), DemandeAchat.id.desc())
    ).all()


@app.get("/api/demandes/{demande_id}", response_model=DemandeRead, dependencies=[Depends(require_permission("purchasing"))])
def get_demande(demande_id: UUID, db: Session = Depends(get_db)):
    return require_demande(db, demande_id)


def require_demande(db: Session, demande_id: UUID) -> DemandeAchat:
    demande = db.get(DemandeAchat, demande_id)
    if demande is None:
        raise HTTPException(status_code=404, detail="Demande introuvable")
    return demande


def record_change(db: Session, demande: DemandeAchat, previous_status: str | None):
    db.add(
        HistoriqueStatut(
            demande_id=demande.id,
            ancien_statut=previous_status,
            nouveau_statut=demande.statut,
        )
    )


@app.post("/api/demandes", response_model=DemandeRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_permission("purchasing"))])
def create_demande(payload: DemandeCreate, db: Session = Depends(get_db)):
    demande = DemandeAchat(**payload.model_dump())
    db.add(demande)
    db.flush()
    record_change(db, demande, previous_status=None)
    db.commit()
    db.refresh(demande)
    return demande


@app.put("/api/demandes/{demande_id}", response_model=DemandeRead, dependencies=[Depends(require_permission("purchasing"))])
def update_demande(demande_id: UUID, payload: DemandeCreate, db: Session = Depends(get_db)):
    demande = require_demande(db, demande_id)
    ancien_statut = demande.statut
    for field, value in payload.model_dump().items():
        setattr(demande, field, value)
    if demande.statut != ancien_statut:
        record_change(db, demande, previous_status=ancien_statut)
    db.commit()
    db.refresh(demande)
    return demande


@app.patch("/api/demandes/{demande_id}/statut", response_model=DemandeRead, dependencies=[Depends(require_permission("purchasing"))])
def change_statut(demande_id: UUID, payload: StatutChange, db: Session = Depends(get_db)):
    demande = require_demande(db, demande_id)
    if demande.statut != payload.statut:
        previous = demande.statut
        demande.statut = payload.statut
        record_change(db, demande, previous_status=previous)
        db.commit()
        db.refresh(demande)
    return demande


@app.get("/api/demandes/{demande_id}/historique", response_model=list[HistoriqueRead], dependencies=[Depends(require_permission("purchasing"))])
def get_historique(demande_id: UUID, db: Session = Depends(get_db)):
    require_demande(db, demande_id)
    return db.scalars(
        select(HistoriqueStatut)
        .where(HistoriqueStatut.demande_id == demande_id)
        .order_by(HistoriqueStatut.date_changement.asc(), HistoriqueStatut.id.asc())
    ).all()


@app.delete("/api/demandes/{demande_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_permission("purchasing"))])
def delete_demande(demande_id: UUID, db: Session = Depends(get_db)):
    demande = require_demande(db, demande_id)
    db.delete(demande)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
