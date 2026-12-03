"""Geocoding über Nominatim (OpenStreetMap) – mit eigenem User-Agent und
kurzem Speicher, damit wir die öffentliche Instanz nicht unnötig belasten.

Nominatim erlaubt laut Nutzungsbedingungen maximal eine Anfrage pro Sekunde;
wir halten das über `MIN_INTERVAL` ein und cachen Ergebnisse im Prozess.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any

import httpx

from .config import Config

MIN_INTERVAL = 1.05  # Sekunden zwischen zwei Nominatim-Aufrufen
_TTL = 60 * 60 * 24 * 14  # zwei Wochen


class GeocodeError(RuntimeError):
    pass


class Geocoder:
    def __init__(self, cfg: Config) -> None:
        self.cfg = cfg
        self._client = httpx.AsyncClient(
            timeout=15.0,
            headers={"User-Agent": cfg.geocode_ua, "Accept-Language": "de"},
            follow_redirects=True,
        )
        self._lock = asyncio.Lock()
        self._last = 0.0
        self._mem: dict[str, tuple[float, Any]] = {}

    async def close(self) -> None:
        await self._client.aclose()

    async def _throttle(self) -> None:
        async with self._lock:
            wait = MIN_INTERVAL - (time.time() - self._last)
            if wait > 0:
                await asyncio.sleep(wait)
            self._last = time.time()

    def _cached(self, key: str) -> Any | None:
        hit = self._mem.get(key)
        if hit and time.time() - hit[0] < _TTL:
            return hit[1]
        return None

    def _store(self, key: str, value: Any) -> None:
        self._mem[key] = (time.time(), value)

    async def search_places(self, query: str, limit: int = 5) -> list[dict]:
        """Ortsvorschläge für die Eingabefelder (ohne Geocode-Zwang)."""
        await self._throttle()
        res = await self._client.get(
            f"{self.cfg.nominatim_url.rstrip('/')}/search",
            params={
                "q": query,
                "format": "jsonv2",
                "limit": limit,
                "countrycodes": "de",
                "addressdetails": 1,
                "accept-language": "de",
            },
        )
        res.raise_for_status()
        out = []
        for item in res.json():
            addr = item.get("address") or {}
            short = ", ".join(
                x for x in [addr.get("city") or addr.get("town"), addr.get("postcode")] if x
            )
            out.append(
                {
                    "label": item.get("display_name", ""),
                    "short": short or item.get("display_name", ""),
                    "lat": float(item["lat"]),
                    "lon": float(item["lon"]),
                }
            )
        return out

    async def geocode(self, query: str) -> dict:
        """Freitext (Ort, Adresse, PLZ) → Koordinaten + Anzeigelabel."""
        key = f"f:{query.strip().lower()}"
        hit = self._cached(key)
        if hit:
            return hit
        await self._throttle()
        try:
            res = await self._client.get(
                f"{self.cfg.nominatim_url.rstrip('/')}/search",
                params={
                    "q": query,
                    "format": "jsonv2",
                    "limit": 1,
                    "countrycodes": "de",
                    "addressdetails": 1,
                    "accept-language": "de",
                },
            )
            res.raise_for_status()
            data = res.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise GeocodeError(f"Geocoding fehlgeschlagen: {exc}") from exc
        if not data:
            raise GeocodeError(f"Ort nicht gefunden: {query}")
        first = data[0]
        out = {
            "lat": float(first["lat"]),
            "lon": float(first["lon"]),
            "label": first.get("display_name", query).split(",")[0].strip(),
            "plz": (first.get("address") or {}).get("postcode"),
        }
        self._store(key, out)
        return out

    async def reverse(self, lat: float, lon: float) -> dict:
        """Koordinaten → PLZ + Ort (für die Abtastpunkte entlang der Route)."""
        key = f"r:{round(lat, 3)}:{round(lon, 3)}"
        hit = self._cached(key)
        if hit:
            return hit
        await self._throttle()
        try:
            res = await self._client.get(
                f"{self.cfg.nominatim_url.rstrip('/')}/reverse",
                params={
                    "lat": lat,
                    "lon": lon,
                    "format": "jsonv2",
                    "zoom": 18,
                    "addressdetails": 1,
                    "accept-language": "de",
                },
            )
            res.raise_for_status()
            data = res.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise GeocodeError(f"Reverse-Geocoding fehlgeschlagen: {exc}") from exc
        addr = data.get("address") or {}
        out = {
            "plz": addr.get("postcode"),
            "city": addr.get("city") or addr.get("town") or addr.get("village") or "",
            "lat": lat,
            "lon": lon,
        }
        self._store(key, out)
        return out