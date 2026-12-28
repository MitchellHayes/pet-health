from pathlib import Path

import pytest
from pydantic import ValidationError

from pet_health.config import Settings


def test_issuer(settings):
    assert settings.issuer == "https://team.cloudflareaccess.com"


def test_defaults(settings_values):
    del settings_values["frontend_dir"]
    s = Settings(_env_file=None, **settings_values)
    assert s.auth_mode == "cloudflare"
    assert s.tz == "America/New_York"
    assert s.host == "127.0.0.1"
    assert s.port == 8000
    repo = Path(__file__).resolve().parents[2]
    assert s.frontend_dir == repo / "frontend" / "dist"


def test_origin_trailing_slash_is_removed(settings_values):
    s = Settings(_env_file=None, **settings_values | {"app_origin": "https://pets.example.com/"})
    assert s.app_origin == "https://pets.example.com"


@pytest.mark.parametrize("bad", [
    {"cf_team_domain": ""}, {"cf_access_aud": ""}, {"ha_token": ""}, {"ha_token": "short"},
    {"tz": "Mars/Base"}, {"auth_mode": "off"},
    {"app_origin": "http://pets.example.com"}, {"app_origin": "https://pets.example.com/app"},
])
def test_bad_settings_are_refused(settings_values, bad):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **settings_values | bad)


@pytest.mark.parametrize("host", ["0.0.0.0", "::", "192.168.1.20", "pets.example.com"])
def test_dev_mode_refuses_non_local_host(settings_values, host):
    with pytest.raises(ValidationError, match="localhost"):
        Settings(_env_file=None, **settings_values | {"auth_mode": "dev", "host": host})


@pytest.mark.parametrize("host", ["127.0.0.1", "::1", "localhost"])
def test_dev_mode_needs_no_cloudflare_settings(host, tmp_path):
    Settings(_env_file=None, auth_mode="dev", host=host, data_dir=tmp_path,
             app_origin="http://localhost:5173", cf_team_domain="", cf_access_aud="", ha_token="")


def test_errors_do_not_print_secrets(settings_values):
    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, **settings_values | {"ha_token": "hunter2"})
    assert "HA_TOKEN" in str(error.value)
    assert "hunter2" not in str(error.value)


def test_dot_env_is_read_from_working_directory(tmp_path, monkeypatch):
    (tmp_path / ".env").write_text(
        "AUTH_MODE=dev\nAPP_ORIGIN=http://localhost:5173\nDATA_DIR=./data\nPORT=\n"
    )
    monkeypatch.chdir(tmp_path)
    s = Settings()
    assert s.data_dir == Path("data")
    assert s.port == 8000  # an empty value means "use the default"


def test_empty_data_dir_is_refused(settings_values, monkeypatch):
    # Path("") would silently mean the working directory.
    del settings_values["data_dir"]
    monkeypatch.setenv("DATA_DIR", "")
    with pytest.raises(ValidationError, match="data_dir"):
        Settings(_env_file=None, **settings_values)


def test_env_example_lists_every_setting():
    example = Path(__file__).resolve().parents[2] / ".env.example"
    lines = example.read_text().splitlines()
    names = [line.split("=")[0] for line in lines if line and not line.startswith("#")]
    assert sorted(names) == sorted(name.upper() for name in Settings.model_fields)
    assert all(line.endswith("=") for line in lines if line and not line.startswith("#"))


@pytest.mark.parametrize("given, expected", [
    ("HTTPS://Pets.Example.COM", "https://pets.example.com"),
    ("https://pets.example.com:443", "https://pets.example.com"),
    ("https://Pets.Example.com:443/", "https://pets.example.com"),
    ("https://pets.example.com:8443", "https://pets.example.com:8443"),
    ("https://pets.example.com:80", "https://pets.example.com:80"),
    ("https://[2001:DB8::1]:443", "https://[2001:db8::1]"),
])
def test_origin_is_written_as_browsers_send_it(settings_values, given, expected):
    s = Settings(_env_file=None, **settings_values | {"app_origin": given})
    assert s.app_origin == expected


