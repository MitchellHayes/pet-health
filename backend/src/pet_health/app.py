"""Builds the web application."""

from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from functools import partial

from fastapi import FastAPI, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import sessionmaker

from pet_health.access.jwt import JwtVerifier
from pet_health.access.keys import KeyCache, fetch_keys
from pet_health.access.middleware import AccessMiddleware
from pet_health.api import add_routes
from pet_health.config import Settings
from pet_health.db import make_engine
from pet_health.frontend import add_frontend


def create_app(
    settings: Settings,
    *,
    fetch: Callable[[], Awaitable[dict]] | None = None,
    now: Callable[[], datetime] | None = None,
) -> FastAPI:
    """Builds the app.

    `fetch` replaces the download of Cloudflare's keys, and `now` replaces the clock.
    """
    # The docs pages are off because they load scripts from a CDN.
    app = FastAPI(
        docs_url=None,
        redoc_url=None,
        openapi_url="/api/openapi.json",
        redirect_slashes=False,
        # The calendar secret is in the path, which telemetry would record.
        telemetry={"tracing": False, "metrics": False, "logs": False},
    )
    app.state.settings = settings
    app.state.now = now or partial(datetime.now, timezone.utc)
    app.state.engine = make_engine(settings.data_dir)
    app.state.sessions = sessionmaker(app.state.engine)

    keys = KeyCache(fetch or partial(fetch_keys, settings.issuer))
    # The last middleware added is the outermost, so add any others above this one.
    # FastAPI's body size limiter still sits outside them all, so a limit set on the
    # app would answer without the access check or the no-store header. Set limits
    # per route instead.
    app.add_middleware(
        AccessMiddleware,
        settings=settings,
        verifier=JwtVerifier(keys, settings.issuer, settings.cf_access_aud),
        sessions=app.state.sessions,
    )

    @app.get("/healthz", response_class=PlainTextResponse)
    def healthz() -> str:
        return "ok"

    @app.get("/api/me")
    def me(request: Request) -> dict[str, str]:
        return {"email": request.state.user_email}

    add_routes(app)
    add_frontend(app, settings.frontend_dir)
    return app
