import { Activity, Cpu, Database, Satellite, ShieldAlert } from 'lucide-react';
import type {
  CommunityReport,
  IntegrationStatusItem,
  MlStatusResponse,
  SatelliteFeedResponse,
  WeatherSnapshot,
} from '../types/sovereign.ts';
import { formatTimestamp, threatLabel } from '../utils/geo.ts';

interface ShieldPulseProps {
  weather: WeatherSnapshot | null;
  satelliteFeed: SatelliteFeedResponse | null;
  reports: CommunityReport[];
  mlStatus: MlStatusResponse | null;
  integrations: IntegrationStatusItem[];
}

export function ShieldPulse({
  weather,
  satelliteFeed,
  reports,
  mlStatus,
  integrations,
}: ShieldPulseProps) {
  const verifiedReports = reports.filter((r) => r.status === 'verified').length;
  const pendingReports = reports.filter((r) => r.status === 'pending').length;
  const connectedCount = integrations.filter((i) => i.status === 'connected').length;
  const activeSatelliteObs =
    satelliteFeed?.observations.filter((o) => !o.isHistorical).length ?? 0;
  const historicalSatelliteObs =
    satelliteFeed?.observations.filter((o) => o.isHistorical).length ?? 0;
  const anyTrainedModel = mlStatus?.models.some((m) => m.status === 'trained') ?? false;

  const items = [
    {
      label: 'Current Environmental Observation',
      icon: Activity,
      value: weather
        ? `${weather.current.temperatureC.toFixed(1)}°C · ${weather.current.weatherLabel}`
        : 'Loading weather feed',
      detail: weather
        ? `Flood: ${threatLabel(weather.derivedIndicators.floodAdvisoryLevel)} · Wildfire: ${threatLabel(
            weather.derivedIndicators.wildfireAdvisoryLevel,
          )}`
        : 'Open-Meteo meteorological telemetry',
    },
    {
      label: 'Verified Community Incidents',
      icon: ShieldAlert,
      value: `${verifiedReports} verified`,
      detail: `${pendingReports} pending moderation`,
    },
    {
      label: 'Machine Learning Models',
      icon: Cpu,
      value: anyTrainedModel ? 'Trained Metrics Loaded' : 'Awaiting Training Data',
      detail: anyTrainedModel
        ? (mlStatus?.models ?? [])
            .filter((m) => m.status === 'trained')
            .map(
              (m) =>
                `${m.id === 'flood' ? 'Flood' : 'Fire'} F1 ${(m.metrics.f1Score ?? 0).toFixed(
                  3,
                )}`,
            )
            .join(' · ')
        : 'No trained model artifacts yet (rule advisories only)',
    },
    {
      label: 'Satellite Activity',
      icon: Satellite,
      value: satelliteFeed
        ? `${activeSatelliteObs} active · ${historicalSatelliteObs} historical`
        : 'Checking satellite feeds',
      detail: satelliteFeed?.firmsConfigured
        ? 'NASA FIRMS VIIRS + EONET'
        : 'NASA EONET active · FIRMS key not set',
    },
    {
      label: 'Data Connectivity & Last Update',
      icon: Database,
      value: `${connectedCount} of ${integrations.length} feeds connected`,
      detail: weather ? `Updated ${formatTimestamp(weather.fetchedAt)}` : 'Checking feeds',
    },
  ];

  return (
    <section className="rounded-lg border border-slate-800 bg-[#0d1526] p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Shield Pulse</h2>
          <p className="text-xs text-slate-400">
            Central summary of verified observations, satellite coverage, and system readiness.
          </p>
        </div>
        {weather && (
          <span className="font-mono-tabular text-xs text-slate-400">
            {weather.districtName} · {formatTimestamp(weather.observedAt)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="flex flex-col justify-between rounded-md border border-slate-800/80 bg-[#070d1a] p-3.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>{item.label}</span>
                <Icon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              </div>
              <div className="mt-2 font-mono-tabular text-sm font-medium text-slate-100">
                {item.value}
              </div>
              <div className="mt-1 text-xs text-slate-400">{item.detail}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
