"""Suchlauf: Route abtasten, PLZ finden, Kleinanzeigen abfragen, Umweg rechnen.

Ablauf eines Jobs:
  1. Start und Ziel geocoden, Grundroute über OSRM holen.
  2. Alle N Kilometer einen Abtastpunkt auf die Route legen und per Reverse-
     Geocoding die Postleitzahl bestimmen (gededupt, in Fahrtrichtung).
  3. Für jede PLZ die Trefferliste bei Kleinanzeigen holen – erst aus dem
     Speicher (45 min), sonst per HTTP, mit Drosselung.
  4. Nur für PLZ mit Treffern wird die Umwegvariante Start→PLZ→Ziel gerechnet.
     Ergebnis ist der Umweg in Minuten, nicht die Luftlinie.
"""

from __future__ import annotations

import asyncio
import json
import logging
import math
import time
from typing import Any

from .config import Config
from .db import Database
from .geo import Geocoder, GeocodeError
from .ka import Gedrosselt, KaScraper, cache_key
from .osrm import Router, RoutingError

log = logging.getLogger("routendealz.search")


def job_queries(job: dict) -> list[str]:
    """Suchbegriffe eines Jobs – neu als JSON-Liste, alt als Einzelbegriff."""
    raw = job.get("queries")
    if raw:
        try:
            terms = [str(t).strip() for t in json.loads(raw) if str(t).strip()]
            if terms:
                return terms
        except (ValueError, TypeError):
            pass
    return [job["query"]]


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    r = 6371.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = p2 - p1
    dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


