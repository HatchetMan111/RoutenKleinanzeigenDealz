"""Konfiguration – alles über Umgebungsvariablen, damit der systemd-Service
und die Tests dieselbe Datei lesen können.

Der Installer schreibt eine `.env` nach /opt/routendealz/.env; systemd lädt sie
über EnvironmentFile. Werte mit Default sind optional.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, "").strip() or default)
    except ValueError:
        return default


def _float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, "").strip() or default)
    except ValueError:
        return default


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


@dataclass
class Config:
    # ── Server ──────────────────────────────────────────────────────────────
    host: str = field(default_factory=lambda: os.environ.get("ROUTENDEALZ_HOST", "0.0.0.0"))
    port: int = field(default_factory=lambda: _int("ROUTENDEALZ_PORT", 8787))
    db_path: str = field(
        default_factory=lambda: os.environ.get(
            "ROUTENDEALZ_DB", "/opt/routendealz/data/routendealz.db"
        )
    )
    web_dist: str = field(
        default_factory=lambda: os.environ.get(
            "ROUTENDEALZ_WEB", "/opt/routendealz/web/dist"
        )
    )
    data_dir: str = field(
        default_factory=lambda: os.environ.get("ROUTENDEALZ_DATA", "/opt/routendealz/data")
    )

    # ── Kleinanzeigen ───────────────────────────────────────────────────────
    # Höflicher Abstand zwischen zwei Abrufen; routedealz drosselt sich selbst
    # (siehe `gedrosselt` in der API), wir machen das genauso.
    ka_min_interval: float = field(default_factory=lambda: _float("ROUTENDEALZ_KA_INTERVAL", 1.3))
    ka_timeout: float = field(default_factory=lambda: _float("ROUTENDEALZ_KA_TIMEOUT", 20.0))
    ka_radius_km: int = field(default_factory=lambda: _int("ROUTENDEALZ_KA_RADIUS", 10))
    ka_max_pages: int = field(default_factory=lambda: _int("ROUTENDEALZ_KA_PAGES", 2))
    ka_user_agent: str = field(
        default_factory=lambda: os.environ.get(
            "ROUTENDEALZ_KA_UA",
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
    )
    # Treffer pro Seite, die als "voll" gelten (Kleinanzeigen liefert ~26).
    ka_page_full: int = field(default_factory=lambda: _int("ROUTENDEALZ_KA_PAGE_FULL", 20))
    # Obergrenze für den genauen Umweg (Detailseite je Treffer, ~1,3 s Abstand)
    exact_max: int = field(default_factory=lambda: _int("ROUTENDEALZ_EXACT_MAX", 120))

    # ── Geocoding ───────────────────────────────────────────────────────────
    nominatim_url: str = field(
        default_factory=lambda: os.environ.get(
            "ROUTENDEALZ_NOMINATIM", "https://nominatim.openstreetmap.org"
        )
    )
    geocode_ua: str = field(
        default_factory=lambda: os.environ.get(
            "ROUTENDEALZ_GEO_UA", "RoutenDealz/1.0 (lokaler Selbsthost; +http://localhost)"
        )
    )

    # ── Routing ─────────────────────────────────────────────────────────────
    osrm_url: str = field(
        default_factory=lambda: os.environ.get(
            "ROUTENDEALZ_OSRM", "https://router.project-osrm.org"
        )
    )
    # Abtastabstand der Route: alle N Kilometer wird eine PLZ gesucht.
    sample_km: float = field(default_factory=lambda: _float("ROUTENDEALZ_SAMPLE_KM", 12.0))
    max_plz: int = field(default_factory=lambda: _int("ROUTENDEALZ_MAX_PLZ", 60))

    # ── Cache & Jobs ────────────────────────────────────────────────────────
    cache_ttl_min: int = field(default_factory=lambda: _int("ROUTENDEALZ_CACHE_TTL", 45))
    job_timeout_min: int = field(default_factory=lambda: _int("ROUTENDEALZ_JOB_TIMEOUT", 20))

    # ── Gespeicherte Suchen / Benachrichtigungen ────────────────────────────
    notify_interval_min: int = field(
        default_factory=lambda: _int("ROUTENDEALZ_NOTIFY_INTERVAL", 20)
    )
    notify_webhook: str = field(default_factory=lambda: os.environ.get("ROUTENDEALZ_WEBHOOK", ""))
    notify_webhook_token: str = field(
        default_factory=lambda: os.environ.get("ROUTENDEALZ_WEBHOOK_TOKEN", "")
    )

    # ── Telegram ────────────────────────────────────────────────────────────
    # Können in der Oberfläche (Einstellungen) hinterlegt werden; die Env-Werte
    # dienen nur als Startwerte beim ersten Boot.
    telegram_token: str = field(
        default_factory=lambda: os.environ.get("ROUTENDEALZ_TELEGRAM_TOKEN", "")
    )
    telegram_chat: str = field(
        default_factory=lambda: os.environ.get("ROUTENDEALZ_TELEGRAM_CHAT", "")
    )
    # Absolute Basis-URL für Links in Benachrichtigungen (ohne trailing slash)
    base_url: str = field(default_factory=lambda: os.environ.get("ROUTENDEALZ_BASE_URL", ""))

    # ── Accounts ────────────────────────────────────────────────────────────
    # Ohne Registrierung bleibt die App im "Haushalt"-Modus: alles lokal, keine
    # Logins. Wer Konten will (gespeicherte Suchen pro Nutzer), setzt auf 1.
    allow_register: bool = field(
        default_factory=lambda: _bool("ROUTENDEALZ_ALLOW_REGISTER", True)
    )
    session_days: int = field(default_factory=lambda: _int("ROUTENDEALZ_SESSION_DAYS", 30))

    def ensure_dirs(self) -> None:
        os.makedirs(os.path.dirname(self.db_path) or ".", exist_ok=True)
        os.makedirs(self.data_dir, exist_ok=True)


def get_config() -> Config:
    return Config()