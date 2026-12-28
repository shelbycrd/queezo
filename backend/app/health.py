"""Readiness for services that require the shared auth database."""

import logging

from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import SCHEMA_VERSION

logger = logging.getLogger(__name__)


def database_readiness(db: Session):
    try:
        version = db.execute(text("PRAGMA user_version")).scalar_one()
        db.execute(text("SELECT 1 FROM auth_sessions LIMIT 1"))
        if version == SCHEMA_VERSION:
            return {"status": "ready"}
    except SQLAlchemyError:
        logger.warning("Database readiness probe failed")
    return JSONResponse(status_code=503, content={"status": "unavailable"})
