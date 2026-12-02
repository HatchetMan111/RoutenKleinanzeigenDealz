"""FastAPI-Anwendung: JSON-API unter /api, dazu das gebaute React-Frontend.

Bewusst ohne HTTPS und ohne Login-Zwang: Der Container hängt im LAN, die App
funktioniert im Haushalt-Modus sofort. Wer Konten will, aktiviert die
Registrierung (Standard: an).
"""

from __future__ import annotations

import json
import logging
import time
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import __version__
from .auth import hash_password, new_token, verify_password
from .config import get_config
from .db import Database, new_id
from .geo import GeocodeError
from .ka import Gedrosselt
from .notify import NotifyWorker
from .osrm import RoutingError
from .search import Engine
from .telegram import TelegramError, get_updates, mask, send as telegram_send

log = logging.getLogger("routendealz.api")

CFG = get_config()
CFG.ensure_dirs()
DB = Database(CFG.db_path)
ENGINE = Engine(CFG, DB)
NOTIFY = NotifyWorker(CFG, DB, ENGINE)

SESSION_COOKIE = "rd_session"


# ── Modelle ─────────────────────────────────────────────────────────────────
class GeoIn(BaseModel):
    start: str = Field(min_length=2, max_length=200)
    goal: str = Field(min_length=2, max_length=200)


class JobIn(GeoIn):
    query: str = Field(default="", max_length=400)
    queries: list[str] | None = None
    mode: str = Field(default="query", pattern="^(query|free)$")
    maxDetourMin: float | None = Field(default=None, ge=0, le=600)
    radiusKm: int = Field(default=10, ge=1, le=200)
    categoryId: str | None = None
    exactDetour: bool = True


class SearchIn(JobIn):
    name: str = Field(default="", max_length=120)
    intervalMin: int = Field(default=180, ge=10, le=10080)


