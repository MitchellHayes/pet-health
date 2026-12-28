"""Builds the web application."""

from fastapi import FastAPI
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import sessionmaker

from pet_health.config import Settings
from pet_health.db import make_engine


def create_app(settings: Settings) -> FastAPI:
    # The docs pages are off because they load scripts from a CDN.
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url="/api/openapi.json")
    app.state.settings = settings
    app.state.engine = make_engine(settings.data_dir)
    app.state.sessions = sessionmaker(app.state.engine)

    @app.get("/healthz", response_class=PlainTextResponse)
    def healthz() -> str:
        return "ok"

    return app
