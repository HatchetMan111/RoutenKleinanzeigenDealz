"""SQLite-Zugriff – schlanke Schicht ohne ORM.

Eine Verbindung pro Aufruf (WAL), damit der Hintergrund-Worker für
gespeicherte Suchen und die API sich nicht ins Gehege kommen.
"""

from __future__ import annotations

import json
import sqlite3
import time
import uuid
from contextlib import contextmanager
from typing import Any, Iterable, Iterator

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    email       TEXT UNIQUE NOT NULL,
    pw_hash     TEXT NOT NULL,
    created_at  REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token       TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  REAL NOT NULL,
    expires_at  REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
    id              TEXT PRIMARY KEY,
    user_id         TEXT,
    start_label     TEXT NOT NULL,
    start_lat       REAL NOT NULL,
    start_lon       REAL NOT NULL,
    goal_label      TEXT NOT NULL,
    goal_lat        REAL NOT NULL,
    goal_lon        REAL NOT NULL,
    query           TEXT NOT NULL,
    queries         TEXT,
    mode            TEXT NOT NULL DEFAULT 'query',
    category_id     TEXT,
    max_detour_min  REAL,
    radius_km       INTEGER NOT NULL DEFAULT 10,
    status          TEXT NOT NULL DEFAULT 'queued',
    progress        REAL NOT NULL DEFAULT 0,
    plz_total       INTEGER NOT NULL DEFAULT 0,
    plz_done        INTEGER NOT NULL DEFAULT 0,
    base_duration_s REAL,
    base_distance_m REAL,
    base_geometry   TEXT,
    exact_detour    INTEGER,
    error           TEXT,
    created_at      REAL NOT NULL,
    finished_at     REAL
);

CREATE TABLE IF NOT EXISTS results (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    ad_id       TEXT NOT NULL,
    title       TEXT NOT NULL,
    url         TEXT NOT NULL,
    price       REAL,
    price_type  TEXT NOT NULL DEFAULT 'fixed',
    image_url   TEXT,
    plz         TEXT,
    city        TEXT,
    distance_km REAL,
    detour_min  REAL,
    lat         REAL,
    lon         REAL,
    description TEXT,
    condition   TEXT,
    matched_terms TEXT,
    shipping    INTEGER,
    detour_source TEXT,
    route_km    REAL,
    created_at  REAL NOT NULL,
    UNIQUE(job_id, ad_id)
);

CREATE INDEX IF NOT EXISTS idx_results_job ON results(job_id, detour_min);