class RegisterIn(BaseModel):
    email: str
    password: str = Field(min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: str
    password: str


class TelegramIn(BaseModel):
    enabled: bool = True
    chatId: str = Field(default="", max_length=40)
    token: str | None = Field(default=None, max_length=120)
    clearToken: bool = False


# ── Helfer ──────────────────────────────────────────────────────────────────
def current_user(request: Request) -> dict | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    return DB.session_user(token)


def optional_user(request: Request) -> dict | None:
    return current_user(request)


def user_or_none(request: Request) -> str | None:
    user = current_user(request)
    return user["id"] if user else None


def parse_terms(query: str, queries: list[str] | None) -> list[str]:
    """Suchbegriffe aus Liste oder Komma/Zeilen-Text, dedupliziert, max. 8."""
    raw = queries if queries else str(query or "").replace("\n", ",").split(",")
    out: list[str] = []
    for term in raw:
        term = str(term).strip()
        if len(term) < 2:
            continue
        if term.lower() not in {t.lower() for t in out}:
            out.append(term)
        if len(out) >= 8:
            break
    return out


def job_payload(job: dict, max_detour: float | None = None) -> dict:
    results = DB.get_results(job["id"], max_detour)
    geometry = []
    if job.get("base_geometry"):
        try:
            geometry = json.loads(job["base_geometry"])
        except json.JSONDecodeError:
            geometry = []
    return {
        "id": job["id"],
        "status": job["status"],
        "progress": job["progress"],
        "plzTotal": job["plz_total"],
        "plzDone": job["plz_done"],
        "error": job["error"],
        "query": job["query"],
        "queries": json.loads(job["queries"]) if job.get("queries") else [job["query"]],
        "mode": job.get("mode") or "query",
        "start": job["start_label"],
        "goal": job["goal_label"],
        "startLat": job["start_lat"],
        "startLon": job["start_lon"],
        "goalLat": job["goal_lat"],
        "goalLon": job["goal_lon"],
        "geometry": geometry,
        "baseDurationMin": round(job["base_duration_s"] / 60, 1) if job["base_duration_s"] else None,
        "baseDistanceKm": round(job["base_distance_m"] / 1000, 1) if job["base_distance_m"] else None,
        "maxDetourMin": job["max_detour_min"],
        "radiusKm": job["radius_km"],
        "exactDetour": bool(job.get("exact_detour")),
        "createdAt": job["created_at"],
        "count": len(results),
        "results": [
            {**r, "matched_terms": json.loads(r.get("matched_terms") or "[]")}
            for r in results
        ],
    }


async def geocode_pair(start: str, goal: str) -> tuple[dict, dict]:
    try:
        a = await ENGINE.geo.geocode(start)
        b = await ENGINE.geo.geocode(goal)
    except GeocodeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return a, b


# ── App ─────────────────────────────────────────────────────────────────────
app = FastAPI(title="RoutenDealz", version=__version__)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def _startup() -> None:
    # Env-Werte nur als Startwerte in die DB übernehmen, danach führt die Oberfläche.
    if CFG.telegram_token and not DB.kv_get("telegram:token", None):
        DB.kv_set("telegram:token", CFG.telegram_token)
    if CFG.telegram_chat and not DB.kv_get("telegram:chat", None):
        DB.kv_set("telegram:chat", CFG.telegram_chat)
    NOTIFY.start()
    log.info("RoutenDealz %s startet auf %s:%s", __version__, CFG.host, CFG.port)


@app.on_event("shutdown")
async def _shutdown() -> None:
    await NOTIFY.stop()
    await ENGINE.close()


@app.get("/api/health")
async def health() -> dict:
    return {
        "ok": True,
        "version": __version__,
        "users": DB.count_users(),
        "registerOpen": CFG.allow_register,
        "notifyWebhook": bool(CFG.notify_webhook),
    }


@app.get("/api/config")
async def config() -> dict:
    return {
        "version": __version__,
        "kaRadiusKm": CFG.ka_radius_km,
        "kaMaxPages": CFG.ka_max_pages,
        "sampleKm": CFG.sample_km,
        "maxPlz": CFG.max_plz,
        "cacheTtlMin": CFG.cache_ttl_min,
        "notifyIntervalMin": CFG.notify_interval_min,
        "registerOpen": CFG.allow_register,
        "osrm": CFG.osrm_url,
    }


@app.get("/api/autocomplete")
async def autocomplete(q: str = Query(min_length=2, max_length=120)) -> list[dict]:
    """Ortsvorschläge für Start/Ziel (Nominatim, gemässigt)."""
    try:
        await ENGINE.geo._throttle()
        res = await ENGINE.geo._client.get(
            f"{CFG.nominatim_url.rstrip('/')}/search",
            params={
                "q": q,
                "format": "jsonv2",
                "limit": 5,
                "countrycodes": "de",
                "addressdetails": 1,
                "accept-language": "de",
            },
        )
        res.raise_for_status()
        data = res.json()
    except Exception as exc:  # noqa: BLE001
        log.warning("Autocomplete fehlgeschlagen: %s", exc)
        return []
    out = []
    for item in data:
        addr = item.get("address") or {}
        out.append(
            {
                "label": item.get("display_name", ""),
                "short": ", ".join(
                    x for x in [addr.get("city") or addr.get("town"), addr.get("postcode")] if x
                )
                or item.get("display_name", ""),
                "lat": float(item["lat"]),
                "lon": float(item["lon"]),
            }
        )
    return out


# ── Jobs ────────────────────────────────────────────────────────────────────
@app.post("/api/jobs")
async def create_job(payload: JobIn, request: Request) -> dict:
    a, b = await geocode_pair(payload.start, payload.goal)
    terms = parse_terms(payload.query, payload.queries)
    if not terms and payload.mode != "free":
        raise HTTPException(status_code=400, detail="Mindestens einen Suchbegriff angeben")
    if payload.mode == "free":
        terms = ["Zu verschenken"]
    job_id = ENGINE.start_job(
        user_id=user_or_none(request),
        start_label=a["label"],
        start_lat=a["lat"],
        start_lon=a["lon"],
        goal_label=b["label"],
        goal_lat=b["lat"],
        goal_lon=b["lon"],
        query=terms[0],
        queries=json.dumps(terms, ensure_ascii=False),
        mode=payload.mode,
        category_id=payload.categoryId,
        max_detour_min=payload.maxDetourMin,
        radius_km=payload.radiusKm,
        exact_detour=1 if payload.exactDetour else 0,
    )
    return {"jobId": job_id, "queries": terms}


@app.get("/api/jobs")
async def jobs(request: Request) -> list[dict]:
    user_id = user_or_none(request)
    out = []
    for job in DB.list_jobs(user_id, limit=25):
        out.append(
            {
                "id": job["id"],
                "status": job["status"],
                "query": job["query"],
        "queries": json.loads(job["queries"]) if job.get("queries") else [job["query"]],
        "mode": job.get("mode") or "query",
                "start": job["start_label"],
                "goal": job["goal_label"],
                "createdAt": job["created_at"],
                "maxDetourMin": job["max_detour_min"],
            }
        )
    return out


@app.get("/api/jobs/{job_id}")
async def get_job(job_id: str, maxDetour: float | None = None) -> dict:
    job = DB.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job nicht gefunden")
    return job_payload(job, maxDetour)


@app.delete("/api/jobs/{job_id}")
async def delete_job(job_id: str) -> dict:
    with DB.connect() as con:
        con.execute("DELETE FROM jobs WHERE id=?", (job_id,))
    return {"ok": True}


# ── Detail ──────────────────────────────────────────────────────────────────
@app.get("/api/detail")
async def detail(url: str = Query(min_length=10, max_length=500)) -> dict:
    if "kleinanzeigen.de" not in url:
        raise HTTPException(status_code=400, detail="Nur Kleinanzeigen-URLs")
    key = f"detail:{url}"
    cached = DB.cache_get(key, 7 * 24 * 60)
    if cached is not None:
        return cached
    try:
        data = await ENGINE.ka.detail(url)
    except Gedrosselt as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Detail fehlgeschlagen: {exc}") from exc
    DB.cache_put(key, data)
    return data


# ── Gespeicherte Suchen ─────────────────────────────────────────────────────
@app.get("/api/searches")
async def searches(request: Request) -> list[dict]:
    return DB.list_searches(user_or_none(request))


@app.post("/api/searches")
async def create_search(payload: SearchIn, request: Request) -> dict:
    a, b = await geocode_pair(payload.start, payload.goal)
    terms = parse_terms(payload.query, payload.queries)
    if not terms and payload.mode != "free":
        raise HTTPException(status_code=400, detail="Mindestens einen Suchbegriff angeben")
    if payload.mode == "free":
        terms = ["Zu verschenken"]
    search_id = DB.create_search(
        user_id=user_or_none(request),
        name=payload.name or ("Zu verschenken" if payload.mode == "free" else ", ".join(terms)),
        start_label=a["label"],
        start_lat=a["lat"],
        start_lon=a["lon"],
        goal_label=b["label"],
        goal_lat=b["lat"],
        goal_lon=b["lon"],
        query=terms[0],
        queries=json.dumps(terms, ensure_ascii=False),
        mode=payload.mode,
        category_id=payload.categoryId,
        max_detour_min=payload.maxDetourMin,
        radius_km=payload.radiusKm,
        interval_min=payload.intervalMin,
    )
    return {"searchId": search_id, "queries": terms}


@app.post("/api/searches/{search_id}/run")
async def run_search(search_id: str) -> dict:
    search = next((s for s in DB.list_searches(None) if s["id"] == search_id), None)
    if not search:
        raise HTTPException(status_code=404, detail="Suche nicht gefunden")
    return await NOTIFY.run_search(search)


@app.delete("/api/searches/{search_id}")
async def delete_search(search_id: str, request: Request) -> dict:
    DB.delete_search(search_id, user_or_none(request))
    return {"ok": True}


# ── Benachrichtigungen ──────────────────────────────────────────────────────
@app.get("/api/notifications")
async def notifications(request: Request) -> list[dict]:
    return DB.list_notifications(user_or_none(request))


@app.post("/api/notifications/read")
async def notifications_read(request: Request) -> dict:
    DB.mark_notifications_read(user_or_none(request))
    return {"ok": True}


# ── Merkliste ───────────────────────────────────────────────────────────────
@app.get("/api/watchlist")
async def watchlist() -> list[dict]:
    items = DB.watch_list(include_gone=True)
    for item in items:
        if item.get("last_seen_at") is None:
            item["last_seen_at"] = None
    return items


@app.post("/api/watchlist")
async def watch_add(payload: dict) -> dict:
    if not payload.get("url") or "kleinanzeigen.de" not in str(payload["url"]):
        raise HTTPException(status_code=400, detail="Nur Kleinanzeigen-URLs")
    ad_id = DB.watch_add(payload)
    return {"adId": ad_id, "ok": True}


@app.delete("/api/watchlist/{ad_id}")
async def watch_remove(ad_id: str) -> dict:
    DB.watch_remove(ad_id)
    return {"ok": True}


@app.post("/api/watchlist/check")
async def watch_check() -> dict:
    """Alle gemerkten Anzeigen prüfen: noch verfügbar, Preis, Umweg."""
    items = DB.watch_list()
    checked = changed = gone = 0
    for item in items[:60]:
        res = await ENGINE.check_watch_item(item)
        checked += 1
        if res.get("status") == "gone":
            gone += 1
        elif res.get("changed"):
            changed += 1
    return {"checked": checked, "gone": gone, "changed": changed, "total": len(items)}


@app.post("/api/watchlist/route")
async def watch_route(payload: GeoIn) -> dict:
    """Merkliste gegen eine Strecke prüfen: welche Deals liegen noch auf dem Weg?"""
    a, b = await geocode_pair(payload.start, payload.goal)
    ENGINE.set_watch_route((a["lat"], a["lon"]), (b["lat"], b["lon"]))
    items = DB.watch_list()
    out = []
    for item in items:
        if item.get("lat") is None:
            continue
        detour, _ = await ENGINE.router.detour_minutes(
            (a["lat"], a["lon"]), (b["lat"], b["lon"]), (item["lat"], item["lon"])
        )
        DB.watch_update(item["ad_id"], detour_min=detour)
        out.append({**item, "detour_min": detour})
    return {"start": a["label"], "goal": b["label"], "items": out}


# ── Einstellungen ───────────────────────────────────────────────────────────
@app.get("/api/settings")
async def get_settings() -> dict:
    token, chat, enabled = NOTIFY.telegram_config()
    return {
        "telegram": {
            "enabled": enabled,
            "chatId": chat,
            "tokenSet": bool(token),
            "tokenHint": mask(token),
            "baseUrl": CFG.base_url,
        },
        "notifyIntervalMin": CFG.notify_interval_min,
    }


@app.post("/api/settings/telegram")
async def save_telegram(payload: TelegramIn) -> dict:
    token = DB.kv_get("telegram:token", "") or ""
    if payload.clearToken:
        token = ""
    elif payload.token and payload.token.strip():
        token = payload.token.strip()
    DB.kv_set("telegram:token", token)
    DB.kv_set("telegram:chat", (payload.chatId or "").strip())
    DB.kv_set("telegram:enabled", bool(payload.enabled))
    return await get_settings()


@app.delete("/api/settings/telegram")
async def clear_telegram() -> dict:
    DB.kv_set("telegram:token", "")
    DB.kv_set("telegram:chat", "")
    DB.kv_set("telegram:enabled", False)
    return await get_settings()


@app.post("/api/settings/telegram/test")
async def test_telegram() -> dict:
    token, chat, _ = NOTIFY.telegram_config()
    if not token or not chat:
        raise HTTPException(status_code=400, detail="Token und Chat-ID setzen")
    try:
        await telegram_send(token, chat, "✓ RoutenDealz ist mit Telegram verbunden.")
    except TelegramError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"ok": True}


