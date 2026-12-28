from contextlib import asynccontextmanager
import logging

from anyio import Semaphore

from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.concurrency import run_in_threadpool

from app.database import get_db, get_db_factory, init_database
from app.errors import validation_error
from app.health import database_readiness
from app.routers import activity, decks, friends, multiple_choice, profiles, study, study_rooms
from app.routers import community, deadlines, export, push, schedule, search
from app.logging_filters import install_ticket_redaction
from app.auth.router import router as auth_router
from app.auth.config import get_settings
from app.auth.middleware import PrivateResponseHeaders
from app.services.room_study import RoomEngine
from app.services.socket_tickets import TicketStore
from app.services.multiple_choice import PreparationJobs, recover_interrupted


install_ticket_redaction()


@asynccontextmanager
async def lifespan(application):
    get_settings()
    init_database()
    await run_in_threadpool(recover_interrupted)
    application.state.auth_slots = Semaphore(4)
    application.state.socket_tickets = TicketStore()
    jobs = PreparationJobs()
    application.state.multiple_choice_jobs = jobs
    factory = application.dependency_overrides.get(get_db_factory, get_db_factory)()
    rooms = RoomEngine(factory, jobs.model_slot)
    application.state.room_engine = rooms
    try:
        yield
    finally:
        await rooms.stop()
        await jobs.stop()


app = FastAPI(title="Queezo App 1: Flashcards API", version="1.1.0", lifespan=lifespan)
app.include_router(decks.router)
app.include_router(study.router)
app.include_router(multiple_choice.router)
app.include_router(activity.router)
app.include_router(auth_router)
app.include_router(community.router)
app.include_router(friends.router)
app.include_router(profiles.router)
app.include_router(study_rooms.router)
app.include_router(schedule.router)
app.include_router(deadlines.router)
app.include_router(search.router)
app.include_router(export.router)
app.include_router(push.router)
app.add_middleware(PrivateResponseHeaders)


@app.exception_handler(StarletteHTTPException)
async def http_error(_, exc):
    return JSONResponse(status_code=exc.status_code, content={"error": {"message": str(exc.detail)}}, headers=exc.headers)


app.add_exception_handler(RequestValidationError, validation_error)


@app.exception_handler(IntegrityError)
async def conflict(_, exc):
    return JSONResponse(status_code=409, content={"error": {"message": "This change conflicts with the current data. Refresh and try again."}})


@app.exception_handler(OperationalError)
async def unavailable(_, exc):
    logging.warning("Database operation failed")
    return JSONResponse(status_code=503, content={"error": {"message": "The database is temporarily unavailable. Try again shortly."}})


@app.get("/api/health", tags=["Health"])
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.get("/api/live", tags=["Health"])
def live():
    return {"status": "ok"}


@app.get("/api/ready", tags=["Health"])
def ready(db: Session = Depends(get_db)):
    return database_readiness(db)
