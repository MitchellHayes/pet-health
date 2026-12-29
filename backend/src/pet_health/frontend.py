"""Serves the built frontend, so that the production server never needs Node."""

import os
from pathlib import Path

from fastapi import FastAPI
from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

PAGE = "index.html"
# The first part of paths that belong to the server, never to the frontend.
SERVER_ROOTS = frozenset({"api", "calendar", "healthz"})
# The build puts its files here, so a missing one is an error, not a page.
ASSETS_ROOT = "assets"
# Files at the top of the build that browsers ask for by name. A page in place of a missing one
# would only confuse them. Like the page they keep their name, so they must be checked too.
NAMED = frozenset({"sw.js", "manifest.webmanifest"})


def add_frontend(app: FastAPI, frontend_dir: Path) -> None:
    """Answers requests that match no route from the build in `frontend_dir`, if it exists."""
    if not frontend_dir.is_dir():
        return
    files = StaticFiles(directory=frontend_dir)
    not_found = app.router.default

    async def serve(scope: Scope, receive: Receive, send: Send) -> None:
        # The path without its leading slash, and with any "." and ".." resolved.
        path = files.get_path(scope)
        root = path.split(os.sep)[0]
        readable = scope["type"] == "http" and scope["method"] in ("GET", "HEAD")
        if not readable or root in SERVER_ROOTS:
            await not_found(scope, receive, send)
            return

        try:
            response = await files.get_response(path, scope)
        except HTTPException as error:
            if error.status_code != 404 or root == ASSETS_ROOT or path in NAMED:
                raise
            path = PAGE
            response = await files.get_response(path, scope)
        if path == PAGE or path in NAMED:
            # The page names the current assets, so browsers must check it every time.
            response.headers["Cache-Control"] = "no-cache"
        await response(scope, receive, send)

    # The router calls this only after every route has had its chance, so routes
    # keep their 405s, including ones added later.
    app.router.default = serve