@app.get("/api/settings/telegram/updates")
async def telegram_updates() -> list[dict]:
    """Hilfe zur Chat-ID: letzte Nachrichten des Bots auslesen."""
    token = DB.kv_get("telegram:token", "") or ""
    if not token:
        raise HTTPException(status_code=400, detail="Zuerst den Bot-Token speichern")
    try:
        updates = await get_updates(token)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"getUpdates fehlgeschlagen: {exc}") from exc
    out = []
    for upd in updates:
        msg = upd.get("message") or upd.get("edited_message") or {}
        chat = msg.get("chat") or {}
        if chat.get("id") is not None:
            out.append({"chatId": str(chat["id"]), "name": chat.get("first_name") or chat.get("title") or ""})
    return out


# ── Konten ──────────────────────────────────────────────────────────────────
def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=CFG.session_days * 86400,
        httponly=True,
        samesite="lax",
        path="/",
    )


@app.post("/api/auth/register")
async def register(payload: RegisterIn, response: Response) -> dict:
    if not CFG.allow_register:
        raise HTTPException(status_code=403, detail="Registrierung ist deaktiviert")
    if DB.get_user_by_email(payload.email):
        raise HTTPException(status_code=409, detail="E-Mail ist schon vergeben")
    user_id = new_id("usr")
    DB.create_user(user_id, payload.email, hash_password(payload.password))
    token = new_token()
    DB.create_session(token, user_id, CFG.session_days)
    _set_cookie(response, token)
    return {"user": {"id": user_id, "email": payload.email.lower()}}


