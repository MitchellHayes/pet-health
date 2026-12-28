"""Cloudflare Access's public signing keys, fetched and cached."""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable

import httpx2
from jwt import PyJWK

FETCH_TIMEOUT = 5
MAX_AGE = 3600
# Between refresh attempts, so junk key IDs can't be used to flood Cloudflare.
MIN_INTERVAL = 10

logger = logging.getLogger(__name__)


class KeysUnavailable(Exception):
    """There are no keys to check a token against."""


async def fetch_keys(issuer: str) -> dict:
    # httpx2's timeout is per read or write, so also limit the request as a whole.
    async with asyncio.timeout(FETCH_TIMEOUT):
        async with httpx2.AsyncClient(timeout=FETCH_TIMEOUT, follow_redirects=False) as client:
            response = await client.get(f"{issuer}/cdn-cgi/access/certs")
    if response.status_code != 200:
        raise ValueError(f"Cloudflare answered {response.status_code}")
    return response.json()


def _load_keys(body: object) -> dict[str, PyJWK]:
    """The keys in a certs response that can be used, by key ID."""
    entries = body.get("keys") if isinstance(body, dict) else None
    if not isinstance(entries, list):
        return {}
    keys = {}
    for entry in entries:
        try:
            key = PyJWK(entry)
        except Exception as error:  # not only PyJWTError: a non-object raises AttributeError
            # Never the entry or the error's message, which can quote it.
            kid = entry.get("kid") if isinstance(entry, dict) else None
            logger.warning(
                "Could not load Cloudflare Access key %r: %s", kid, type(error).__name__
            )
            continue
        if isinstance(key.key_id, str):
            keys[key.key_id] = key
    return keys


class KeyCache:
    def __init__(
        self,
        fetch: Callable[[], Awaitable[dict]],
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self._fetch = fetch
        self._now = now
        self._keys: dict[str, PyJWK] = {}
        self._fetched_at = float("-inf")
        self._attempted_at = float("-inf")
        self._lock = asyncio.Lock()

    async def get(self, kid: str) -> PyJWK | None:
        """The key with this ID, or None if Cloudflare doesn't have one."""
        if self._is_stale(kid):
            async with self._lock:
                # Another caller may have refreshed while this one waited.
                if self._is_stale(kid) and self._now() - self._attempted_at >= MIN_INTERVAL:
                    await self._refresh()
        if not self._keys:
            raise KeysUnavailable
        return self._keys.get(kid)

    def _is_stale(self, kid: str) -> bool:
        return kid not in self._keys or self._now() - self._fetched_at > MAX_AGE

    async def _refresh(self) -> None:
        """Replaces the keys. Any failure leaves the cached ones in place."""
        self._attempted_at = self._now()
        try:
            keys = _load_keys(await self._fetch())
        except Exception as error:
            logger.warning("Could not fetch Cloudflare Access keys: %r", error)
            return
        if not keys:
            logger.warning("Cloudflare Access sent no usable keys")
            return
        self._keys = keys
        self._fetched_at = self._now()
