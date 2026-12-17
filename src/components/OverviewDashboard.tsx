import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  MapPin,
  Radio,
  Shield,
} from 'lucide-react';
import type {
  CommunityReport,
  IntegrationStatusItem,
  MlStatusResponse,
  NavSection,
  PakistanDistrict,
  SatelliteFeedResponse,
  StationsResponse,
  WeatherSnapshot,
} from '../types/sovereign.ts';
import { formatTimestamp, threatColorClasses, threatLabel } from '../utils/geo.ts';
import { ThreatMap } from './ThreatMap.tsx';
import { ShieldPulse } from './ShieldPulse.tsx';

interface OverviewDashboardProps {
  district: PakistanDistrict;
  districtsCount: number;
  weather: WeatherSnapshot | null;
  weatherLoading: boolean;
  weatherError: string | null;
  satelliteFeed: SatelliteFeedResponse | null;
  stationsData: StationsResponse | null;
  reports: CommunityReport[];
  mlStatus: MlStatusResponse | null;
  integrations: IntegrationStatusItem[];
  onNavigate: (section: NavSection) => void;
}

export function OverviewDashboard({
  district,
  districtsCount,
  weather,
  weatherLoading,
  weatherError,
  satelliteFeed,
  stationsData,
  reports,
  mlStatus,
  integrations,
  onNavigate,
}: OverviewDashboardProps) {
  const [showTechDetails, setShowTechDetails] = useState(false);

  const activeThreatCount = weather
    ? [
        weather.derivedIndicators.floodAdvisoryLevel,
        weather.derivedIndicators.wildfireAdvisoryLevel,
        weather.derivedIndicators.heatAdvisoryLevel,
      ].filter((lvl) => lvl === 'elevated' || lvl === 'high').length
    : 0;

  const overallThreat =
    weather?.derivedIndicators.floodAdvisoryLevel === 'high' ||
    weather?.derivedIndicators.wildfireAdvisoryLevel === 'high' ||
    weather?.derivedIndicators.heatAdvisoryLevel === 'high'
      ? 'high'
      : activeThreatCount > 0
        ? 'elevated'
        : weather
          ? 'low'
          : 'unknown';

  const threatStyles = threatColorClasses(overallThreat);
  const obsCount = satelliteFeed?.observations.length ?? 0;
  const maxDailyPrecip = Math.max(
    1,
    ...(weather?.daily.map((d) => d.precipMm) ?? [1]),
  );

  return (
    <div className="space-y-6">
      {/* Top 5 Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Threat Level</span>
            <Radio className="h-4 w-4 text-sky-400" />
          </div>
          <div className={`mt-2 flex items-center gap-2 text-lg font-semibold ${threatStyles.text}`}>
            <span className={`h-2 w-2 rounded-full ${threatStyles.dot}`} />
            <span>{threatLabel(overallThreat)}</span>
          </div>
          <p className="mt-1 font-mono-tabular text-xs text-slate-400">
            {weather
              ? `${activeThreatCount} meteorological advisory active`
              : 'Fetching weather indicators'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Districts Monitored</span>
            <Compass className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-100">
            {districtsCount}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Viewing {district.name}, {district.province}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Police Stations</span>
            <Shield className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-100">
            {stationsData ? stationsData.totalCount : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {stationsData?.source === 'uploaded_dataset' || stationsData?.source === 'bundled_dataset'
              ? `${stationsData.districtsCovered} districts in dataset`
              : 'Live OpenStreetMap radius query'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Current Conditions</span>
            <CloudRain className="h-4 w-4 text-sky-400" />
          </div>
          {weatherLoading ? (
            <div className="mt-2 h-7 w-24 animate-pulse rounded bg-slate-800" />
          ) : weather ? (
            <>
              <div className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-100">
                {weather.current.temperatureC.toFixed(1)}°C
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {weather.current.weatherLabel} · {weather.current.humidityPct}% humidity
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs text-red-400">{weatherError || 'Unavailable'}</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Satellite Observations</span>
            <MapPin className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-100">
            {satelliteFeed ? obsCount : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {satelliteFeed?.firmsConfigured
              ? 'NASA FIRMS + EONET feed'
              : 'NASA EONET regional events'}
          </p>
        </div>
      </div>

      {/* Shield Pulse */}
      <ShieldPulse
        weather={weather}
        satelliteFeed={satelliteFeed}
        reports={reports}
        mlStatus={mlStatus}
        integrations={integrations}
      />

      {/* Main Map + Right Activity Column */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-3 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Regional Situation Map — {district.name}
              </h2>
              <p className="text-xs text-slate-400">
                Police stations, NASA satellite observations, and verified community reports.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('radar')}
              className="rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-sky-300 transition-colors hover:border-sky-500/50 hover:text-sky-200 whitespace-nowrap shrink-0"
            >
              Open Live Threat Map
            </button>
          </div>

          <ThreatMap
            centerLat={district.lat}
            centerLon={district.lon}
            zoom={10}
            selectedDistrict={district}
            stations={stationsData?.stations ?? []}
            observations={satelliteFeed?.observations ?? []}
            reports={reports}
            heightClass="h-[460px]"
          />
        </div>

        <div className="space-y-4 xl:col-span-4">
          {/* Weather Forecast 7-Day */}
          <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">7-Day Weather Forecast</h3>
              <span className="text-xs text-slate-400">Open-Meteo</span>
            </div>

            {weather ? (
              <div className="mt-3 space-y-2">
                {weather.daily.map((day) => {
                  const barWidth = Math.min(100, Math.round((day.precipMm / maxDailyPrecip) * 100));
                  return (
                    <div
                      key={day.date}
                      className="grid grid-cols-12 items-center gap-2 text-xs"
                    >
                      <span className="col-span-3 font-mono-tabular text-slate-400">
                        {day.date.slice(5)}
                      </span>
                      <span className="col-span-4 truncate text-slate-300" title={day.weatherLabel}>
                        {day.weatherLabel}
                      </span>
                      <div className="col-span-2 flex items-center gap-1">
                        <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800">
                          <div
                            className="h-full bg-sky-500"
                            style={{ width: `${day.precipMm > 0 ? Math.max(8, barWidth) : 0}%` }}
                          />
                        </div>
                      </div>
                      <span className="col-span-3 text-right font-mono-tabular text-slate-200">
                        {day.tempMaxC.toFixed(0)}° / {day.precipMm.toFixed(1)}mm
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">Loading 7-day forecast...</p>
            )}
          </div>

          {/* Recent Activity Feed */}
          <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Recent Intelligence Activity</h3>
              <button
                type="button"
                onClick={() => onNavigate('briefing')}
                className="text-xs font-medium text-sky-400 hover:text-sky-300"
              >
                Generate AI Briefing
              </button>
            </div>

            <div className="mt-3 divide-y divide-slate-800/80 text-xs">
              <div className="py-2.5">
                <div className="font-medium text-slate-200">Risk Explanation</div>
                <p className="mt-0.5 text-slate-400">
                  {weather
                    ? weather.derivedIndicators.summary
                    : 'Waiting for meteorological telemetry.'}
                </p>
              </div>

              <div className="py-2.5">
                <div className="font-medium text-slate-200">Latest Satellite Observations</div>
                {satelliteFeed && satelliteFeed.observations.length > 0 ? (
                  <p className="mt-0.5 text-slate-400">
                    {satelliteFeed.observations[0].title} ·{' '}
                    {formatTimestamp(satelliteFeed.observations[0].observedAt)}
                  </p>
                ) : (
                  <p className="mt-0.5 text-slate-400">
                    {satelliteFeed?.firmsStatusMessage || 'No recent anomalies reported.'}
                  </p>
                )}
              </div>

              <div className="py-2.5">
                <div className="font-medium text-slate-200">Community Hazard Reports</div>
                {reports.length > 0 ? (
                  <p className="mt-0.5 text-slate-400">
                    Latest: {reports[0].hazardType.replace('_', ' ')} in {reports[0].district} (
                    {reports[0].status})
                  </p>
                ) : (
                  <p className="mt-0.5 text-slate-400">
                    No community hazard reports submitted yet.
                  </p>
                )}
              </div>

              <div className="py-2.5">
                <div className="font-medium text-slate-200">ML Model Status</div>
                <p className="mt-0.5 text-slate-400">
                  {mlStatus?.models.some((m) => m.status === 'trained')
                    ? mlStatus.models
                        .filter((m) => m.status === 'trained')
                        .map(
                          (m) =>
                            `${m.name}: F1 ${(m.metrics.f1Score ?? 0).toFixed(3)} · Acc ${
                              m.metrics.accuracy !== null
                                ? `${(m.metrics.accuracy * 100).toFixed(1)}%`
                                : '—'
                            }`,
                        )
                        .join(' | ')
                    : 'Flood & wildfire models awaiting labeled training CSVs. Rule-based advisories shown.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Technical Details */}
      <div className="rounded-lg border border-slate-800 bg-[#0d1526]">
        <button
          type="button"
          onClick={() => setShowTechDetails((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-slate-300 hover:text-slate-100"
        >
          <span>Technical Telemetry & Elevation Metadata ({district.name})</span>
          {showTechDetails ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showTechDetails && weather && (
          <div className="grid grid-cols-2 gap-4 border-t border-slate-800 px-4 py-3 text-xs sm:grid-cols-4">
            <div>
              <div className="text-slate-400">Coordinates</div>
              <div className="mt-0.5 font-mono-tabular text-slate-200">
                {weather.lat.toFixed(4)}°N, {weather.lon.toFixed(4)}°E
              </div>
            </div>
            <div>
              <div className="text-slate-400">DEM Elevation</div>
              <div className="mt-0.5 font-mono-tabular text-slate-200">
                {weather.elevationMeters !== null ? `${weather.elevationMeters} m` : 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Surface Pressure & Gusts</div>
              <div className="mt-0.5 font-mono-tabular text-slate-200">
                {weather.current.surfacePressureHpa.toFixed(0)} hPa · {weather.current.windGustsKmh.toFixed(1)} km/h
              </div>
            </div>
            <div>
              <div className="text-slate-400">GloFAS River Discharge</div>
              <div className="mt-0.5 font-mono-tabular text-slate-200">
                {weather.riverDischarge.available && weather.riverDischarge.latestM3s !== null
                  ? `${weather.riverDischarge.latestM3s.toFixed(2)} m³/s`
                  : 'No river cell at centroid'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
