"""Kleinanzeigen-Abfrage – rein per HTTP, ohne Browser.

Die Trefferliste ist serverseitig gerendert (Astro) und enthält pro Karte die
Postleitzahl, den Ort, die Distanz zum Suchmittelpunkt, Titel, Preis und Bild.
Damit lässt sich die Strecke PLZ für PLZ absuchen, ohne eine API zu bemühen,
die es nicht gibt.

Zwei Regeln, die der Nachbau von routedealz.de übernimmt:
  1. gedrosselt: mehr als ~1 Anfrage/sek. bringt Blockaden, also Abstand halten
     und bei 429/403 zurücknehmen (Faktor 2, bis 30 s).
  2. ausSpeicher: Ergebnisse pro (PLZ, Suchbegriff, Radius) 45 min cachen.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from typing import Any
from urllib.parse import quote_plus

import httpx
from bs4 import BeautifulSoup

from .config import Config

log = logging.getLogger("routendealz.ka")

BASE = "https://www.kleinanzeigen.de"
# Eigene Kategorie "Verschenken": alles, was in allen Sachkategorien
# kostenlos abgegeben wird – ohne Suchbegriff.
FREE_PATH = "/s-zu-verschenken/c192"
PLZ_RE = re.compile(r"^(\d{5})\s+(.+)$")
DATE_RE = re.compile(r"^\d{2}\.\d{2}\.\d{4}$")
PRICE_RE = re.compile(r"(-?\d[\d.,]*)\s*€")


class Gedrosselt(RuntimeError):
    """Kleinanzeigen bremst uns aus (429/403/Captcha)."""


class KaScraper:
    def __init__(self, cfg: Config) -> None:
        self.cfg = cfg
        self._client = httpx.AsyncClient(
            timeout=cfg.ka_timeout,
            follow_redirects=True,
            headers={
                "User-Agent": cfg.ka_user_agent,
                "Accept-Language": "de-DE,de;q=0.9",
                "Accept": "text/html,application/xhtml+xml",
            },
        )
        self._lock = asyncio.Lock()
        self._last = 0.0
        self._backoff = 0.0
        # PLZ/Ort → interne locationId (Kleinanzeigen sucht nur damit)
        self._loc: dict[str, str] = {}

    async def close(self) -> None:
        await self._client.aclose()

    async def _get(self, url: str, params: dict[str, Any], fresh: bool = False) -> str:
        text, _ = await self._fetch(url, params, fresh)
        return text

    async def _fetch(
        self, url: str, params: dict[str, Any], fresh: bool = False
    ) -> tuple[str, str]:
        async with self._lock:
            wait = max(self.cfg.ka_min_interval, self._backoff) - (time.time() - self._last)
            if wait > 0:
                await asyncio.sleep(wait)
            self._last = time.time()
        # Detailseiten: frischer Client ohne Cookies. Mit Cookies aus der
        # Trefferliste liefert Kleinanzeigen eine "development preview"-Fassung
        # ohne og-Koordinaten (und mit ~2 MB statt ~220 KB).
        client = self._client
        if fresh:
            client = httpx.AsyncClient(
                timeout=self.cfg.ka_timeout,
                follow_redirects=True,
                headers={
                    "User-Agent": self.cfg.ka_user_agent,
                    "Accept-Language": "de-DE,de;q=0.9",
                    "Accept": "text/html,application/xhtml+xml",
                },
            )
        try:
            res = await client.get(url, params=params)
        finally:
            if fresh:
                await client.aclose()
        if res.status_code in (301, 302):
            res = await self._client.get(str(res.url), params=params)
        if res.status_code in (403, 429, 503):
            self._backoff = min(30.0, max(self.cfg.ka_min_interval, self._backoff * 2) or 5.0)
            raise Gedrosselt(f"HTTP {res.status_code} bei {url}")
        if res.status_code >= 400:
            raise RuntimeError(f"HTTP {res.status_code} bei {url}")
        # Backoff langsam zurücknehmen, wenn es wieder läuft.
        self._backoff = max(0.0, self._backoff - 1.0)
        return res.text, str(res.url)

    def _search_url(self, query: str, plz: str, radius_km: int, page: int, category: str | None) -> str:
        # Pfad-Segment kodiert die Kategorie: k0[c<cat>]l0
        segment = "k0" + (f"c{category}" if category else "") + "l0"
        return f"{BASE}/s-suchbegriff/{segment}"

    async def location_id(self, plz_or_city: str) -> str | None:
        """PLZ oder Ortsname → interne locationId.

        Ohne diese ID ignoriert die Suche den Ort und liefert Treffer aus
        ganz Deutschland (bzw. aus dem IP-Umkreis).
        """
        key = plz_or_city.strip().lower()
        if key in self._loc:
            return self._loc[key]
        try:
            res = await self._client.get(
                f"{BASE}/s-ort-empfehlungen.json",
                params={"query": plz_or_city},
                # Der HTML-Accept-Header aus dem Client bringt das JSON-
                # Endpunkt zum 500er – hier bewusst überschreiben.
                headers={"Accept": "application/json"},
            )
            res.raise_for_status()
            data = res.json()
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("locationId für %s fehlgeschlagen: %s", plz_or_city, exc)
            return None
        best: str | None = None
        for raw_id, label in data.items():
            if raw_id == "_0":
                continue
            candidate = raw_id.lstrip("_")
            if label.strip().lower().startswith(key):
                best = candidate  # exakter Treffer (PLZ oder Stadtname)
                break
            if best is None:
                best = candidate
        if best:
            self._loc[key] = best
        return best

    async def search_free(
        self,
        plz: str,
        radius_km: int | None = None,
        page: int = 1,
        location_id: str | None = None,
    ) -> dict:
        """Nur Verschenk-Anzeigen (Kategorie 192), alle Sachkategorien."""
        radius = radius_km or self.cfg.ka_radius_km
        loc_id = location_id or await self.location_id(plz)
        params: dict[str, Any] = {"radius": radius, "page": page}
        if loc_id:
            params["locationId"] = loc_id
        else:
            params["locationName"] = plz
        html = await self._get(BASE + FREE_PATH, params)
        return self.parse(html, plz=plz, page=page, radius_km=radius)

    async def search(
        self,
        query: str,
        plz: str,
        radius_km: int | None = None,
        page: int = 1,
        category: str | None = None,
        location_id: str | None = None,
    ) -> dict:
        """Eine Seite Treffer für eine PLZ."""
        radius = radius_km or self.cfg.ka_radius_km
        loc_id = location_id or await self.location_id(plz)
        params: dict[str, Any] = {
            "keywords": query,
            "radius": radius,
            "page": page,
        }
        if loc_id:
            params["locationId"] = loc_id
        else:
            params["locationName"] = plz
        html = await self._get(self._search_url(query, plz, radius, page, category), params)
        return self.parse(html, plz=plz, page=page, radius_km=radius)

    def parse(self, html: str, plz: str = "", page: int = 1, radius_km: int | None = None) -> dict:
        soup = BeautifulSoup(html, "html.parser")
        # Nur die Hauptliste. Darunter liegt "Weitere Ergebnisse in anderen
        # Orten" (ul#srchrslt-adtable-altads) – das sind hunderte Kilometer
        # entfernte Treffer und für eine Streckensuche unbrauchbar.
        container = soup.select_one("ul#srchrslt-adtable") or soup
        listings: list[dict] = []
        for art in container.select("article[data-adid]"):
            ad_id = art.get("data-adid", "").strip()
            href = art.get("data-href") or ""
            if not ad_id or not href:
                continue
            url = href if href.startswith("http") else BASE + href
            title_el = art.select_one("h3 a") or art.select_one("h3")
            title = title_el.get_text(strip=True) if title_el else ""

            # PLZ + Ort + Distanz stehen in der ersten Zeile der Karte.
            item_plz, city, distance_km = plz, "", None
            for span in art.find_all("span"):
                txt = span.get_text(strip=True)
                # Aus "04207 Lausen-Grünau + 200 km" wird PLZ + Ort; die
                # Distanz steckt dann gleich mit im Text.
                m_dist = re.search(r"(\d+(?:[.,]\d+)?)\s*km", txt)
                if m_dist and distance_km is None:
                    distance_km = float(m_dist.group(1).replace(",", "."))
                txt = re.split(r"\s*\+\s*\d", txt)[0].strip()
                m = PLZ_RE.match(txt)
                if m:
                    item_plz, city = m.group(1), m.group(2).strip()
                    break
            if distance_km is None:
                for span in art.find_all("span"):
                    m_dist = re.search(r"(\d+(?:[.,]\d+)?)\s*km", span.get_text(strip=True))
                    if m_dist:
                        distance_km = float(m_dist.group(1).replace(",", "."))
                        break
            # Treffer außerhalb des gesuchten Umkreises gehören zur
            # Altad-Liste und werden hier hart aussortiert.
            if radius_km and distance_km is not None and distance_km > radius_km + 5:
                continue

            price, price_type = 0.0, "free"
            price_text = ""
            for p in art.find_all("p"):
                cls = " ".join(p.get("class") or [])
                txt = p.get_text(strip=True)
                if not txt:
                    continue
                if "line-through" in cls:
                    continue
                if "€" in txt or "verschenken" in txt.lower():
                    price_text = txt
                    if "verschenken" in txt.lower():
                        price, price_type = 0.0, "free"
                    else:
                        m = PRICE_RE.search(txt.replace(".", "").replace(",", "."))
                        if m:
                            price = float(m.group(1))
                        price_type = "vb" if "VB" in txt.upper() else "fixed"
                    break

            img = art.select_one("img")
            image_url = img.get("src") if img else None
            snippet_el = art.select_one("h3 + p")
            snippet = snippet_el.get_text(strip=True) if snippet_el else ""
            shipping = "Versand möglich" in art.get_text()

            listings.append(
                {
                    "ad_id": ad_id,
                    "title": title,
                    "url": url,
                    "price": price,
                    "price_type": price_type,
                    "price_text": price_text,
                    "image_url": image_url,
                    "plz": item_plz,
                    "city": city,
                    "distance_km": distance_km,
                    "description": snippet,
                    "shipping": shipping,
                    "page": page,
                }
            )
        return {
            "listings": listings,
            "page": page,
            "page_size": len(listings),
            "plz": plz,
        }

    async def detail(self, url: str) -> dict:
        """Detailseite: Beschreibung, Zustand, PLZ, Preis und Koordinaten.

        Gelöschte Anzeigen leiten auf /s-suchen.html um; das erkennen wir am
        fehlenden Produkt-Meta und markieren den Treffer als nicht verfügbar.
        """
        html, final_url = await self._fetch(url, {}, fresh=True)
        data = self.parse_detail(html)
        data["finalUrl"] = final_url
        data["available"] = (
            "/s-suchen" not in final_url and bool(data.get("title") or data.get("lat"))
        )
        return data

    def parse_detail(self, html: str) -> dict:
        soup = BeautifulSoup(html, "html.parser")

        desc_html, desc_text = "", ""
        box = soup.select_one("#view-ad-description") or soup.select_one(
            "[data-testid='ad-description']"
        )
        if box:
            desc_html = str(box)
            desc_text = box.get_text("\n", strip=True)
        if not desc_text:
            meta = soup.select_one("meta[name='description']")
            desc_text = meta.get("content", "") if meta else ""

        condition = ""
        for el in soup.find_all(string=re.compile(r"^Zustand$", re.I)):
            parent = el.find_parent()
            if parent:
                nxt = parent.find_next(string=True)
                if nxt and nxt.strip() and nxt.strip().lower() != "zustand":
                    condition = nxt.strip()
                    break

        item_plz = ""
        m = re.search(r"\b(\d{5})\s+[A-ZÄÖÜ]", soup.get_text(" "))
        if m:
            item_plz = m.group(1)

        # Die Detailseite nennt die genaue Position (og-Meta) – deutlich genauer
        # als die PLZ-Centroid-Koordinate für den Umweg.
        def meta(prop: str) -> str:
            el = soup.select_one(f"meta[property='{prop}']")
            return (el.get("content") or "").strip() if el else ""

        price_el = soup.select_one("[itemprop='price']")
        price = None
        if price_el is not None:
            try:
                price = float(price_el.get("content") or "0")
            except ValueError:
                price = None

        lat = lon = None
        try:
            lat = float(meta("og:latitude")) or None
            lon = float(meta("og:longitude")) or None
        except ValueError:
            lat = lon = None

        return {
            "descriptionHtml": desc_html,
            "descriptionText": desc_text,
            "condition": condition,
            "plz": item_plz,
            "locality": meta("og:locality"),
            "title": meta("og:title"),
            "lat": lat,
            "lon": lon,
            "price": price,
        }


def cache_key(query: str, plz: str, radius: int, category: str | None) -> str:
    return f"ka:{query.strip().lower()}|{plz}|{radius}|{category or ''}"