@pytest.mark.parametrize("given, expected", [
    ("http://LocalHost:80", "http://localhost"),
    ("http://localhost:443", "http://localhost:443"),
    ("http://[::1]:5173", "http://[::1]:5173"),
])
def test_local_origin_is_written_as_browsers_send_it(settings_values, given, expected):
    s = Settings(_env_file=None, **settings_values | {"auth_mode": "dev", "app_origin": given})
    assert s.app_origin == expected


@pytest.mark.parametrize("bad", ["abc", "99999", "-1"])
def test_origin_with_invalid_port_is_refused(settings_values, bad):
    origin = f"https://pets.example.com:{bad}"
    with pytest.raises(ValidationError, match="app_origin"):
        Settings(_env_file=None, **settings_values | {"app_origin": origin})


def test_team_domain_is_lowercased(settings_values):
    s = Settings(_env_file=None,
                 **settings_values | {"cf_team_domain": "Team.CloudflareAccess.com"})
    assert s.cf_team_domain == "team.cloudflareaccess.com"
    assert s.issuer == "https://team.cloudflareaccess.com"


@pytest.mark.parametrize("bad", [
    "https://team.cloudflareaccess.com", "team.cloudflareaccess.com/",
    "team.cloudflareaccess.com/cdn-cgi", "team.cloudflareaccess.com:443",
    "team .cloudflareaccess.com", " team.cloudflareaccess.com", "team.cloudflareaccess.com\n",
    "team", "team.", ".cloudflareaccess.com", "team..com", "me@team.cloudflareaccess.com",
])
def test_team_domain_must_be_a_bare_hostname(settings_values, bad):
    with pytest.raises(ValidationError, match="such as team.cloudflareaccess.com"):
        Settings(_env_file=None, **settings_values | {"cf_team_domain": bad})


@pytest.mark.parametrize("bad", [
    "https://pets .example.com", "https://pets.example.com ", " https://pets.example.com",
    "https://pets.example.com\n", "https://pets\u00a0.example.com",
])
def test_origin_with_whitespace_is_refused(settings_values, bad):
    with pytest.raises(ValidationError, match="APP_ORIGIN must look like"):
        Settings(_env_file=None, **settings_values | {"app_origin": bad})


@pytest.mark.parametrize("bad", [
    "https://p\u00e9ts.example.com", "https://pets.ex\u00e4mple.com:8443",
    "https://\u212aennel.example.com",  # the Kelvin sign lowercases to an ASCII k
])
def test_non_ascii_origin_host_is_refused(settings_values, bad):
    with pytest.raises(ValidationError, match="punycode \\(xn--\\)") as error:
        Settings(_env_file=None, **settings_values | {"app_origin": bad})
    assert bad not in str(error.value)


def test_punycode_origin_is_accepted(settings_values):
    origin = "https://xn--pts-bma.example.com"
    s = Settings(_env_file=None, **settings_values | {"app_origin": origin})
    assert s.app_origin == origin


@pytest.mark.parametrize("mode, origin", [
    ("cloudflare", "http://localhost"),
    ("dev", "http://pets.example.com"),
])
def test_http_is_only_for_local_origins_in_dev_mode(settings_values, mode, origin):
    with pytest.raises(ValidationError, match="must use https"):
        Settings(_env_file=None,
                 **settings_values | {"auth_mode": mode, "app_origin": origin})


@pytest.mark.parametrize("mode", ["cloudflare", "dev"])
def test_non_ascii_ha_token_is_refused(settings_values, mode):
    token = "\u00e9" + "hunter2" * 5
    with pytest.raises(ValidationError, match="HA_TOKEN must be ASCII") as error:
        Settings(_env_file=None, **settings_values | {"auth_mode": mode, "ha_token": token})
    assert "hunter2" not in str(error.value)
