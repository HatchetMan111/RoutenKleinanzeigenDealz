# RoutenDealz 🚗

Schnäppchen entlang der eigenen Route finden – Start, Ziel und Suchbegriff eingeben, und
die App durchsucht die Postleitzahlen entlang der gesamten Strecke bei Kleinanzeigen.
Zu jedem Treffer zeigt sie den **echten Umweg in Minuten**: Route Start → Anzeige → Ziel
minus die ursprüngliche Fahrzeit. Kein Konto nötig, kein Abo, alles lokal im LXC.

Der Nachbau folgt dem Prinzip von [routedealz.de](https://routedealz.de) – mit dem
Unterschied, dass hier alles auf der eigenen Hardware läuft.

Repository: [HatchetMan111/RoutenKleinanzeigenDealz](https://github.com/HatchetMan111/RoutenKleinanzeigenDealz)

---

## Installation (Proxmox VE)

Als root auf dem Proxmox-Host:

```bash
bash -c "$(wget -qLO - https://raw.githubusercontent.com/HatchetMan111/RoutenKleinanzeigenDealz/main/install/routendealz.sh)"
```

Optionen (direkt hinter dem schließenden Anführungszeichen):

```bash
... " --id 260 --memory 2048 --cores 2 --storage local-lvm
... " --update      # Container aktualisieren (Frontend neu bauen, Service neu starten)
... " --status      # Zustand anzeigen
... " --uninstall   # Container löschen
... " --debug       # bash -x im Inner-Skript
```

Danach ist die Oberfläche unter `http://<container-ip>:8787` erreichbar.

Der Installer erstellt einen unprivilegierten Debian-LXC (2 Cores, 2 GB RAM, 8 GB Platte),
baut das React-Frontend, legt eine Python-vEnv an und richtet einen systemd-Service ein,
der API, Oberfläche und den Wächter für gespeicherte Suchen zusammen startet.

---

## So funktioniert es

1. **Route** – Start und Ziel werden geocodet (Nominatim), OSRM liefert die Grundroute
   inklusive Fahrzeit und Geometrie.
2. **Abtasten** – Alle 12 km (konfigurierbar) wird ein Punkt auf die Route gelegt und per
   Reverse-Geocoding die Postleitzahl bestimmt. Gededupt, in Fahrtrichtung, maximal 60 PLZ.
3. **Kleinanzeigen** – Pro PLZ wird die Trefferliste geholt (2 Seiten), mit 1,3 s Abstand
   zwischen den Anfragen. Ergebnisse werden 45 min zwischengespeichert.
4. **Umweg** – Nur für PLZ mit Treffern wird die Route Start → PLZ → Ziel gerechnet.
   Der Unterschied zur Grundroute ist der Umweg in Minuten – keine Luftlinie.
5. **Filter** – Alles über dem eingestellten Umweg (z. B. 20 Min.) wird ausgeblendet.
6. **Mehrfachsuche** – Für jeden Begriff wird pro PLZ eine Trefferliste geholt und
   zusammengeführt; gleiche Anzeigen tragen dann alle passenden Begriffe. Zwei Begriffe
   verdoppeln die Abfragen, daher bleibt die Drosselung bei 1,3 s pro Abruf.
7. **Nur verschenken** – Statt Suchbegriffen wird die Kategorie `c192` („Verschenken“)
   abgefragt. Die enthält Anzeigen aus allen Sachkategorien und liefert pro PLZ
   hunderte Treffer; gefiltert wird danach über Umweg und Preis (0 €).

### Wie routedealz.de das technisch macht

Die Seite ist ein React-Bundle (Vite) auf Vercel, dazu Supabase für Konto und Datenbank
 sowie zwei Edge Functions (`scrape-kleinanzeigen`, `scrape-kleinanzeigen-detail`), die die
Suche serverseitig bei Kleinanzeigen abfragen. Routing läuft über die öffentliche OSRM-
Instanz, Geocoding über Nominatim und Photon, die Karte über OSM-Kacheln. Die
Trefferliste ist serverseitig gerendert und enthält PLZ, Ort, Distanz, Titel, Preis und
Bild – genau das, was auch dieser Nachbau liest. Wichtig dabei: Die Suche braucht eine
interne `locationId` (PLZ → ID über `s-ort-empfehlungen.json`); ohne sie liefert
Kleinanzeigen Treffer aus ganz Deutschland.

---

## Features

- **Streckensuche** mit Umweg in Minuten, Ampel (≤ 5 / ≤ 15 / ≤ 30 Min.)
- **Genauer Umweg** über die exakte Position jeder Anzeige (Detailseite), nicht nur PLZ
- **Mehrere Suchbegriffe** gleichzeitig (bis zu 8, auch aus verschiedenen Kategorien):
  pro PLZ eine Abfrage je Begriff, gleiche Anzeigen werden zusammengeführt
- **Nur verschenken** als eigener Modus (gleichwertige Kachel neben der Begriffssuche):
  durchsucht die Kleinanzeigen-Kategorie „Verschenken" (c192) in **allen
  Sachkategorien** – Sofa, Fahrrad, Werkzeug, Möbel … ganz ohne Suchbegriff
- **Merkliste** mit Verfügbarkeits-Check: gespeicherte Deals behalten Preis und
  Umweg, gelöschte Anzeigen werden als „nicht mehr verfügbar“ markiert
- **Routen-Abgleich der Merkliste**: Start/Ziel eingeben und sehen, welche
  gemerkten Deals noch auf dem Weg liegen (Umweg neu berechnet)
- **Filter**: Preisspanne, nur verschenken, nur VB, Versand, mit Bild
- **Sortierung** nach Umweg, Streckenreihenfolge (km), Preis oder Distanz
- **Karte** mit Grundroute und einem Marker je Treffer (Leaflet, OSM)
- **Detailansicht** mit Beschreibung und Zustand (beim Öffnen nachgeladen)
- **Gespeicherte Suchen** mit Hintergrund-Wächter: neue Treffer landen als
  Benachrichtigung, optional als Webhook (ntfy, Telegram, n8n, …)
- **Telegram-Bot** mit eigenen Einstellungen: Token + Chat-ID im Web-UI hinterlegen,
  „Ermitteln“ holt die Chat-ID automatisch, „Test senden“ prüft die Verbindung
- **Keine Konten** – die App läuft bewusst im lokalen Haushalt-Modus ohne Login
- **PWA** (manifest + Service Worker), Hell/Dunkel-Umschalter, deutsche Oberfläche
- **JSON-API** unter `/api` (siehe unten)

---

## Konfiguration

Die Datei `/opt/routendealz/.env` wird vom systemd-Service geladen:

| Variable | Default | Bedeutung |
| --- | --- | --- |
| `ROUTENDEALZ_PORT` | `8787` | Port der Web-UI/API |
| `ROUTENDEALZ_KA_INTERVAL` | `1.3` | Sekunden Abstand zwischen Kleinanzeigen-Abrufen |
| `ROUTENDEALZ_KA_RADIUS` | `10` | Umkreis je PLZ in km |
| `ROUTENDEALZ_KA_PAGES` | `2` | Seiten pro PLZ |
| `ROUTENDEALZ_SAMPLE_KM` | `12` | Abtastabstand der Route in km |
| `ROUTENDEALZ_MAX_PLZ` | `60` | Obergrenze abgetasteter PLZ |
| `ROUTENDEALZ_CACHE_TTL` | `45` | Cache-Lebensdauer in Minuten |
| `ROUTENDEALZ_NOTIFY_INTERVAL` | `20` | Prüfintervall des Wächters in Minuten |
| `ROUTENDEALZ_WEBHOOK` | – | Webhook-URL für neue Treffer |
| `ROUTENDEALZ_WEBHOOK_TOKEN` | – | optionales Bearer-Token |
| `ROUTENDEALZ_TELEGRAM_TOKEN` | – | Startwert für den Bot-Token (UI überschreibt) |
| `ROUTENDEALZ_TELEGRAM_CHAT` | – | Startwert für die Chat-ID |
| `ROUTENDEALZ_BASE_URL` | – | Basis-URL für Links in Meldungen (Installer setzt die IP) |
| `ROUTENDEALZ_OSRM` | `router.project-osrm.org` | eigener OSRM-Dienst möglich |
| `ROUTENDEALZ_NOMINATIM` | `nominatim.openstreetmap.org` | eigene Nominatim-Instanz möglich |
| `ROUTENDEALZ_ALLOW_REGISTER` | `1` | Registrierung erlauben |

Nach Änderungen: `pct exec <id> -- systemctl restart routendealz`.

### Fehlerbehebung

- **`No module named routendealz`** – der Service braucht `PYTHONPATH=/opt/routendealz/src`
  (steht im Unit). Installer ab Version 2 setzt das automatisch; danach
  `pct exec <id> -- systemctl restart routendealz`.
- **API antwortet nicht** – `pct exec <id> -- journalctl -u routendealz -n 50 --no-pager`.
- **Container erneut einrichten** – Installer nochmal mit `--update` laufen lassen.

---

## API

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/health` | Status, Version, Nutzerzahl |
| `GET` | `/api/config` | wirksame Konfiguration |
| `GET` | `/api/autocomplete?q=` | Ortsvorschläge |
| `POST` | `/api/jobs` | Suche starten `{start, goal, queries:[...], mode:"query"\|"free", radiusKm, maxDetourMin, exactDetour}` |
| `GET` | `/api/jobs/<id>` | Job-Status, Fortschritt, Treffer |
| `GET` | `/api/jobs` | letzte Jobs |
| `GET` | `/api/detail?url=` | Beschreibung/Zustand einer Anzeige |
| `GET/POST/DELETE` | `/api/searches` | gespeicherte Suchen |
| `POST` | `/api/searches/<id>/run` | sofort prüfen |
| `GET` | `/api/notifications` | Meldungen |
| `GET/POST` | `/api/watchlist` | Merkliste lesen / Anzeige merken |
| `DELETE` | `/api/watchlist/<ad_id>` | Eintrag entfernen |
| `POST` | `/api/watchlist/check` | Verfügbarkeit + Preis prüfen |
| `POST` | `/api/watchlist/route` | Merkliste gegen Strecke abgleichen |
| `GET` | `/api/settings` | Telegram-Status (Token nur angedeutet) |
| `POST` | `/api/settings/telegram` | Token/Chat-ID/aktiv speichern |
| `POST` | `/api/settings/telegram/test` | Testnachricht senden |
| `GET` | `/api/settings/telegram/updates` | Chat-ID aus letzten Bot-Nachrichten |
| `POST` | `/api/auth/register`, `/login`, `/logout` | Konto (API-seitig optional, UI ohne Login) |

### Telegram einrichten

1. Bei [@BotFather](https://t.me/BotFather) „/newbot“ – Token kopieren.
2. Den Bot einmal anschreiben („/start“).
3. In der App **Einstellungen → Telegram-Bot**: Token einfügen, „Ermitteln“ (liest die
   Chat-ID aus `getUpdates`), aktiv schalten, „Test senden“.
4. Gespeicherte Suchen melden neue Treffer ab dann auch per Telegram.

---

## Entwicklung

```bash
# Backend (Port 8787)
ROUTENDEALZ_DB=/tmp/rd.db ROUTENDEALZ_WEB=web/dist PYTHONPATH=src python3 -m routendealz

# Frontend (Port 5173, proxied /api auf 8787)
cd web && npm install && npm run dev

# Tests
python3 -m pytest test -q
```

---

## Rechtlicher Hinweis

Die Abfrage erfolgt per HTTP gegen die öffentlich erreichbare Trefferliste von
Kleinanzeigen – mit niedriger Frequenz, eigenem Cache und ohne Umgehung technischer
Sperren. Das kann den Nutzungsbedingungen von Kleinanzeigen widersprechen; für den
privaten Eigenbedarf ist das Risiko gering, eine gewerbliche Nutzung sollte vorher
rechtlich geprüft werden. Die App greift bewusst nur auf öffentliche Anzeigen zu und
speichert keine Nutzerdaten der Plattform.

## Lizenz

MIT – siehe [LICENSE](LICENSE).