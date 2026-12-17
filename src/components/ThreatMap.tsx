import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type {
  CommunityReport,
  PakistanDistrict,
  PoliceStation,
  SatelliteObservation,
} from '../types/sovereign.ts';

interface ThreatMapProps {
  centerLat: number;
  centerLon: number;
  zoom?: number;
  selectedDistrict?: PakistanDistrict;
  stations?: PoliceStation[];
  observations?: SatelliteObservation[];
  reports?: CommunityReport[];
  routeCoords?: [number, number][];
  pinnedPoint?: { lat: number; lon: number; label?: string } | null;
  showStations?: boolean;
  showObservations?: boolean;
  showReports?: boolean;
  heightClass?: string;
  onMapClick?: (lat: number, lon: number) => void;
}

export function ThreatMap({
  centerLat,
  centerLon,
  zoom = 10,
  selectedDistrict,
  stations = [],
  observations = [],
  reports = [],
  routeCoords,
  pinnedPoint,
  showStations = true,
  showObservations = true,
  showReports = true,
  heightClass = 'h-[440px]',
  onMapClick,
}: ThreatMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const [tileMode, setTileMode] = useState<'dark' | 'street'>('dark');

  onMapClickRef.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLon],
      zoom,
      zoomControl: true,
    });

    const tile = L.tileLayer('/api/tiles/dark/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO &copy; Esri',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(
          Number(e.latlng.lat.toFixed(5)),
          Number(e.latlng.lng.toFixed(5)),
        );
      }
    });

    const resizeTimer = setTimeout(() => map.invalidateSize(), 150);
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(containerRef.current);

    mapRef.current = map;
    tileLayerRef.current = tile;
    layersRef.current = group;

    return () => {
      clearTimeout(resizeTimer);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const url =
      tileMode === 'dark'
        ? '/api/tiles/dark/{z}/{x}/{y}.png'
        : '/api/tiles/street/{z}/{x}/{y}.png';
    if (tileLayerRef.current) {
      tileLayerRef.current.setUrl(url);
    }
  }, [tileMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([centerLat, centerLon], zoom, { animate: true });
  }, [centerLat, centerLon, zoom]);

  useEffect(() => {
    const group = layersRef.current;
    if (!group) return;
    group.clearLayers();

    if (selectedDistrict) {
      L.circle([selectedDistrict.lat, selectedDistrict.lon], {
        radius: 12000,
        color: '#38bdf8',
        weight: 1.5,
        opacity: 0.7,
        fillColor: '#0ea5e9',
        fillOpacity: 0.08,
      })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4">
            <strong>${selectedDistrict.name}</strong><br/>
            <span>${selectedDistrict.province}</span><br/>
            <span style="color:#94a3b8">${selectedDistrict.lat.toFixed(4)}°N, ${selectedDistrict.lon.toFixed(4)}°E</span>
          </div>`,
        )
        .addTo(group);
    }

    if (showStations) {
      for (const st of stations.slice(0, 650)) {
        const sourceLabel =
          st.source === 'bundled_dataset'
            ? 'National Police Dataset'
            : st.source === 'uploaded_dataset'
              ? 'Uploaded Dataset'
              : 'OpenStreetMap';
        L.circleMarker([st.lat, st.lon], {
          radius: 5,
          color: '#38bdf8',
          weight: 1.5,
          fillColor: '#0284c7',
          fillOpacity: 0.85,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:185px">
              <strong style="color:#e2e8f0">${st.name}</strong><br/>
              <span style="color:#94a3b8">District: ${st.district}</span><br/>
              ${st.contactNumber ? `<span style="color:#cbd5e1">Phone: ${st.contactNumber}</span><br/>` : ''}
              ${st.emailAddress ? `<span style="color:#94a3b8">${st.emailAddress}</span><br/>` : ''}
              <span style="color:#94a3b8">Source: ${sourceLabel}</span><br/>
              <span style="color:#64748b">${st.lat.toFixed(4)}°N, ${st.lon.toFixed(4)}°E</span>
            </div>`,
          )
          .addTo(group);
      }
    }

    if (showObservations) {
      for (const obs of observations) {
        const color =
          obs.severity === 'high'
            ? '#ef4444'
            : obs.severity === 'elevated'
              ? '#f59e0b'
              : '#94a3b8';

        L.circleMarker([obs.lat, obs.lon], {
          radius: obs.severity === 'high' ? 8 : 6,
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.55,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:190px">
              <strong style="color:#f8fafc">${obs.title}</strong><br/>
              <span style="color:${color}">${obs.isHistorical ? 'Historical Observation' : 'Active Observation'} · ${obs.severity}</span><br/>
              <span style="color:#94a3b8">Source: ${obs.source} (${obs.satelliteOrInstrument})</span><br/>
              <span style="color:#94a3b8">Observed: ${new Date(obs.observedAt).toLocaleString()}</span>
              ${obs.frpMw !== undefined ? `<br/><span style="color:#94a3b8">FRP: ${obs.frpMw} MW</span>` : ''}
            </div>`,
          )
          .addTo(group);
      }
    }

    if (showReports) {
      for (const rep of reports) {
        const color =
          rep.status === 'verified'
            ? '#f59e0b'
            : rep.status === 'flagged'
              ? '#ef4444'
              : '#a78bfa';

        L.circleMarker([rep.lat, rep.lon], {
          radius: 6,
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.75,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:180px">
              <strong>Community Report: ${rep.hazardType.replace('_', ' ')}</strong><br/>
              <span>District: ${rep.district} · Status: ${rep.status}</span><br/>
              <span style="color:#cbd5e1">${rep.description}</span>
            </div>`,
          )
          .addTo(group);
      }
    }

    if (routeCoords && routeCoords.length > 1) {
      L.polyline(routeCoords, {
        color: '#38bdf8',
        weight: 3,
        opacity: 0.9,
        dashArray: '6 4',
      }).addTo(group);
    }

    if (pinnedPoint) {
      L.circleMarker([pinnedPoint.lat, pinnedPoint.lon], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#0ea5e9',
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-size:12px"><strong>${pinnedPoint.label || 'Selected Location'}</strong><br/>${pinnedPoint.lat.toFixed(4)}°N, ${pinnedPoint.lon.toFixed(4)}°E</div>`,
        )
        .addTo(group);
    }
  }, [
    selectedDistrict,
    stations,
    observations,
    reports,
    routeCoords,
    pinnedPoint,
    showStations,
    showObservations,
    showReports,
  ]);

  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-[#070d1a]">
      <div ref={containerRef} className={`w-full ${heightClass}`} />

      <div className="pointer-events-auto absolute top-3 right-3 z-[400] flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#0d1526]/95 p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setTileMode('dark')}
          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            tileMode === 'dark'
              ? 'bg-sky-500/20 text-sky-300'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Dark Map
        </button>
        <button
          type="button"
          onClick={() => setTileMode('street')}
          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            tileMode === 'street'
              ? 'bg-sky-500/20 text-sky-300'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Street Map
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 bg-[#0d1526] px-4 py-2 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            Police Stations ({stations.length})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Satellite Observations ({observations.length})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-violet-400" />
            Community Reports ({reports.length})
          </span>
        </div>
        {onMapClick && (
          <span className="text-slate-400">Click anywhere on map to inspect coordinates</span>
        )}
      </div>
    </div>
  );
}