CREATE TABLE IF NOT EXISTS cache (
    key         TEXT PRIMARY KEY,
    payload     TEXT NOT NULL,
    created_at  REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS searches (
    id              TEXT PRIMARY KEY,
    user_id         TEXT,
    name            TEXT NOT NULL,
    start_label     TEXT NOT NULL,
    start_lat       REAL NOT NULL,
    start_lon       REAL NOT NULL,
    goal_label      TEXT NOT NULL,
    goal_lat        REAL NOT NULL,
    goal_lon        REAL NOT NULL,
    query           TEXT NOT NULL,
    queries         TEXT,
    mode            TEXT NOT NULL DEFAULT 'query',
    category_id     TEXT,
    max_detour_min  REAL,
    radius_km       INTEGER NOT NULL DEFAULT 10,
    interval_min    INTEGER NOT NULL DEFAULT 180,
    active          INTEGER NOT NULL DEFAULT 1,
    last_run_at     REAL,
    last_new_count  INTEGER NOT NULL DEFAULT 0,
    created_at      REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id          TEXT PRIMARY KEY,
    user_id     TEXT,
    search_id   TEXT,
    job_id      TEXT,
    title       TEXT NOT NULL,
    body        TEXT,
    url         TEXT,
    read_at     REAL,
    created_at  REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user
    ON notifications(user_id, read_at, created_at);

CREATE TABLE IF NOT EXISTS watchlist (
    ad_id        TEXT PRIMARY KEY,
    title        TEXT NOT NULL,
    url          TEXT NOT NULL,
    price        REAL,
    price_type   TEXT NOT NULL DEFAULT 'fixed',
    image_url    TEXT,
    plz          TEXT,
    city         TEXT,
    lat          REAL,
    lon          REAL,
    detour_min   REAL,
    route_km     REAL,
    job_id       TEXT,
    status       TEXT NOT NULL DEFAULT 'active',
    last_seen_at REAL,
    created_at   REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS kv (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


class Database:
    def __init__(self, path: str) -> None:
        self.path = path
        with self.connect() as con:
            con.executescript(SCHEMA)
        self._migrate()

    def _migrate(self) -> None:
        """Fehlende Spalten nachziehen (ältere Container weiterverwenden)."""
        wanted = {
            "jobs": {"exact_detour": "INTEGER", "queries": "TEXT", "mode": "TEXT"},
            "searches": {"queries": "TEXT", "mode": "TEXT"},
            "results": {
                "shipping": "INTEGER",
                "detour_source": "TEXT",
                "route_km": "REAL",
                "matched_terms": "TEXT",
            },
        }
        with self.connect() as con:
            for table, cols in wanted.items():
                have = {row["name"] for row in con.execute(f"PRAGMA table_info({table})")}
                for col, typ in cols.items():
                    if col not in have:
                        con.execute(f"ALTER TABLE {table} ADD COLUMN {col} {typ}")

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        con = sqlite3.connect(self.path, timeout=15.0)
        con.row_factory = sqlite3.Row
        try:
            con.execute("PRAGMA journal_mode=WAL")
            con.execute("PRAGMA foreign_keys=ON")
            con.execute("PRAGMA busy_timeout=15000")
            yield con
            con.commit()
        except Exception:
            con.rollback()
            raise
        finally:
            con.close()

    # ── KV ──────────────────────────────────────────────────────────────────
    def kv_get(self, key: str, default: Any = None) -> Any:
        with self.connect() as con:
            row = con.execute("SELECT value FROM kv WHERE key=?", (key,)).fetchone()
        if not row:
            return default
        try:
            return json.loads(row["value"])
        except json.JSONDecodeError:
            return default

    def kv_set(self, key: str, value: Any) -> None:
        with self.connect() as con:
            con.execute(
                "INSERT INTO kv(key,value) VALUES(?,?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, json.dumps(value)),
            )

    # ── Cache ───────────────────────────────────────────────────────────────
    def cache_get(self, key: str, ttl_min: int) -> Any | None:
        with self.connect() as con:
            row = con.execute(
                "SELECT payload, created_at FROM cache WHERE key=?", (key,)
            ).fetchone()
        if not row:
            return None
        if ttl_min > 0 and time.time() - row["created_at"] > ttl_min * 60:
            return None
        try:
            return json.loads(row["payload"])
        except json.JSONDecodeError:
            return None

    def cache_put(self, key: str, payload: Any) -> None:
        with self.connect() as con:
            con.execute(
                "INSERT INTO cache(key,payload,created_at) VALUES(?,?,?) "
                "ON CONFLICT(key) DO UPDATE SET payload=excluded.payload, "
                "created_at=excluded.created_at",
                (key, json.dumps(payload), time.time()),
            )
        # Cache gelegentlich aufräumen (bei jedem 50. Schreiben grob genug).
        with self.connect() as con:
            con.execute(
                "DELETE FROM cache WHERE created_at < ?", (time.time() - 30 * 86400,)
            )

    # ── Jobs ────────────────────────────────────────────────────────────────
    def create_job(self, **kw: Any) -> str:
        job_id = kw.pop("id", None) or new_id("job")
        fields = {
            "user_id": None,
            "queries": None,
            "mode": "query",
            "category_id": None,
            "max_detour_min": None,
            "radius_km": 10,
            "status": "queued",
            "progress": 0,
            "plz_total": 0,
            "plz_done": 0,
            "base_duration_s": None,
            "base_distance_m": None,
            "base_geometry": None,
            "exact_detour": 0,
            "error": None,
            "finished_at": None,
        }
        fields.update({k: v for k, v in kw.items() if k in fields or k in {
            "start_label", "start_lat", "start_lon", "goal_label", "goal_lat",
            "goal_lon", "query",
        }})
        cols = ", ".join(fields)
        marks = ", ".join("?" for _ in fields)
        with self.connect() as con:
            con.execute(
                f"INSERT INTO jobs(id,{cols},created_at) VALUES(?,{marks},?)",
                (job_id, *fields.values(), time.time()),
            )
        return job_id

    def update_job(self, job_id: str, **kw: Any) -> None:
        if not kw:
            return
        sets = ", ".join(f"{k}=?" for k in kw)
        with self.connect() as con:
            con.execute(f"UPDATE jobs SET {sets} WHERE id=?", (*kw.values(), job_id))

    def get_job(self, job_id: str) -> dict | None:
        with self.connect() as con:
            row = con.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        return dict(row) if row else None

    def list_jobs(self, user_id: str | None, limit: int = 20) -> list[dict]:
        with self.connect() as con:
            if user_id:
                rows = con.execute(
                    "SELECT * FROM jobs WHERE user_id=? ORDER BY created_at DESC LIMIT ?",
                    (user_id, limit),
                ).fetchall()
            else:
                rows = con.execute(
                    "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (limit,)
                ).fetchall()
        return [dict(r) for r in rows]

    def add_results(self, job_id: str, rows: Iterable[dict]) -> int:
        payload = [
            (
                job_id,
                r.get("ad_id") or r.get("id") or r.get("url"),
                r.get("title", ""),
                r.get("url", ""),
                r.get("price"),
                r.get("price_type", "fixed"),
                r.get("image_url"),
                r.get("plz"),
                r.get("city"),
                r.get("distance_km"),
                r.get("detour_min"),
                r.get("lat"),
                r.get("lon"),
                r.get("description"),
                r.get("condition"),
                json.dumps(r.get("matched_terms") or []),
                1 if r.get("shipping") else 0,
                r.get("detour_source") or "plz",
                r.get("route_km"),
                time.time(),
            )
            for r in rows
        ]
        if not payload:
            return 0
        with self.connect() as con:
            before = con.total_changes
            con.executemany(
                "INSERT OR IGNORE INTO results(job_id,ad_id,title,url,price,"
                "price_type,image_url,plz,city,distance_km,detour_min,lat,lon,"
                "description,condition,matched_terms,shipping,detour_source,route_km,created_at) "
                "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                payload,
            )
            return con.total_changes - before

    def get_results(self, job_id: str, max_detour: float | None = None) -> list[dict]:
        with self.connect() as con:
            if max_detour is None:
                rows = con.execute(
                    "SELECT * FROM results WHERE job_id=? ORDER BY detour_min IS NULL,"
                    " detour_min ASC, price IS NULL, price ASC",
                    (job_id,),
                ).fetchall()
            else:
                rows = con.execute(
                    "SELECT * FROM results WHERE job_id=? AND detour_min<=? "
                    "ORDER BY detour_min ASC, price IS NULL, price ASC",
                    (job_id, max_detour),
                ).fetchall()
        return [dict(r) for r in rows]

    # ── Gespeicherte Suchen ─────────────────────────────────────────────────
    def create_search(self, **kw: Any) -> str:
        search_id = kw.pop("id", None) or new_id("srch")
        fields = {
            "user_id": None,
            "queries": None,
            "mode": "query",
            "name": "",
            "category_id": None,
            "max_detour_min": None,
            "radius_km": 10,
            "interval_min": 180,
            "active": 1,
            "last_run_at": None,
            "last_new_count": 0,
        }
        fields.update({k: v for k, v in kw.items() if k in fields or k in {
            "start_label", "start_lat", "start_lon", "goal_label", "goal_lat",
            "goal_lon", "query",
        }})
        cols = ", ".join(fields)
        marks = ", ".join("?" for _ in fields)
        with self.connect() as con:
            con.execute(
                f"INSERT INTO searches(id,{cols},created_at) VALUES(?,{marks},?)",
                (search_id, *fields.values(), time.time()),
            )
        return search_id

    def list_searches(self, user_id: str | None, active_only: bool = False) -> list[dict]:
        sql = "SELECT * FROM searches"
        where, params = [], []
        if user_id:
            where.append("user_id=?")
            params.append(user_id)
        if active_only:
            where.append("active=1")
        if where:
            sql += " WHERE " + " AND ".join(where)
        sql += " ORDER BY created_at DESC"
        with self.connect() as con:
            rows = con.execute(sql, params).fetchall()
        return [dict(r) for r in rows]

    def update_search(self, search_id: str, **kw: Any) -> None:
        if not kw:
            return
        sets = ", ".join(f"{k}=?" for k in kw)
        with self.connect() as con:
            con.execute(f"UPDATE searches SET {sets} WHERE id=?", (*kw.values(), search_id))

    def delete_search(self, search_id: str, user_id: str | None) -> None:
        with self.connect() as con:
            if user_id:
                con.execute(
                    "DELETE FROM searches WHERE id=? AND user_id=?", (search_id, user_id)
                )
            else:
                con.execute("DELETE FROM searches WHERE id=?", (search_id,))

    # ── Benachrichtigungen ──────────────────────────────────────────────────
    def add_notification(self, **kw: Any) -> str:
        nid = kw.pop("id", None) or new_id("ntf")
        fields = {
            "user_id": None,
            "search_id": None,
            "job_id": None,
            "title": "",
            "body": None,
            "url": None,
            "read_at": None,
        }
        fields.update({k: v for k, v in kw.items() if k in fields})
        cols = ", ".join(fields)
        marks = ", ".join("?" for _ in fields)
        with self.connect() as con:
            con.execute(
                f"INSERT INTO notifications(id,{cols},created_at) VALUES(?,{marks},?)",
                (nid, *fields.values(), time.time()),
            )
        return nid

    def list_notifications(self, user_id: str | None, limit: int = 50) -> list[dict]:
        with self.connect() as con:
            if user_id:
                rows = con.execute(
                    "SELECT * FROM notifications WHERE user_id=? "
                    "ORDER BY created_at DESC LIMIT ?",
                    (user_id, limit),
                ).fetchall()
            else:
                rows = con.execute(
                    "SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        return [dict(r) for r in rows]

    def mark_notifications_read(self, user_id: str | None) -> None:
        with self.connect() as con:
            if user_id:
                con.execute(
                    "UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL",
                    (time.time(), user_id),
                )
            else:
                con.execute(
                    "UPDATE notifications SET read_at=? WHERE read_at IS NULL", (time.time(),)
                )

    # ── Merkliste ───────────────────────────────────────────────────────────
    def watch_add(self, item: dict) -> str:
        ad_id = str(item.get("ad_id") or item.get("url"))
        with self.connect() as con:
            con.execute(
                "INSERT INTO watchlist(ad_id,title,url,price,price_type,image_url,plz,"
                "city,lat,lon,detour_min,route_km,job_id,status,last_seen_at,created_at) "
                "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
                "ON CONFLICT(ad_id) DO UPDATE SET title=excluded.title,url=excluded.url,"
                "price=excluded.price,price_type=excluded.price_type,"
                "image_url=excluded.image_url,status='active'",
                (
                    ad_id,
                    item.get("title", ""),
                    item.get("url", ""),
                    item.get("price"),
                    item.get("price_type", "fixed"),
                    item.get("image_url"),
                    item.get("plz"),
                    item.get("city"),
                    item.get("lat"),
                    item.get("lon"),
                    item.get("detour_min"),
                    item.get("route_km"),
                    item.get("job_id"),
                    "active",
                    time.time(),
                    time.time(),
                ),
            )
        return ad_id

    def watch_list(self, include_gone: bool = False) -> list[dict]:
        sql = "SELECT * FROM watchlist"
        if not include_gone:
            sql += " WHERE status='active'"
        sql += " ORDER BY created_at DESC"
        with self.connect() as con:
            rows = con.execute(sql).fetchall()
        return [dict(r) for r in rows]

    def watch_update(self, ad_id: str, **kw: Any) -> None:
        if not kw:
            return
        sets = ", ".join(f"{k}=?" for k in kw)
        with self.connect() as con:
            con.execute(f"UPDATE watchlist SET {sets} WHERE ad_id=?", (*kw.values(), ad_id))

    def watch_remove(self, ad_id: str) -> None:
        with self.connect() as con:
            con.execute("DELETE FROM watchlist WHERE ad_id=?", (ad_id,))

    # ── Nutzer ──────────────────────────────────────────────────────────────
    def count_users(self) -> int:
        with self.connect() as con:
            return con.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]

    def create_user(self, user_id: str, email: str, pw_hash: str) -> None:
        with self.connect() as con:
            con.execute(
                "INSERT INTO users(id,email,pw_hash,created_at) VALUES(?,?,?,?)",
                (user_id, email.lower(), pw_hash, time.time()),
            )

    def get_user_by_email(self, email: str) -> dict | None:
        with self.connect() as con:
            row = con.execute(
                "SELECT * FROM users WHERE email=?", (email.lower(),)
            ).fetchone()
        return dict(row) if row else None

    def get_user(self, user_id: str) -> dict | None:
        with self.connect() as con:
            row = con.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        return dict(row) if row else None

    def create_session(self, token: str, user_id: str, days: int) -> None:
        now = time.time()
        with self.connect() as con:
            con.execute(
                "INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)",
                (token, user_id, now, now + days * 86400),
            )

    def session_user(self, token: str) -> dict | None:
        with self.connect() as con:
            row = con.execute(
                "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id "
                "WHERE s.token=? AND s.expires_at>?",
                (token, time.time()),
            ).fetchone()
        return dict(row) if row else None

    def delete_session(self, token: str) -> None:
        with self.connect() as con:
            con.execute("DELETE FROM sessions WHERE token=?", (token,))