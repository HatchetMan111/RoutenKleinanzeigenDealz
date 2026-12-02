"""Hintergrund-Wächter für gespeicherte Suchen.

Einmal pro Minute schaut er nach, welche Suche fällig ist, lässt einen Job
laufen und vergleicht die Anzeigen-IDs mit dem Stand von letztem Mal. Neue
Treffer werden als Benachrichtigung abgelegt und – wenn konfiguriert – an
einen Webhook (ntfy, Telegram, n8n, …) durchgereicht.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

import httpx

from .config import Config
from .db import Database
from .search import Engine

log = logging.getLogger("routendealz.notify")


class NotifyWorker:
    def __init__(self, cfg: Config, db: Database, engine: Engine) -> None:
        self.cfg = cfg
        self.db = db
        self.engine = engine
        self._task: asyncio.Task | None = None
        self._stop = asyncio.Event()

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._stop.set()
        if self._task:
            await self._task
            self._task = None

    async def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self.tick()
            except Exception:  # noqa: BLE001 – Worker darf nie sterben
                log.exception("Notify-Tick fehlgeschlagen")
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=60)
            except asyncio.TimeoutError:
                pass

    async def tick(self) -> int:
        now = time.time()
        due = []
        for search in self.db.list_searches(None, active_only=True):
            last = search.get("last_run_at") or 0
            if now - last >= max(5, search["interval_min"]) * 60:
                due.append(search)
        for search in due:
            await self.run_search(search)
        return len(due)

    async def run_search(self, search: dict) -> dict:
        job_id = self.engine.start_job(
            user_id=search.get("user_id"),
            start_label=search["start_label"],
            start_lat=search["start_lat"],
            start_lon=search["start_lon"],
            goal_label=search["goal_label"],
            goal_lat=search["goal_lat"],
            goal_lon=search["goal_lon"],
            query=search["query"],
            category_id=search.get("category_id"),
            max_detour_min=search.get("max_detour_min"),
            radius_km=search.get("radius_km") or self.cfg.ka_radius_km,
        )
        await self.engine.wait_job(job_id)
        job = self.db.get_job(job_id) or {}
        results = self.db.get_results(job_id)
        seen_key = f"seen:{search['id']}"
        seen: list[str] = self.db.kv_get(seen_key, []) or []
        known = set(seen)
        fresh = [r for r in results if r["ad_id"] not in known]
        if seen:
            new_ids = [r["ad_id"] for r in fresh]
            self.db.kv_set(seen_key, (seen + new_ids)[-4000:])
        else:
            # Erster Lauf: alles ist neu, aber still anlegen (kein Alarmsturm).
            self.db.kv_set(seen_key, [r["ad_id"] for r in results][-4000:])
            fresh = []
        self.db.update_search(
            search["id"], last_run_at=time.time(), last_new_count=len(fresh)
        )
        if fresh:
            title = f"{len(fresh)} neue Treffer für „{search['name'] or search['query']}“"
            body = ", ".join(r["title"] for r in fresh[:3])
            self.db.add_notification(
                user_id=search.get("user_id"),
                search_id=search["id"],
                job_id=job_id,
                title=title,
                body=body,
                url=f"/?job={job_id}",
            )
            await self._webhook(title, body, job_id)
        return {"job_id": job_id, "new": len(fresh), "total": len(results)}

    async def _webhook(self, title: str, body: str, job_id: str) -> None:
        url = self.cfg.notify_webhook.strip()
        if not url:
            return
        headers = {}
        if self.cfg.notify_webhook_token:
            headers["Authorization"] = f"Bearer {self.cfg.notify_webhook_token}"
        payload: dict[str, Any] = {"title": title, "body": body, "jobId": job_id}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                await client.post(url, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            log.warning("Webhook fehlgeschlagen: %s", exc)