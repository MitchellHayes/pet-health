"""Builds the web application."""

from fastapi import FastAPI
from fastapi.responses import PlainTextResponse

from pet_health.config import Settings


def create_app(settings: Settings) -> FastAPI:
    # The docs pages are off because they load scripts from a CDN.
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url="/api/openapi.json")
    app.state.settings = settings

    @app.get("/healthz", response_class=PlainTextResponse)
    def healthz() -> str:
        return "ok"

    return app