class Engine:
    """Hält die drei externen Zugänge (Kleinanzeigen, Geocoding, Routing)."""

    def __init__(self, cfg: Config, db: Database) -> None:
        self.cfg = cfg
        self.db = db
        self.ka = KaScraper(cfg)
        self.geo = Geocoder(cfg)
        self.router = Router(cfg)
        self._jobs: dict[str, asyncio.Task] = {}
        # Optional: Start/Ziel der letzten Suche für den Umweg-Check der Merkliste
        self._watch_route: tuple[tuple[float, float], tuple[float, float]] | None = None

    async def close(self) -> None:
        await self.ka.close()
        await self.geo.close()
        await self.router.close()

    # ── Route abtasten ──────────────────────────────────────────────────────
    async def sample_plz(
        self, start: tuple[float, float], goal: tuple[float, float]
    ) -> list[dict]:
        route = await self.router.route([start, goal])
        geom: list[list[float]] = route.get("geometry") or []
        if len(geom) < 2:
            geom = [[start[0], start[1]], [goal[0], goal[1]]]
        # Punkte in festem Abstand entlang der Linie (Luftlinie genügt zum
        # Abtasten; die PLZ kommt aus dem Reverse-Geocoding des Punktes).
        total = route["distance_m"] / 1000.0
        step = max(1.0, self.cfg.sample_km)
        stops: list[dict] = []
        seen: set[str] = set()
        for km in [i * step for i in range(1, int(total / step) + 1)]:
            if len(stops) >= self.cfg.max_plz:
                break
            lat, lon = _point_at(geom, km / total if total else 0)
            try:
                info = await self.geo.reverse(lat, lon)
            except GeocodeError as exc:
                log.warning("PLZ-Abtastung bei %.1f km fehlgeschlagen: %s", km, exc)
                continue
            plz = (info.get("plz") or "").strip()
            if not plz or plz in seen:
                continue
            seen.add(plz)
            stops.append(
                {"plz": plz, "city": info.get("city", ""), "lat": lat, "lon": lon, "km": km}
            )
        return stops

    # ── Detail (Beschreibung + exakte Koordinaten) ──────────────────────────
    async def fetch_detail(self, url: str) -> dict:
        key = f"detail:{url}"
        cached = self.db.cache_get(key, 7 * 24 * 60)
        if cached is not None:
            return cached
        data = await self.ka.detail(url)
        # Treffer ohne Koordinaten nicht für Tage festschreiben – das war meist
        # eine gedrosselte/leere Antwort und soll sich beim nächsten Lauf lösen.
        if data.get("lat") is not None:
            self.db.cache_put(key, data)
        return data

    # ── Ein PLZ-Segment ─────────────────────────────────────────────────────
    async def fetch_plz(
        self,
        query: str,
        plz: str,
        radius: int,
        category: str | None,
        mode: str = "query",
    ) -> tuple[list[dict], bool]:
        """Treffer einer PLZ; zweites Element = aus dem Speicher."""
        key = cache_key(f"free:{mode}" if mode == "free" else query, plz, radius, category)
        cached = self.db.cache_get(key, self.cfg.cache_ttl_min)
        if cached is not None:
            return cached.get("listings", []), True
        listings: list[dict] = []
        for page in range(1, self.cfg.ka_max_pages + 1):
            try:
                if mode == "free":
                    res = await self.ka.search_free(plz, radius, page)
                else:
                    res = await self.ka.search(query, plz, radius, page, category)
            except Gedrosselt as exc:
                log.warning("Kleinanzeigen gedrosselt bei %s: %s", plz, exc)
                break
            listings.extend(res["listings"])
            if res["page_size"] < self.cfg.ka_page_full:
                break
        payload = {"listings": listings, "plz": plz}
        self.db.cache_put(key, payload)
        return listings, False

    # ── Verfügbarkeit / Merkliste ───────────────────────────────────────────
    async def check_watch_item(self, item: dict) -> dict:
        """Prüft eine gemerkte Anzeige: noch da? Preis geändert? Umweg neu?"""
        try:
            detail = await self.ka.detail(item["url"])
        except Gedrosselt as exc:
            log.warning("Verfügbarkeitsprüfung gedrosselt: %s", exc)
            return {"status": "unknown"}
        except Exception as exc:  # noqa: BLE001
            log.warning("Verfügbarkeitsprüfung fehlgeschlagen: %s", exc)
            return {"status": "unknown"}
        if not detail.get("available"):
            self.db.watch_update(item["ad_id"], status="gone", last_seen_at=time.time())
            return {"status": "gone"}
        update: dict = {"status": "active", "last_seen_at": time.time()}
        new_price = detail.get("price")
        changed = False
        if new_price is not None and item.get("price") != new_price:
            update["price"] = new_price
            update["price_type"] = "free" if new_price == 0 else item.get("price_type", "fixed")
            changed = True
        if detail.get("lat") is not None and item.get("lat") != detail.get("lat"):
            update["lat"] = detail["lat"]
            update["lon"] = detail["lon"]
        # Umweg neu rechnen, wenn die Route der gespeicherten Suche bekannt ist
        if self._watch_route and update.get("lat") is not None:
            detour, _ = await self.router.detour_minutes(
                self._watch_route[0], self._watch_route[1], (update["lat"], update["lon"])
            )
            update["detour_min"] = detour
        self.db.watch_update(item["ad_id"], **update)
        return {"status": "active", "changed": changed, "price": new_price}

    def set_watch_route(self, start: tuple[float, float], goal: tuple[float, float]) -> None:
        self._watch_route = (start, goal)

    # ── Job ─────────────────────────────────────────────────────────────────
    async def run_job(self, job_id: str) -> None:
        job = self.db.get_job(job_id)
        if not job:
            return
        self.db.update_job(job_id, status="running", error=None)
        try:
            start = (job["start_lat"], job["start_lon"])
            goal = (job["goal_lat"], job["goal_lon"])
            base = await self.router.route([start, goal])
            self.db.update_job(
                job_id,
                base_duration_s=base["duration_s"],
                base_distance_m=base["distance_m"],
                base_geometry=json.dumps(base["geometry"]),
            )
            stops = await self.sample_plz(start, goal)
            self.db.update_job(job_id, plz_total=len(stops), progress=5.0)
            if not stops:
                self.db.update_job(
                    job_id, status="done", progress=100.0, finished_at=time.time()
                )
                return

            radius = job["radius_km"] or self.cfg.ka_radius_km
            mode = job.get("mode") or "query"
            queries = job_queries(job) if mode != "free" else ["Zu verschenken"]
            for idx, stop in enumerate(stops, start=1):
                # Mehrere Begriffe auf einmal: pro PLZ jede Suche abfragen und
                # gleiche Anzeigen zusammenführen (mit allen Trefferbegriffen).
                merged: dict[str, dict] = {}
                for term in queries:
                    listings, _ = await self.fetch_plz(
                        term, stop["plz"], radius, job["category_id"], mode
                    )
                    for item in listings:
                        key = item.get("ad_id") or item.get("url") or item.get("title")
                        slot = merged.get(key)
                        if slot is None:
                            merged[key] = {**item, "matched_terms": [term]}
                        elif term not in slot["matched_terms"]:
                            slot["matched_terms"].append(term)
                listings = list(merged.values())
                rows = []
                plz_coords = None
                if listings:
                    try:
                        geo = await self.geo.geocode(stop["plz"])
                        plz_coords = (geo["lat"], geo["lon"])
                    except GeocodeError:
                        plz_coords = (stop["lat"], stop["lon"])
                    detour, dist = await self.router.detour_minutes(start, goal, plz_coords)
                    for item in listings:
                        rows.append(
                            {
                                **item,
                                "detour_min": detour,
                                "lat": plz_coords[0],
                                "lon": plz_coords[1],
                                "distance_km": item.get("distance_km") or dist,
                                "route_km": stop["km"],
                                "detour_source": "plz",
                            }
                        )
                    # Genauer Umweg: Detailseite liefert die exakte Position.
                    if job.get("exact_detour"):
                        for row in rows[: self.cfg.exact_max]:
                            try:
                                detail = await self.fetch_detail(row["url"])
                            except Exception as exc:  # noqa: BLE001
                                log.debug("Detail für %s fehlgeschlagen: %s", row["url"], exc)
                                continue
                            if detail.get("lat") is None or detail.get("lon") is None:
                                continue
                            try:
                                ex_detour, _ = await self.router.detour_minutes(
                                    start, goal, (detail["lat"], detail["lon"])
                                )
                            except RoutingError:
                                continue
                            row.update(
                                detour_min=ex_detour,
                                lat=detail["lat"],
                                lon=detail["lon"],
                                detour_source="exact",
                            )
                self.db.add_results(job_id, rows)
                self.db.update_job(
                    job_id,
                    plz_done=idx,
                    progress=round(5 + 90 * idx / len(stops), 1),
                )
            self.db.update_job(job_id, status="done", progress=100.0, finished_at=time.time())
        except Exception as exc:  # noqa: BLE001 – Fehler landen im Job-Status
            log.exception("Job %s fehlgeschlagen", job_id)
            self.db.update_job(
                job_id,
                status="error",
                error=str(exc)[:500],
                finished_at=time.time(),
            )

    def start_job(self, **fields: Any) -> str:
        job_id = self.db.create_job(**fields)
        self._jobs[job_id] = asyncio.create_task(self.run_job(job_id))
        return job_id

    async def wait_job(self, job_id: str) -> None:
        task = self._jobs.pop(job_id, None)
        if task:
            await task


def _point_at(geom: list[list[float]], frac: float) -> tuple[float, float]:
    """Punkt auf der Geometrie bei Anteil `frac` der Gesamtlänge."""
    if len(geom) == 1:
        return geom[0][0], geom[0][1]
    lengths = [
        haversine_km((geom[i][0], geom[i][1]), (geom[i + 1][0], geom[i + 1][1]))
        for i in range(len(geom) - 1)
    ]
    total = sum(lengths) or 1.0
    target = max(0.0, min(1.0, frac)) * total
    acc = 0.0
    for i, seg in enumerate(lengths):
        if acc + seg >= target:
            t = (target - acc) / seg if seg else 0
            a, b = geom[i], geom[i + 1]
            return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        acc += seg
    return geom[-1][0], geom[-1][1]