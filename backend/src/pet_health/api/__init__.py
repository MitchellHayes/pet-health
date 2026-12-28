"""The JSON endpoints under /api, one module for each kind of record."""

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError

from pet_health.api import common, dogs


def add_routes(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, common.answer_invalid)
    app.include_router(dogs.router)
