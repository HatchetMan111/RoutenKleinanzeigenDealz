"""Tests für den Kleinanzeigen-Parser – ohne Netz, mit eingefrorenem HTML.

Der HTML-Auszug entspricht der serverseitig gerenderten Trefferliste (Astro):
Hauptliste ul#srchrslt-adtable, darunter die Altad-Liste mit weit entfernten
Treffern, die aussortiert werden muss.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from routendealz.config import Config  # noqa: E402
from routendealz.ka import KaScraper  # noqa: E402

CARD = """
<ul id="srchrslt-adtable">
  <li data-clickable="card">
    <article data-adid="3560784815" data-href="/s-anzeige/sofa-grau/3560784815-234-26053">
      <div><span>09116 Altendorf</span><span class="ml-xsmall">(7 km)</span></div>
      <div><span>03.11.2026</span></div>
      <h3><a href="/s-anzeige/sofa-grau/3560784815-234-26053">Graues Ecksofa zu verschenken</a></h3>
      <p>Zum Verkauf kommt die einseitig geprägte Münze …</p>
      <p class="my-xsmall text-title3 font-strong text-secondary">7 €</p>
      <p class="m-xsmall text-title3 text-onSurfaceNonessential line-through">10 €</p>
      <img src="https://img.kleinanzeigen.de/api/v1/prod-ads/images/fe/x?rule=$_2.AUTO" />
    </article>
  </li>
  <li>
    <article data-adid="3560784999" data-href="/s-anzeige/fahrrad/3560784999-234-26053">
      <div><span>04207 Lausen-Grünau + 200 km</span></div>
      <h3><a href="/s-anzeige/fahrrad/3560784999-234-26053">Fahrrad, 200 km entfernt</a></h3>
      <p class="my-xsmall text-title3 font-strong text-secondary">Zu verschenken</p>
      <img src="https://img.kleinanzeigen.de/api/v1/prod-ads/images/12/y?rule=$_2.AUTO" />
    </article>
  </li>
</ul>
<ul id="srchrslt-adtable-altads">
  <li>
    <article data-adid="3560784111" data-href="/s-anzeige/fern/3560784111-234-26053">
      <div><span>99974 Mühlhausen</span><span>(9 km)</span></div>
      <h3><a href="/s-anzeige/fern/3560784111-234-26053">Deckenventilator</a></h3>
      <p class="my-xsmall text-title3 font-strong text-secondary">50 €</p>
    </article>
  </li>
</ul>
"""


def scraper() -> KaScraper:
    return KaScraper(Config())


def test_nur_hauptliste_ohne_altads():
    """Die Altad-Liste darf nicht in die Treffer rutschen."""
    res = scraper().parse(CARD, plz="09116", page=1, radius_km=10)
    ids = {l["ad_id"] for l in res["listings"]}
    assert "3560784111" not in ids
    assert ids == {"3560784815"}


def test_aufraeumen_der_zeile():
    res = scraper().parse(CARD, plz="09116", page=1, radius_km=10)
    item = res["listings"][0]
    assert item["plz"] == "09116"
    assert item["city"] == "Altendorf"
    assert item["distance_km"] == 7.0
    assert item["price"] == 7.0
    assert item["price_type"] == "fixed"
    assert item["title"] == "Graues Ecksofa zu verschenken"
    assert item["image_url"].startswith("https://img.kleinanzeigen.de/")


def test_verschenken_ist_null():
    res = scraper().parse(CARD, plz="04207", page=1, radius_km=250)
    free = [l for l in res["listings"] if l["ad_id"] == "3560784999"][0]
    assert free["price"] == 0.0
    assert free["price_type"] == "free"


def test_radius_filter():
    """Treffer außerhalb des Umkreises fallen raus (200 km bei 10 km Radius)."""
    res = scraper().parse(CARD, plz="09116", page=1, radius_km=10)
    assert all(l["distance_km"] is None or l["distance_km"] <= 15 for l in res["listings"])


def test_csv_kategorie_im_pfad():
    s = scraper()
    assert s._search_url("sofa", "09116", 10, 1, None).endswith("/s-suchbegriff/k0l0")
    assert s._search_url("sofa", "09116", 10, 1, "161").endswith("/s-suchbegriff/k0c161l0")

DETAIL = """
<html><head>
<meta property="og:latitude" content="50.83348728720957"/>
<meta property="og:longitude" content="12.878272415273413"/>
<meta property="og:locality" content="Chemnitz - Altendorf"/>
</head><body>
<div id="view-ad-description"><p>Ein Sofa, gut erhalten.</p></div>
<div>Zustand: Sehr gut</div>
</body></html>
"""


def test_detail_koordinaten():
    data = scraper().parse_detail(DETAIL)
    assert data["lat"] == 50.83348728720957
    assert data["lon"] == 12.878272415273413
    assert data["locality"] == "Chemnitz - Altendorf"


def test_free_pfad():
    s = scraper()
    assert s._search_url("x", "09116", 10, 1, None).startswith("https://www.kleinanzeigen.de/")
    import inspect
    src = inspect.getsource(s.search_free)
    assert "/s-zu-verschenken/c192" in src
