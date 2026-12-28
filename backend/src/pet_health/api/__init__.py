"""The JSON endpoints under /api, one module for each kind of record."""

from fastapi import FastAPI

from pet_health.api import dogs


def add_routes(app: FastAPI) -> None:
    app.include_router(dogs.router)
