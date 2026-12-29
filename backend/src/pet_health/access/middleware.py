"""Decides who may reach the app. Every request is refused unless a rule here allows it."""

import ipaddress
import re

from sqlalchemy.orm import Session, sessionmaker
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse, PlainTextResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from pet_health.access.jwt import AccessDenied, JwtVerifier
from pet_health.access.keys import KeysUnavailable
from pet_health.access.secrets import calendar_secret_ok, matches
from pet_health.config import LOCAL_HOSTS, Settings

# Methods that change nothing, so another site can't do harm with them.
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
DEV_EMAIL = "dev@localhost"
# LOCAL_HOSTS as a Host header writes them: IPv6 addresses go in brackets.
LOCAL_HOST_NAMES = frozenset(f"[{host}]" if ":" in host else host for host in LOCAL_HOSTS)
NO_STORE = "private, no-store"
# What the app calls this API. Raise it, here and in the frontend's version.ts, with any change that the
# app before it would misread. A phone keeps the old app until it is closed, and that app then
# gets a message instead of answers that it can't use.
API_VERSION = "2"
VERSION_HEADER = "app-version"
OUTDATED = "Pet Health was updated. Close the app fully, then open it again."
# Read by others than the app, or by any version of it.
UNVERSIONED = frozenset({"/api/me", "/api/openapi.json", "/api/sign-in", "/api/summary"})
POLICY_VIOLATION = 1008  # WebSocket close code


class AccessMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        *,
        settings: Settings,
        verifier: JwtVerifier,
        sessions: sessionmaker[Session],
    ) -> None:
        self._app = app
        self._settings = settings
        self._verifier = verifier
        self._sessions = sessions

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "lifespan":
            await self._app(scope, receive, send)
        elif scope["type"] != "http":
            await send({"type": "websocket.close", "code": POLICY_VIOLATION})
        elif _is_private(scope["path"]):
            await self._handle_uncached(scope, receive, send)
        else:
            await self._handle(scope, receive, send)

    async def _handle_uncached(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Handles the request, telling browsers and proxies to keep no copy of the answer."""
        started = False

        async def send_uncached(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                MutableHeaders(scope=message)["Cache-Control"] = NO_STORE
            await send(message)

        try:
            await self._handle(scope, receive, send_uncached)
        except Exception:
            # Starlette's own 500 is sent from outside this middleware, without the header.
            if not started:
                error = PlainTextResponse("Internal Server Error", 500)
                await error(scope, receive, send_uncached)
            raise

    async def _handle(self, scope: Scope, receive: Receive, send: Send) -> None:
        refusal = await self._refusal(scope)
        if refusal is None:
            await self._app(scope, receive, send)
        else:
            await refusal(scope, receive, send)

    async def _refusal(self, scope: Scope) -> JSONResponse | None:
        """The answer to send instead of the app's, or None to let the request through."""
        method, path = scope["method"], scope["path"]
        headers = Headers(scope=scope)

        if method == "GET" and path == "/healthz":
            return None
        if path.startswith("/calendar/"):
            if method == "GET" and await self._is_feed(path):
                return None
            return _refuse(404, "Not Found")
        if method == "GET" and path == "/api/summary" and self._has_ha_token(headers):
            return None

        if self._settings.auth_mode == "dev":
            # The Host check stops another site reaching us under a name of its own
            # that it has pointed at this computer.
            if not _is_loopback(scope.get("server")) or not _names_this_computer(headers):
                return _refuse(403, "Dev mode only works on this computer")
            email = DEV_EMAIL
        else:
            try:
                email = await self._verifier.verify(headers.get("cf-access-jwt-assertion", ""))
            except AccessDenied:
                return _refuse(401, "Not signed in")
            except KeysUnavailable:
                return _refuse(503, "Can't check sign-in right now")

        if method not in SAFE_METHODS and headers.get("origin") != self._settings.app_origin:
            return _refuse(403, "Request came from another site")
        if _is_versioned(path) and headers.get(VERSION_HEADER) != API_VERSION:
            return _refuse(410, OUTDATED)
        scope.setdefault("state", {})["user_email"] = email
        return None

    async def _is_feed(self, path: str) -> bool:
        name = path.removeprefix("/calendar/")
        if not name.endswith(".ics"):
            return False
        secret = name.removesuffix(".ics")
        # In a thread, so the database can't block other requests.
        return await run_in_threadpool(calendar_secret_ok, self._sessions, secret)

    def _has_ha_token(self, headers: Headers) -> bool:
        scheme, _, token = headers.get("authorization", "").partition(" ")
        return scheme == "Bearer" and matches(token, self._settings.ha_token)


def _is_versioned(path: str) -> bool:
    return path.startswith("/api/") and path not in UNVERSIONED


def _is_private(path: str) -> bool:
    """Whether the answer holds data that must not be cached."""
    return any(path == root or path.startswith(f"{root}/") for root in ("/api", "/calendar"))


def _is_loopback(server: tuple[str, int | None] | None) -> bool:
    try:
        return ipaddress.ip_address(server[0]).is_loopback
    except (TypeError, ValueError):  # no address, or not an IP address
        return False


def _names_this_computer(headers: Headers) -> bool:
    """Whether there is exactly one Host header and it names this computer, on any port."""
    hosts = headers.getlist("host")
    if len(hosts) != 1:
        return False
    return re.sub(r":[0-9]*$", "", hosts[0]).lower() in LOCAL_HOST_NAMES


def _refuse(status: int, detail: str) -> JSONResponse:
    return JSONResponse({"detail": detail}, status)
