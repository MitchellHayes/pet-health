"""The JSON endpoints under /api, one module for each kind of record."""

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError

from pet_health.api import (
    care_events,
    care_items,
    common,
    documents,
    dogs,
    proof,
    session,
    summary,
    today,
    visits,
    weights,
)


def add_routes(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, common.answer_invalid)
    app.include_router(dogs.router)
    app.include_router(care_items.router)
    app.include_router(care_events.router)
    app.include_router(visits.router)
    app.include_router(documents.router)
    app.include_router(weights.router)
    app.include_router(proof.router)
    app.include_router(today.router)
    app.include_router(summary.router)
    app.include_router(session.router)
