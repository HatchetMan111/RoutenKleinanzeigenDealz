// Karte: Grundroute (OSRM) plus ein Marker je Treffer, Farbe nach Umweg.

import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup, useMap } from 'react-leaflet'
import { priceLabel } from '../format.js'

function FitBounds({ points }) {
  const map = useMap()
  useEffect(() => {
    if (!points || points.length === 0) return
    map.fitBounds(points, { padding: [36, 36], maxZoom: 12 })
  }, [points, map])
  return null
}

const toneColor = (value) => {
  if (value == null) return '#a1a1aa'
  if (value <= 5) return '#c8f751'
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
    <div
      className="relative h-[300px] overflow-hidden rounded-2xl border sm:h-[360px] lg:h-[430px]"
      style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow)' }}
    >
      <MapContainer center={[52.52, 13.4]} zoom={7} className="h-full w-full" scrollWheelZoom={false}>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        />
        {route.length > 1 && (
          <>
            <Polyline positions={route} pathOptions={{ color: '#0a0e0b', weight: 7, opacity: 0.35 }} />
            <Polyline positions={route} pathOptions={{ color: '#c8f751', weight: 4 }} />
          </>
        )}
        {job && (
          <>
            <CircleMarker
              center={[job.startLat, job.startLon]}
              radius={7}
              pathOptions={{ color: '#0a0e0b', weight: 2, fillColor: '#c8f751', fillOpacity: 1 }}
            >
              <Popup>Start: {job.start}</Popup>
            </CircleMarker>
            <CircleMarker
              center={[job.goalLat, job.goalLon]}
              radius={7}
              pathOptions={{ color: '#0a0e0b', weight: 2, fillColor: '#fb7185', fillOpacity: 1 }}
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
              pathOptions={{
                color: '#0a0e0b',
                weight: 1.5,
                fillColor: toneColor(r.detour_min),
                fillOpacity: 0.95,
              }}
              eventHandlers={{ click: () => onSelect(r) }}
            >
              <Popup>
                <div className="text-xs">
                  <div className="font-semibold">{r.title}</div>
                  <div className="mt-0.5" style={{ color: 'var(--muted)' }}>
                    {priceLabel(r)} · {r.plz} {r.city}
                  </div>
                  <div className="mt-0.5">
                    Umweg: {r.detour_min == null ? '–' : `${Math.round(r.detour_min)} Min.`}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ),
        )}
        <FitBounds points={bounds} />
      </MapContainer>

      {!job && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
          <div
            className="rounded-xl border px-4 py-2 text-center text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--muted)' }}
          >
            Start, Ziel und Suchbegriff eingeben – die Route erscheint hier.
          </div>
        </div>
      )}

      {job && (job.status === 'running' || job.status === 'queued') && (
        <div
          className="absolute inset-x-2 bottom-2 rounded-xl border px-3 py-2 backdrop-blur"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--muted)' }}>
            <span className="truncate">
              PLZ {job.plzDone}/{job.plzTotal || '–'} · {job.query}
            </span>
            <span className="ml-2 shrink-0">{Math.round(job.progress)} %</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--surface-2)' }}>
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${job.progress}%`, background: 'var(--accent)' }}
            />
          </div>
        </div>
      )}

      {job?.status === 'done' && (
        <div
          className="absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate rounded-lg border px-2.5 py-1.5 text-[11px] backdrop-blur"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--muted)' }}
        >
          {job.start} → {job.goal} · {job.baseDistanceKm} km · {job.baseDurationMin} Min. Grundroute
        </div>
      )}
    </div>
  )
}