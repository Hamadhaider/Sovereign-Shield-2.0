import { useMemo, useState } from 'react';
import { Filter, Layers, Search } from 'lucide-react';
import type {
  CommunityReport,
  PakistanDistrict,
  SatelliteFeedResponse,
  StationsResponse,
  WeatherSnapshot,
} from '../types/sovereign.ts';
import { formatTimestamp } from '../utils/geo.ts';
import { ThreatMap } from './ThreatMap.tsx';

interface LiveThreatRadarProps {
  districts: PakistanDistrict[];
  selectedDistrict: PakistanDistrict;
  onSelectDistrict: (id: string) => void;
  weather: WeatherSnapshot | null;
  satelliteFeed: SatelliteFeedResponse | null;
  stationsData: StationsResponse | null;
  reports: CommunityReport[];
}

export function LiveThreatRadar({
  districts,
  selectedDistrict,
  onSelectDistrict,
  weather,
  satelliteFeed,
  stationsData,
  reports,
}: LiveThreatRadarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [hazardFilter, setHazardFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [showStations, setShowStations] = useState(true);
  const [showSatellite, setShowSatellite] = useState(true);
  const [showReports, setShowReports] = useState(true);

  const matchingDistricts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return districts;
    return districts.filter(
      (d) => d.name.toLowerCase().includes(q) || d.province.toLowerCase().includes(q),
    );
  }, [districts, searchQuery]);

  const filteredObservations = useMemo(() => {
    const all = satelliteFeed?.observations ?? [];
    return all.filter((obs) => {
      const hazardMatch =
        hazardFilter === 'all' ||
        obs.hazardType === hazardFilter ||
        (hazardFilter === 'wildfire' && obs.hazardType === 'thermal_anomaly');
      const severityMatch = severityFilter === 'all' || obs.severity === severityFilter;
      return hazardMatch && severityMatch;
    });
  }, [satelliteFeed, hazardFilter, severityFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Live Threat Map</h1>
          <p className="mt-1 text-sm text-slate-400">
            Monitor weather conditions, satellite observations, and police station locations across Pakistan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter district or province..."
              className="w-56 rounded-md border border-slate-700 bg-[#0d1526] py-1.5 pr-3 pl-9 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={selectedDistrict.id}
            onChange={(e) => onSelectDistrict(e.target.value)}
            aria-label="Select district"
            className="rounded-md border border-slate-700 bg-[#0d1526] px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {matchingDistricts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.province})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filter & Layer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#0d1526] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-slate-300">
            <Filter className="h-3.5 w-3.5 text-sky-400" />
            Filters
          </span>
          <select
            value={hazardFilter}
            onChange={(e) => setHazardFilter(e.target.value)}
            aria-label="Filter by hazard type"
            className="rounded border border-slate-700 bg-[#070d1a] px-2.5 py-1 text-xs text-slate-200"
          >
            <option value="all">All Hazard Types</option>
            <option value="wildfire">Wildfire & Thermal</option>
            <option value="flood">Flood Events</option>
            <option value="storm">Severe Storms</option>
          </select>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            aria-label="Filter by severity"
            className="rounded border border-slate-700 bg-[#070d1a] px-2.5 py-1 text-xs text-slate-200"
          >
            <option value="all">All Severities</option>
            <option value="high">High Severity</option>
            <option value="elevated">Elevated</option>
            <option value="low">Low / Historical</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-slate-300">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            Map Layers
          </span>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={showStations}
              onChange={(e) => setShowStations(e.target.checked)}
              className="accent-sky-500"
            />
            Police Stations
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={showSatellite}
              onChange={(e) => setShowSatellite(e.target.checked)}
              className="accent-amber-500"
            />
            NASA Satellite
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={showReports}
              onChange={(e) => setShowReports(e.target.checked)}
              className="accent-violet-400"
            />
            Community Reports
          </label>
        </div>
      </div>

      {/* Satellite Source Notice */}
      {satelliteFeed && !satelliteFeed.firmsConfigured && (
        <div className="rounded-md border border-amber-500/30 bg-[#0d1526] px-4 py-3 text-xs text-amber-200">
          {satelliteFeed.firmsStatusMessage}
        </div>
      )}

      {/* Map + Observation List */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <ThreatMap
            centerLat={selectedDistrict.lat}
            centerLon={selectedDistrict.lon}
            zoom={9}
            selectedDistrict={selectedDistrict}
            stations={stationsData?.stations ?? []}
            observations={filteredObservations}
            reports={reports}
            showStations={showStations}
            showObservations={showSatellite}
            showReports={showReports}
            heightClass="h-[540px]"
          />
        </div>

        <div className="space-y-4 lg:col-span-4">
          {/* Weather Box */}
          <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
            <h2 className="text-sm font-semibold text-slate-100">
              Current Conditions — {selectedDistrict.name}
            </h2>
            {weather ? (
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400">Temperature</span>
                  <div className="font-mono-tabular text-base font-semibold text-slate-100">
                    {weather.current.temperatureC.toFixed(1)}°C
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Wind Speed</span>
                  <div className="font-mono-tabular text-base font-semibold text-slate-100">
                    {weather.current.windSpeedKmh.toFixed(1)} km/h
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Precipitation</span>
                  <div className="font-mono-tabular text-base font-semibold text-slate-100">
                    {weather.current.precipitationMm.toFixed(1)} mm
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Humidity</span>
                  <div className="font-mono-tabular text-base font-semibold text-slate-100">
                    {weather.current.humidityPct}%
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-400">Loading current conditions...</p>
            )}
          </div>

          {/* Observations Feed */}
          <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Satellite Observations ({filteredObservations.length})
              </h2>
              <span className="text-xs text-slate-400">Verified Timestamps</span>
            </div>

            <div className="mt-3 max-h-[340px] divide-y divide-slate-800/80 overflow-y-auto pr-1">
              {filteredObservations.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  No satellite observations match the selected filters in Pakistan.
                </p>
              ) : (
                filteredObservations.map((obs) => (
                  <div key={obs.id} className="py-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-slate-200">{obs.title}</span>
                      <span
                        className={`shrink-0 font-medium ${
                          obs.severity === 'high'
                            ? 'text-red-400'
                            : obs.severity === 'elevated'
                              ? 'text-amber-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {obs.severity}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-400">
                      {obs.isHistorical ? 'Historical Event' : 'Active Observation'} ·{' '}
                      {obs.source} ({obs.satelliteOrInstrument})
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-slate-500">
                      {formatTimestamp(obs.observedAt)} · {obs.lat.toFixed(3)}°N,{' '}
                      {obs.lon.toFixed(3)}°E
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
