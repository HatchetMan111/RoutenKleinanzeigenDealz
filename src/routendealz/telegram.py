"""Telegram-Benachrichtigungen über die Bot API.

Kein BotFather-Handaufwand nötig: Token und Chat-ID werden in der Oberfläche
hinterlegt und in der lokalen Datenbank (kv) gespeichert. Der Versand ist
rein ausgehend (POST an api.telegram.org), es werden keine Daten empfangen.
"""

from __future__ import annotations

import logging

import httpx

log = logging.getLogger("routendealz.telegram")

API = "https://api.telegram.org"
MAX_LEN = 3500  # Telegram erlaubt 4096 Zeichen pro Nachricht


class TelegramError(RuntimeError):
    pass


def mask(token: str) -> str:
    """Token für die Anzeige kaschieren: 123456789:AA…xy12"""
    if not token:
        return ""
    if ":" in token:
        head, _, tail = token.partition(":")
        return f"{head[:4]}…{tail[-4:]}" if len(tail) > 4 else f"{head[:4]}…:"
    return token[:4] + "…"


async def send(token: str, chat_id: str, text: str) -> None:
    """Eine Nachricht (ggf. auf mehrere aufgeteilt) an einen Chat senden."""
    token = (token or "").strip()
    chat_id = (chat_id or "").strip()
    if not token or not chat_id:
        raise TelegramError("Token oder Chat-ID fehlt")
    url = f"{API}/bot{token}/sendMessage"
    chunks = [text[i : i + MAX_LEN] for i in range(0, len(text), MAX_LEN)] or [""]
    async with httpx.AsyncClient(timeout=15.0) as client:
        for chunk in chunks:
            res = await client.post(url, json={"chat_id": chat_id, "text": chunk})
            if res.status_code >= 400:
                detail = res.text[:200]
                raise TelegramError(f"Telegram HTTP {res.status_code}: {detail}")
            data = res.json()
            if not data.get("ok"):
                raise TelegramError(f"Telegram: {data.get('description', 'unbekannter Fehler')}")


async def get_updates(token: str) -> list[dict]:
    """Letzte Updates – praktisch, um die eigene Chat-ID zu finden."""
    url = f"{API}/bot{(token or '').strip()}/getUpdates"
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(url, json={"limit": 5})
        res.raise_for_status()
        return res.json().get("result", [])