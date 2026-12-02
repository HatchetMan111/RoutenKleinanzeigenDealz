// Karte: Grundroute (OSRM) plus ein Marker je Treffer, Farbe nach Umweg.

import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup, useMap } from 'react-leaflet'
import { detourTone, priceLabel } from '../format.js'

function FitBounds({ points }) {
  const map = useMap()
  useEffect(() => {
    if (!points || points.length === 0) return
    map.fitBounds(points, { padding: [40, 40], maxZoom: 12 })
  }, [points, map])
  return null
}

const toneColor = (value) => {
  if (value == null) return '#a1a1aa'
  if (value <= 5) return '#c6f24e'
  if (value <= 15) return '#fbbf24'
  if (value <= 30) return '#fb923c'
  return '#fb7185'
}

export default function RouteMap({ job, results, onSelect }) {
  const route = job?.geometry || []
  const bounds = useMemo(() => {
    const pts = route.map(([lat, lon]) => [lat, lon])
    results.forEach((r) => r.lat != null && pts.push([r.lat, r.lon]))
    return pts
  }, [route, results])

  return (
    <div className="card relative h-[320px] overflow-hidden p-0 lg:h-[420px]">
      <MapContainer center={[52.52, 13.4]} zoom={7} className="h-full w-full" scrollWheelZoom={false}>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        />
        {route.length > 1 && <Polyline positions={route} pathOptions={{ color: '#c6f24e', weight: 4 }} />}
        {job && (
          <>
            <CircleMarker
              center={[job.startLat, job.startLon]}
              radius={7}
              pathOptions={{ color: '#c6f24e', fillColor: '#c6f24e', fillOpacity: 1 }}
            >
              <Popup>Start: {job.start}</Popup>
            </CircleMarker>
            <CircleMarker
              center={[job.goalLat, job.goalLon]}
              radius={7}
              pathOptions={{ color: '#fb7185', fillColor: '#fb7185', fillOpacity: 1 }}
            >
              <Popup>Ziel: {job.goal}</Popup>
            </CircleMarker>
          </>
        )}
        {results.map((r) =>
          r.lat == null ? null : (
            <CircleMarker
              key={r.id}
              center={[r.lat, r.lon]}
              radius={6}
              pathOptions={{ color: toneColor(r.detour_min), fillColor: toneColor(r.detour_min), fillOpacity: 0.9 }}
              eventHandlers={{ click: () => onSelect(r) }}
            >
              <Popup>
                <div className="text-xs">
                  <div className="font-semibold">{r.title}</div>
                  <div className="mt-0.5 text-zinc-400">
                    {priceLabel(r)} · {r.plz} {r.city}
                  </div>
                  <div className="mt-0.5">Umweg: {r.detour_min == null ? '–' : `${Math.round(r.detour_min)} Min.`}</div>
                </div>
              </Popup>
            </CircleMarker>
          ),
        )}
        <FitBounds points={bounds} />
      </MapContainer>

      {!job && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="rounded-xl bg-ink-950/70 px-4 py-2 text-sm text-zinc-300">
            Start, Ziel und Suchbegriff eingeben – die Route erscheint hier.
          </div>
        </div>
      )}
      {job && (job.status === 'running' || job.status === 'queued') && (
        <div className="absolute bottom-3 left-3 right-3 rounded-xl bg-ink-950/85 px-3 py-2">
          <div className="flex items-center justify-between text-xs text-zinc-300">
            <span>
              PLZ {job.plzDone}/{job.plzTotal || '–'} · {job.query}
            </span>
            <span>{Math.round(job.progress)} %</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-lime-400 transition-all" style={{ width: `${job.progress}%` }} />
          </div>
        </div>
      )}
      {job?.status === 'done' && (
        <div className="absolute left-3 top-3 rounded-lg bg-ink-950/80 px-3 py-1.5 text-xs text-zinc-300">
          {job.start} → {job.goal} · {job.baseDistanceKm} km · {job.baseDurationMin} Min. Grundroute
        </div>
      )}
    </div>
  )
}