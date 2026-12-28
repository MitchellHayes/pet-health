import pytest
from conftest import FEED_SECRET
from opentelemetry import logs, metrics, trace

from pet_health.app import create_app


def test_healthz(client):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.text == "ok"


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_pages_are_off(client, make_token, path):
    # Signed in, so that a 404 means there is no such page.
    headers = {"Cf-Access-Jwt-Assertion": make_token()}
    assert client.get(path, headers=headers).status_code == 404


def test_create_app_touches_no_files(settings, tmp_path, monkeypatch):
    # So that a file made in the working directory is caught too.
    monkeypatch.chdir(tmp_path)
    create_app(settings)
    assert list(tmp_path.iterdir()) == []


def test_telemetry_is_off(client, monkeypatch):
    """Even with providers set up, nothing may record requests: paths hold the secret."""
    used = []

    class Tracers(trace.TracerProvider):
        def get_tracer(self, *args, **kwargs):
            used.append("traces")
            return trace.NoOpTracer()

    class Meters(metrics.MeterProvider):
        def get_meter(self, *args, **kwargs):
            used.append("metrics")
            return metrics.NoOpMeter("test")

    class Loggers(logs.LoggerProvider):
        def get_logger(self, *args, **kwargs):
            used.append("logs")
            return logs.NoOpLogger("test")

    monkeypatch.setattr(trace, "get_tracer_provider", Tracers)
    monkeypatch.setattr(metrics, "get_meter_provider", Meters)
    monkeypatch.setattr("fastapi.telemetry._asgi.get_logger_provider", Loggers)

    assert client.get(f"/calendar/{FEED_SECRET}.ics").status_code == 200

    assert used == []
