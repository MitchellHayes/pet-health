"""Verifying the token Cloudflare Access adds to each request."""

import jwt

from pet_health.access.keys import KeyCache

ALGORITHMS = ["RS256"]
LEEWAY = 30
REQUIRED_CLAIMS = ["exp", "iat", "iss", "aud", "email"]


class AccessDenied(Exception):
    """The token does not prove who is asking."""


class JwtVerifier:
    def __init__(self, keys: KeyCache, issuer: str, audience: str) -> None:
        self._keys = keys
        self._issuer = issuer
        self._audience = audience

    async def verify(self, token: str) -> str:
        """The email in a valid token. Raises AccessDenied or KeysUnavailable."""
        # `from None` below: PyJWT's errors can hold the token, which must not be logged.
        try:
            # Unverified: only used to pick which of Cloudflare's keys to check against.
            kid = jwt.get_unverified_header(token).get("kid")
            key = await self._keys.get(kid) if kid else None
            if key is None:
                raise AccessDenied
            claims = jwt.decode(
                token,
                key,
                algorithms=ALGORITHMS,
                issuer=self._issuer,
                audience=self._audience,
                leeway=LEEWAY,
                options={"require": REQUIRED_CLAIMS},
            )
        # ValueError: text that can't be encoded escapes PyJWT as UnicodeEncodeError.
        except (jwt.PyJWTError, ValueError):
            raise AccessDenied from None
        email = claims["email"]
        if not isinstance(email, str) or not email:
            raise AccessDenied
        return email
