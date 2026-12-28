"""Signing in again once the Cloudflare Access session has run out."""

from fastapi import APIRouter
from fastapi.responses import RedirectResponse

router = APIRouter(prefix="/api")


@router.get("/sign-in")
def sign_in() -> RedirectResponse:
    """Cloudflare asks for a sign-in before the request gets here, so just go back.

    It takes no return address, so it can't be used to send someone to another site.
    """
    return RedirectResponse("/", 303)
