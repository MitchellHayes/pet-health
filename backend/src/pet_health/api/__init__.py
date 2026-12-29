"""The JSON endpoints under /api, one module for each kind of record."""

from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError

from pet_health.api import (
    care_events,
    care_items,
    common,
    documents,
    pets,
    proof,
    session,
    summary,
    today,
    visits,
    weights,
)


def add_routes(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, common.answer_invalid)
    for module in (
        pets,
        care_items,
        care_events,
        visits,
        documents,
        weights,
        proof,
        today,
        summary,
    ):
        app.include_router(
            module.router, dependencies=[Depends(common.refuse_unknown_filters)]
        )
    # Cloudflare may add to its address.
    app.include_router(session.router)