@app.post("/api/auth/login")
async def login(payload: LoginIn, response: Response) -> dict:
    user = DB.get_user_by_email(payload.email)
    if not user or not verify_password(payload.password, user["pw_hash"]):
        raise HTTPException(status_code=401, detail="E-Mail oder Passwort falsch")
    token = new_token()
    DB.create_session(token, user["id"], CFG.session_days)
    _set_cookie(response, token)
    return {"user": {"id": user["id"], "email": user["email"]}}


@app.post("/api/auth/logout")
async def logout(request: Request, response: Response) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        DB.delete_session(token)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@app.get("/api/auth/me")
async def me(request: Request) -> dict:
    user = current_user(request)
    return {"user": {"id": user["id"], "email": user["email"]} if user else None}


# ── Statisches Frontend ─────────────────────────────────────────────────────
WEB_DIST = Path(CFG.web_dist)
if WEB_DIST.exists():
    assets = WEB_DIST / "assets"
    if assets.exists():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}")
    async def spa(full_path: str) -> FileResponse:
        candidate = WEB_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(WEB_DIST / "index.html")
else:  # Dev-Betrieb ohne Build: API bleibt, Frontend kommt vom Vite-Server.

    @app.get("/")
    async def _no_web() -> JSONResponse:
        return JSONResponse(
            {"hint": "web/dist fehlt – Vite-Dev-Server benutzen oder npm run build"}
        )


@app.exception_handler(Gedrosselt)
async def _gedrosselt_handler(_: Any, exc: Gedrosselt) -> JSONResponse:
    return JSONResponse(status_code=429, content={"detail": str(exc)})


@app.exception_handler(RoutingError)
async def _routing_handler(_: Any, exc: RoutingError) -> JSONResponse:
    return JSONResponse(status_code=502, content={"detail": str(exc)})