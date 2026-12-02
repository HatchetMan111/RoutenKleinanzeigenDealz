"""Routing über OSRM.

Standardmäßig die öffentliche Demo-Instanz (router.project-osrm.org). Für
eigene Strecken ohne Fremdabhängigkeit lässt sich im LXC ein lokaler OSRM-
Container/Service eintragen (ROUTENDEALZ_OSRM=http://127.0.0.1:5000).

Der Umweg ist bewusst in Fahrzeit, nicht in Luftlinie: Route Start→Anzeige→Ziel
minus die ursprüngliche Fahrzeit Start→Ziel.
"""

from __future__ import annotations

import time
from typing import Any

import httpx

from .config import Config


class RoutingError(RuntimeError):
    pass


class Router:
    def __init__(self, cfg: Config) -> None:
        self.cfg = cfg
        self._client = httpx.AsyncClient(timeout=20.0, follow_redirects=True)
        self._mem: dict[str, tuple[float, Any]] = {}
        self._ttl = 60 * 60 * 24 * 30

    async def close(self) -> None:
        await self._client.aclose()

    def _cached(self, key: str) -> Any | None:
        hit = self._mem.get(key)
        if hit and time.time() - hit[0] < self._ttl:
            return hit[1]
        return None

    def _store(self, key: str, value: Any) -> None:
        self._mem[key] = (time.time(), value)

    async def route(self, points: list[tuple[float, float]]) -> dict:
        """Fahrtroute durch alle Punkte (lon,lat-Reihenfolge für OSRM).

        Ergebnis: {distance_m, duration_s, geometry: [[lat,lon], ...]}
        """
        if len(points) < 2:
            raise RoutingError("Mindestens zwei Punkte nötig")
        key = "r:" + ";".join(f"{a:.4f},{b:.4f}" for a, b in points)
        hit = self._cached(key)
        if hit:
            return hit
        coords = ";".join(f"{lon},{lat}" for lat, lon in points)
        url = f"{self.cfg.osrm_url.rstrip('/')}/route/v1/driving/{coords}"
        try:
            res = await self._client.get(
                url,
                params={
                    "overview": "full",
                    "geometries": "geojson",
                    "steps": "false",
                    "alternatives": "false",
                },
            )
            res.raise_for_status()
            data = res.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise RoutingError(f"Routing fehlgeschlagen: {exc}") from exc
        if data.get("code") != "Ok" or not data.get("routes"):
            raise RoutingError(f"Keine Route gefunden ({data.get('code')})")
        r = data["routes"][0]
        out = {
            "distance_m": float(r.get("distance", 0.0)),
            "duration_s": float(r.get("duration", 0.0)),
            "geometry": [
                [pt[1], pt[0]] for pt in r.get("geometry", {}).get("coordinates", [])
            ],
        }
        self._store(key, out)
        return out

    async def detour_minutes(
        self, start: tuple[float, float], goal: tuple[float, float], via: tuple[float, float]
    ) -> tuple[float, float]:
        """Umweg in Minuten + Gesamtdistanz der Umwegvariante."""
        base_key = f"b:{start[0]:.4f},{start[1]:.4f};{goal[0]:.4f},{goal[1]:.4f}"
        base = self._cached(base_key)
        if base is None:
            base = await self.route([start, goal])
            self._store(base_key, base)
        via_route = await self.route([start, via, goal])
        detour = (via_route["duration_s"] - base["duration_s"]) / 60.0
        return round(detour, 1), round(via_route["distance_m"] / 1000.0, 1)