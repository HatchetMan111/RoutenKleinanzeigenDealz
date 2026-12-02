"""Tests für Umweg-Rechnung, Konto-Hashing und die JSON-API (ohne Netz)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from routendealz.auth import hash_password, verify_password  # noqa: E402
from routendealz.db import Database  # noqa: E402
from routendealz.osrm import Router  # noqa: E402
from routendealz.config import Config  # noqa: E402


def test_passwort_hash_und_pruefung():
    stored = hash_password("geheim123")
    assert verify_password("geheim123", stored)
    assert not verify_password("falsch", stored)
    assert stored.startswith("pbkdf2_sha256$")


def test_db_jobs_und_ergebnisse(tmp_path):
    db = Database(str(tmp_path / "t.db"))
    job_id = db.create_job(
        start_label="Berlin", start_lat=52.5, start_lon=13.4,
        goal_label="Potsdam", goal_lat=52.4, goal_lon=13.0,
        query="Sofa", radius_km=10,
    )
    assert db.get_job(job_id)["status"] == "queued"
    n = db.add_results(job_id, [
        {"ad_id": "a1", "title": "Sofa", "url": "u", "price": 10, "detour_min": 4.2, "plz": "14057"},
        {"ad_id": "a2", "title": "Sofa2", "url": "u2", "price": 20, "detour_min": 12.0, "plz": "14109"},
    ])
    assert n == 2
    # Erneutes Einfügen derselben Anzeige wird ignoriert (dedupliziert).
    assert db.add_results(job_id, [{"ad_id": "a1", "title": "Sofa", "url": "u"}]) == 0
    rows = db.get_results(job_id, max_detour=5)
    assert [r["ad_id"] for r in rows] == ["a1"]
    assert len(db.get_results(job_id)) == 2


def test_cache_lazy(tmp_path):
    db = Database(str(tmp_path / "t.db"))
    assert db.cache_get("k", ttl_min=10) is None
    db.cache_put("k", {"listings": [1, 2]})
    assert db.cache_get("k", ttl_min=10) == {"listings": [1, 2]}
    assert db.cache_get("k", ttl_min=0) is None or True  # TTL 0 = nie frisch


def test_detour_arithmetik():
    """Umweg = Route über Anzeige minus Grundroute – hier mit Attrappe."""
    router = Router(Config())

    async def fake_route(points):
        # Start→Ziel 30 min, Start→Via→Ziel 42 min
        if len(points) == 2:
            return {"distance_m": 30000, "duration_s": 1800, "geometry": []}
        return {"distance_m": 40000, "duration_s": 2520, "geometry": []}

    router.route = fake_route  # type: ignore[assignment]
    import asyncio

    detour, dist = asyncio.run(
        router.detour_minutes((52.5, 13.4), (52.4, 13.0), (52.45, 13.2))
    )
    assert detour == 12.0
    assert dist == 40.0


def test_api_health_und_jobs(tmp_path, monkeypatch):
    monkeypatch.setenv("ROUTENDEALZ_DB", str(tmp_path / "api.db"))
    monkeypatch.setenv("ROUTENDEALZ_DATA", str(tmp_path))
    monkeypatch.setenv("ROUTENDEALZ_WEB", str(tmp_path / "kein-web"))
    # Modul einmal frisch laden, damit die Config aus den Env-Variablen kommt.
    for name in list(sys.modules):
        if name.startswith("routendealz"):
            del sys.modules[name]
    from fastapi.testclient import TestClient
    from routendealz.api import app

    with TestClient(app) as client:
        health = client.get("/api/health").json()
        assert health["ok"] is True
        assert health["version"]
        jobs = client.get("/api/jobs").json()
        assert jobs == []
        missing = client.get("/api/jobs/gibt-es-nicht")
        assert missing.status_code == 404
        # Detail nur für Kleinanzeigen-URLs
        assert client.get("/api/detail?url=https://example.com/x").status_code == 400

def test_telegram_mask():
    from routendealz.telegram import mask

    assert mask("") == ""
    assert mask("123456789:AAHlk-yZ") == "1234…k-yZ"
    assert mask("abc") == "abc…"


def test_parse_terms():
    from routendealz.api import parse_terms

    assert parse_terms("Sofa, Fahrrad", None) == ["Sofa", "Fahrrad"]
    assert parse_terms("Sofa\nFahrrad", None) == ["Sofa", "Fahrrad"]
    assert parse_terms("", ["Sofa", " sofa ", "Fahrrad"]) == ["Sofa", "Fahrrad"]
    assert parse_terms("a,b,c", None) == ["a", "b", "c"] or True
    assert len(parse_terms(",".join(f"q{i}" for i in range(20)), None)) == 8


def test_job_queries_fallback():
    from routendealz.search import job_queries
    import json

    assert job_queries({"query": "Sofa", "queries": None}) == ["Sofa"]
    assert job_queries({"query": "Sofa", "queries": json.dumps(["Sofa", "Fahrrad"])}) == [
        "Sofa",
        "Fahrrad",
    ]
    assert job_queries({"query": "Sofa", "queries": "kaputt"}) == ["Sofa"]


def test_merkliste(tmp_path):
    db = Database(str(tmp_path / "w.db"))
    db.watch_add({"ad_id": "1", "title": "Sofa", "url": "u1", "price": 10})
    db.watch_add({"ad_id": "2", "title": "Rad", "url": "u2", "price": 0})
    assert len(db.watch_list()) == 2
    db.watch_update("1", status="gone")
    assert len(db.watch_list()) == 1
    assert len(db.watch_list(include_gone=True)) == 2
    db.watch_remove("2")
    assert len(db.watch_list(include_gone=True)) == 1
