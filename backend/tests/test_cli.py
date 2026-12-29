import subprocess
import sys

import pytest
import uvicorn
from fastapi import FastAPI

from pet_health import cli
from pet_health.config import Settings
from pet_health.db import is_current, make_engine


@pytest.fixture
def environment(monkeypatch, tmp_path, settings_values):
    """Valid settings in the environment, in an empty folder so no `.env` is read."""
    empty = tmp_path / "empty"
    empty.mkdir()
    monkeypatch.chdir(empty)
    for name, value in settings_values.items():
        monkeypatch.setenv(name.upper(), str(value))


@pytest.fixture
def served(monkeypatch) -> list:
    """Records calls to uvicorn instead of starting a server."""
    calls = []
    monkeypatch.setattr(uvicorn, "run", lambda app, **options: calls.append((app, options)))
    return calls


def test_migrate_creates_database(environment, settings_values):
    assert cli.main(["migrate"]) == 0

    engine = make_engine(settings_values["data_dir"])
    assert is_current(engine)
    engine.dispose()
    assert cli.main(["migrate"]) == 0


def test_migrate_reports_failure(environment, settings_values, capsys):
    settings_values["data_dir"].mkdir()
    (settings_values["data_dir"] / "app.db").write_text("not a database" * 100)

    assert cli.main(["migrate"]) == 1

    error = capsys.readouterr().err
    assert "file is not a database" in error
    assert error.startswith("migrate failed: DatabaseError: ")
    assert "Traceback" not in error
    assert len(error.splitlines()) == 1


def test_serve_refuses_unmigrated_database(environment, served, settings_values, capsys):
    assert cli.main(["serve"]) == 1

    error = capsys.readouterr().err
    assert "pet-health migrate" in error
    assert str(settings_values["data_dir"] / "app.db") in error
    assert served == []


def test_serve_refuses_dev_mode_on_lan(environment, served, monkeypatch, capsys):
    monkeypatch.setenv("AUTH_MODE", "dev")
    monkeypatch.setenv("HOST", "0.0.0.0")

    assert cli.main(["serve"]) == 1

    assert "localhost" in capsys.readouterr().err
    assert served == []


def test_settings_error_hides_secrets(environment, monkeypatch, capsys):
    monkeypatch.setenv("HA_TOKEN", "hunter2")

    assert cli.main(["serve"]) == 1

    output = capsys.readouterr()
    assert "HA_TOKEN" in output.err
    assert "hunter2" not in output.out + output.err


@pytest.mark.parametrize("origin", ["https://pets.example.com:hunter2", "https://[hunter2]"])
def test_origin_error_hides_value(environment, monkeypatch, capsys, origin):
    monkeypatch.setenv("APP_ORIGIN", origin)

    assert cli.main(["migrate"]) == 1

    output = capsys.readouterr()
    assert "APP_ORIGIN" in output.err
    assert "hunter2" not in output.out + output.err


def test_settings_errors_are_one_line_each(environment, monkeypatch, capsys):
    monkeypatch.delenv("APP_ORIGIN")
    monkeypatch.setenv("PORT", "eighty")

    assert cli.main(["serve"]) == 1

    lines = capsys.readouterr().err.splitlines()
    assert [line.split(":")[0] for line in lines] == ["APP_ORIGIN", "PORT"]
    assert "eighty" not in lines[1]


def test_serve_options(environment, served, monkeypatch):
    monkeypatch.setenv("HOST", "192.0.2.1")
    monkeypatch.setenv("PORT", "8123")
    assert cli.main(["migrate"]) == 0

    assert cli.main(["serve"]) == 0

    [(app, options)] = served
    assert options == {
        "host": "192.0.2.1",
        "port": 8123,
        "access_log": False,
        "proxy_headers": False,
        "ws": "none",
        "timeout_keep_alive": 120,
    }
    assert isinstance(app, FastAPI)
    assert app.state.settings == Settings()


def test_runs_as_a_module(environment, settings_values):
    result = subprocess.run(
        [sys.executable, "-m", "pet_health", "migrate"], capture_output=True, text=True
    )

    assert result.returncode == 0, result.stderr
    assert (settings_values["data_dir"] / "app.db").exists()


def test_serve_refuses_database_from_a_newer_version(
    environment, served, settings_values, capsys
):
    assert cli.main(["migrate"]) == 0
    engine = make_engine(settings_values["data_dir"])
    with engine.begin() as connection:
        connection.exec_driver_sql("UPDATE alembic_version SET version_num = '9999'")
    engine.dispose()

    assert cli.main(["serve"]) == 1

    error = capsys.readouterr().err
    assert "newer version of the app" in error
    assert str(settings_values["data_dir"] / "app.db") in error
    assert "migrate" not in error
    assert len(error.splitlines()) == 1
    assert served == []


@pytest.mark.parametrize("built", [True, False], ids=["build", "no build"])
def test_serve_warns_about_a_missing_frontend_build(
    environment, served, settings_values, capsys, built
):
    folder = settings_values["frontend_dir"]
    folder.mkdir()
    if built:
        (folder / "index.html").write_text("<!doctype html>")
    assert cli.main(["migrate"]) == 0

    assert cli.main(["serve"]) == 0

    lines = capsys.readouterr().err.splitlines()
    assert len(served) == 1
    if built:
        assert lines == []
    else:
        [warning] = lines
        assert "index.html" in warning
        assert str(folder) in warning


def test_ha_token_error_hides_value(environment, monkeypatch, capsys):
    monkeypatch.setenv("HA_TOKEN", "é" + "hunter2" * 5)

    assert cli.main(["serve"]) == 1

    output = capsys.readouterr()
    assert "HA_TOKEN must be ASCII" in output.err
    assert "hunter2" not in output.out + output.err


def test_an_error_without_a_message_is_named_once(environment, monkeypatch, capsys):
    def crash(engine):
        raise MemoryError

    monkeypatch.setattr(cli, "migrate", crash)

    assert cli.main(["migrate"]) == 1

    assert capsys.readouterr().err == "migrate failed: MemoryError\n"
