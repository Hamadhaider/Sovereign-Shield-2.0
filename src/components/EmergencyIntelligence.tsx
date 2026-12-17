import { useEffect, useMemo, useState } from 'react';
import { Navigation, Search, Upload } from 'lucide-react';
import type {
  PakistanDistrict,
  StationsResponse,
} from '../types/sovereign.ts';
import { findNearestThreeStations, haversineKm } from '../utils/geo.ts';
import { api } from '../services/api.ts';
import { ThreatMap } from './ThreatMap.tsx';

interface EmergencyIntelligenceProps {
  districts: PakistanDistrict[];
  selectedDistrict: PakistanDistrict;
  onSelectDistrict: (id: string) => void;
  stationsData: StationsResponse | null;
  onStationsUpdated: () => void;
}

export function EmergencyIntelligence({
  districts,
  selectedDistrict,
  onSelectDistrict,
  stationsData,
  onStationsUpdated,
}: EmergencyIntelligenceProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [probePoint, setProbePoint] = useState<{ lat: number; lon: number }>({
    lat: selectedDistrict.lat,
    lon: selectedDistrict.lon,
  });
  const [routeCoords, setRouteCoords] = useState<[number, number][] | undefined>(undefined);
  const [routeInfo, setRouteInfo] = useState<{
    stationName: string;
    distanceKm: number;
    durationMin: number;
  } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const stations = stationsData?.stations ?? [];

  const uniqueDistricts = useMemo(() => {
    const set = new Set(stations.map((s) => s.district));
    return Array.from(set).sort();
  }, [stations]);

  const filteredStations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return stations.filter((st) => {
      const dMatch = districtFilter === 'all' || st.district === districtFilter;
      const qMatch =
        !q ||
        st.name.toLowerCase().includes(q) ||
        st.district.toLowerCase().includes(q) ||
        st.province.toLowerCase().includes(q);
      return dMatch && qMatch;
    });
  }, [stations, searchTerm, districtFilter]);

  useEffect(() => {
    setProbePoint({ lat: selectedDistrict.lat, lon: selectedDistrict.lon });
    setRouteCoords(undefined);
    setRouteInfo(null);
  }, [selectedDistrict.id, selectedDistrict.lat, selectedDistrict.lon]);

  const nearestThree = useMemo(
    () => findNearestThreeStations(stations, probePoint.lat, probePoint.lon),
    [stations, probePoint],
  );

  const districtCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const st of stations) {
      counts.set(st.district, (counts.get(st.district) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [stations]);

  const coverageGaps = useMemo(() => {
    if (stations.length === 0 || districts.length === 0) return [];
    return districts
      .map((d) => {
        let minKm = Infinity;
        for (const st of stations) {
          const km = haversineKm(d.lat, d.lon, st.lat, st.lon);
          if (km < minKm) minKm = km;
        }
        return {
          district: d.name,
          province: d.province,
          nearestKm: Number(minKm.toFixed(1)),
        };
      })
      .sort((a, b) => b.nearestKm - a.nearestKm)
      .slice(0, 6);
  }, [districts, stations]);

  const handleCalculateRoadRoute = async (stLat: number, stLon: number, stName: string) => {
    setRouteError(null);
    setRouteInfo(null);
    try {
      const res = await api.getStationRoute(probePoint.lat, probePoint.lon, stLat, stLon);
      setRouteCoords(res.geometry);
      setRouteInfo({
        stationName: stName,
        distanceKm: res.distanceKm,
        durationMin: res.durationMin,
      });
    } catch (err) {
      setRouteCoords(undefined);
      setRouteError(
        err instanceof Error
          ? err.message
          : 'Road route unavailable; straight-line geographic distance shown.',
      );
    }
  };

  const handleCsvUpload = async (file: File) => {
    setUploadStatus('Importing police station dataset...');
    try {
      const text = await file.text();
      const res = await api.importStationsCsv(text);
      setUploadStatus(
        `Imported ${res.importedCount} stations across ${res.districtsCovered} districts.`,
      );
      onStationsUpdated();
    } catch (err) {
      setUploadStatus(err instanceof Error ? err.message : 'Failed to import CSV');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Emergency Infrastructure Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Analyze police station coverage, compute nearest stations, and inspect road or straight-line distances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedDistrict.id}
            onChange={(e) => {
              const id = e.target.value;
              onSelectDistrict(id);
              const found = districts.find((d) => d.id === id);
              if (found) {
                setProbePoint({ lat: found.lat, lon: found.lon });
                setRouteCoords(undefined);
                setRouteInfo(null);
              }
            }}
            aria-label="Center map on district"
            className="rounded-md border border-slate-700 bg-[#0d1526] px-3 py-1.5 text-sm text-slate-100"
          >
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.province})
              </option>
            ))}
          </select>

          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-500/50 whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" />
            <span>Import 645-Station CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleCsvUpload(f);
              }}
            />
          </label>
        </div>
      </div>

      {stationsData?.notice && (
        <div className="rounded-md border border-slate-800 bg-[#0d1526] px-4 py-2.5 text-xs text-slate-300">
          {stationsData.notice}
        </div>
      )}

      {uploadStatus && (
        <div className="rounded-md border border-sky-500/30 bg-[#0d1526] px-4 py-2.5 text-xs text-sky-200">
          {uploadStatus}
        </div>
      )}

      {/* Map + Nearest 3 Stations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <ThreatMap
            centerLat={probePoint.lat}
            centerLon={probePoint.lon}
            zoom={11}
            selectedDistrict={selectedDistrict}
            stations={filteredStations}
            routeCoords={routeCoords}
            pinnedPoint={{
              lat: probePoint.lat,
              lon: probePoint.lon,
              label: 'Distance Analysis Point',
            }}
            showObservations={false}
            showReports={false}
            heightClass="h-[480px]"
            onMapClick={(lat, lon) => {
              setProbePoint({ lat, lon });
              setRouteCoords(undefined);
              setRouteInfo(null);
            }}
          />
        </div>

        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Nearest Three Police Stations</h2>
              <Navigation className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-1 font-mono-tabular text-xs text-slate-400">
              From {probePoint.lat.toFixed(4)}°N, {probePoint.lon.toFixed(4)}°E (click map to move)
            </p>

            <div className="mt-3 space-y-2.5">
              {nearestThree.length === 0 ? (
                <p className="py-4 text-xs text-slate-400">
                  No station records loaded for distance analysis.
                </p>
              ) : (
                nearestThree.map((item, idx) => (
                  <div
                    key={item.station.id}
                    className="rounded-md border border-slate-800 bg-[#070d1a] p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-slate-100">
                        {idx + 1}. {item.station.name}
                      </span>
                      <span className="font-mono-tabular text-sky-300 shrink-0">
                        {item.straightLineKm} km
                      </span>
                    </div>
                    <div className="mt-1 text-slate-400">
                      {item.station.district} · Straight-line geographic distance
                    </div>
                    {(item.station.contactNumber || item.station.emailAddress) && (
                      <div className="mt-1 font-mono-tabular text-[11px] text-slate-300">
                        {[item.station.contactNumber, item.station.emailAddress]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleCalculateRoadRoute(
                          item.station.lat,
                          item.station.lon,
                          item.station.name,
                        )
                      }
                      className="mt-2 text-xs font-medium text-sky-400 hover:text-sky-300"
                    >
                      Calculate Road Route (OSRM)
                    </button>
                  </div>
                ))
              )}
            </div>

            {routeInfo && (
              <div className="mt-3 rounded border border-sky-500/30 bg-[#070d1a] p-2.5 text-xs text-sky-200">
                Road route to {routeInfo.stationName}:{' '}
                <span className="font-mono-tabular font-semibold">
                  {routeInfo.distanceKm} km ({routeInfo.durationMin} min OSRM estimate)
                </span>
              </div>
            )}
            {routeError && <p className="mt-2 text-xs text-amber-400">{routeError}</p>}
          </div>

          {/* District Distribution */}
          <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
            <h2 className="text-sm font-semibold text-slate-100">
              District Station Distribution
            </h2>
            <div className="mt-3 space-y-2 text-xs">
              {districtCounts.length === 0 ? (
                <p className="text-slate-400">No distribution data loaded.</p>
              ) : (
                districtCounts.map(([dist, count]) => (
                  <div key={dist} className="flex items-center justify-between">
                    <span className="truncate text-slate-300">{dist}</span>
                    <span className="font-mono-tabular text-slate-200">{count}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Coverage Gap Analysis */}
      {coverageGaps.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Geographic Coverage Gap Analysis
            </h2>
            <span className="text-xs text-slate-400">
              Monitored districts furthest from listed stations (straight-line distance)
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {coverageGaps.map((gap) => (
              <div
                key={gap.district}
                className="flex items-center justify-between rounded border border-slate-800 bg-[#070d1a] px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-medium text-slate-200">{gap.district}</div>
                  <div className="text-slate-400">{gap.province}</div>
                </div>
                <span
                  className={`font-mono-tabular font-semibold ${
                    gap.nearestKm > 50 ? 'text-amber-400' : 'text-slate-200'
                  }`}
                >
                  {gap.nearestKm} km
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Searchable Station Directory Table */}
      <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Station Directory ({filteredStations.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search station name..."
                className="rounded border border-slate-700 bg-[#070d1a] py-1 pr-3 pl-8 text-xs text-slate-200 placeholder-slate-500"
              />
            </div>
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              aria-label="Filter stations by district"
              className="rounded border border-slate-700 bg-[#070d1a] px-2.5 py-1 text-xs text-slate-200"
            >
              <option value="all">All Loaded Districts</option>
              {uniqueDistricts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="max-h-72 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-4 font-medium">Station Name</th>
                <th className="py-2 pr-4 font-medium">District</th>
                <th className="py-2 pr-4 font-medium">Contact</th>
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 text-right font-medium">Coordinates</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredStations.slice(0, 200).map((st) => (
                <tr key={st.id} className="hover:bg-slate-800/30">
                  <td className="py-2 pr-4 font-medium text-slate-200">{st.name}</td>
                  <td className="py-2 pr-4 text-slate-300">{st.district}</td>
                  <td className="py-2 pr-4 font-mono-tabular text-slate-400">
                    {st.contactNumber || '—'}
                  </td>
                  <td className="py-2 pr-4 text-slate-400">{st.emailAddress || '—'}</td>
                  <td className="py-2 text-right font-mono-tabular text-slate-400">
                    {st.lat.toFixed(4)}, {st.lon.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
