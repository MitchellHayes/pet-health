"""Settings read from the environment, and the rules they must pass."""

import re
from pathlib import Path
from typing import Literal, Self
from urllib.parse import urlsplit
from zoneinfo import available_timezones

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOCAL_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})
DEFAULT_PORTS = {"http": 80, "https": 443}
# Two or more dot-separated labels: no scheme, port, path or spaces.
HOSTNAME = re.compile(r"[a-z0-9-]+(\.[a-z0-9-]+)+")
MIN_HA_TOKEN_LENGTH = 32
REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_ignore_empty=True,
        hide_input_in_errors=True,
    )

    app_origin: str
    data_dir: Path
    tz: str = "America/New_York"
    auth_mode: Literal["cloudflare", "dev"] = "cloudflare"
    cf_team_domain: str = ""
    cf_access_aud: str = ""
    ha_token: str = Field(default="", repr=False)
    host: str = "127.0.0.1"
    port: int = 8000
    frontend_dir: Path = REPO_ROOT / "frontend" / "dist"

    @property
    def issuer(self) -> str:
        return f"https://{self.cf_team_domain}"

    @field_validator("tz")
    @classmethod
    def _known_time_zone(cls, value: str) -> str:
        if value not in available_timezones():
            raise ValueError("TZ is not a known time zone")
        return value

    @field_validator("ha_token")
    @classmethod
    def _ascii_token(cls, value: str) -> str:
        # Home Assistant sends it in a header, where other characters don't survive.
        if not value.isascii():
            raise ValueError("HA_TOKEN must be ASCII")
        return value

    @field_validator("app_origin")
    @classmethod
    def _bare_origin(cls, value: str) -> str:
        """Checks the origin and writes it as browsers send it in the Origin header."""
        value = value.removesuffix("/")
        malformed = "APP_ORIGIN must look like https://pets.example.com, with no path"
        if any(character.isspace() for character in value):
            raise ValueError(malformed)
        try:
            parts = urlsplit(value)
            port = parts.port
        except ValueError:
            # The library's messages quote the input, so replace them.
            raise ValueError(malformed) from None
        if (
            parts.scheme not in DEFAULT_PORTS
            or not parts.hostname
            or "@" in parts.netloc
            or value.lower() != f"{parts.scheme}://{parts.netloc}".lower()
        ):
            raise ValueError(malformed)
        # Browsers send such names in punycode, so the Origin header would never match.
        if not parts.netloc.isascii():
            raise ValueError(
                "APP_ORIGIN's host must be ASCII; "
                "write an international domain name in its punycode (xn--) form"
            )
        # urlsplit lowercases the scheme and hostname, and strips IPv6 brackets.
        host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
        if port is None or port == DEFAULT_PORTS[parts.scheme]:
            return f"{parts.scheme}://{host}"
        return f"{parts.scheme}://{host}:{port}"

    @model_validator(mode="after")
    def _rules_for_auth_mode(self) -> Self:
        origin = urlsplit(self.app_origin)
        local_origin = self.auth_mode == "dev" and origin.hostname in LOCAL_HOSTS
        if origin.scheme != "https" and not local_origin:
            raise ValueError("APP_ORIGIN must use https")

        if self.auth_mode == "dev":
            if self.host not in LOCAL_HOSTS:
                raise ValueError("AUTH_MODE=dev is only allowed when HOST is localhost")
            return self

        if not self.cf_team_domain or not self.cf_access_aud:
            raise ValueError("CF_TEAM_DOMAIN and CF_ACCESS_AUD are required")
        self.cf_team_domain = self.cf_team_domain.lower()
        if not HOSTNAME.fullmatch(self.cf_team_domain):
            raise ValueError(
                "CF_TEAM_DOMAIN must be a bare hostname such as team.cloudflareaccess.com"
            )
        if len(self.ha_token) < MIN_HA_TOKEN_LENGTH:
            raise ValueError(f"HA_TOKEN must be at least {MIN_HA_TOKEN_LENGTH} characters")
        return self
