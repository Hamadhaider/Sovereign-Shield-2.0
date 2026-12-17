import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  FileText,
  Map as MapIcon,
  Menu,
  MessageSquareWarning,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  X,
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
} from './types/sovereign.ts';
import { api } from './services/api.ts';
import { formatTimestamp } from './utils/geo.ts';
import { OverviewDashboard } from './components/OverviewDashboard.tsx';
import { LiveThreatRadar } from './components/LiveThreatRadar.tsx';
import { RiskSimulator } from './components/RiskSimulator.tsx';
import { EmergencyIntelligence } from './components/EmergencyIntelligence.tsx';
import { AiBriefing } from './components/AiBriefing.tsx';
import { HistoricalTimeline } from './components/HistoricalTimeline.tsx';
import { CommunityReports } from './components/CommunityReports.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof Activity }[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'radar', label: 'Live Threat Map', icon: MapIcon },
  { id: 'simulator', label: 'Risk Simulator', icon: Sliders },
  { id: 'infrastructure', label: 'Emergency Intelligence', icon: Shield },
  { id: 'briefing', label: 'AI Briefing', icon: FileText },
  { id: 'timeline', label: 'Historical Timeline', icon: Clock },
  { id: 'reports', label: 'Community Reports', icon: MessageSquareWarning },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [districts, setDistricts] = useState<PakistanDistrict[]>([]);
  const [selectedDistrictId, setSelectedDistrictId] = useState('islamabad');
  const [locationQuery, setLocationQuery] = useState('');

  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [satelliteFeed, setSatelliteFeed] = useState<SatelliteFeedResponse | null>(null);
  const [stationsData, setStationsData] = useState<StationsResponse | null>(null);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [mlStatus, setMlStatus] = useState<MlStatusResponse | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusItem[]>([]);
  const [nowClock, setNowClock] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNowClock(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const loadDistrictList = useCallback(async () => {
    try {
      const res = await api.getDistricts();
      setDistricts(res.districts);
    } catch {
      // ignore
    }
  }, []);

  const loadDistrictTelemetry = useCallback(async (districtId: string) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const [wRes, stRes] = await Promise.all([
        api.getWeather(districtId),
        api.getStations(districtId),
      ]);
      setWeather(wRes);
      setStationsData(stRes);
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Unable to load weather feed.');
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const loadGlobalFeeds = useCallback(async () => {
    const [sat, rep, ml, integ] = await Promise.allSettled([
      api.getSatellite(),
      api.getReports(),
      api.getMlStatus(),
      api.getIntegrations(),
    ]);
    if (sat.status === 'fulfilled') setSatelliteFeed(sat.value);
    if (rep.status === 'fulfilled') setReports(rep.value.reports);
    if (ml.status === 'fulfilled') setMlStatus(ml.value);
    if (integ.status === 'fulfilled') setIntegrations(integ.value.integrations);
  }, []);

  useEffect(() => {
    loadDistrictList();
    loadGlobalFeeds();
  }, [loadDistrictList, loadGlobalFeeds]);

  useEffect(() => {
    loadDistrictTelemetry(selectedDistrictId);
  }, [selectedDistrictId, loadDistrictTelemetry]);

  const selectedDistrict: PakistanDistrict = useMemo(() => {
    return (
      districts.find((d) => d.id === selectedDistrictId) ?? {
        id: 'islamabad',
        name: 'Islamabad',
        province: 'Islamabad Capital Territory',
        lat: 33.6844,
        lon: 73.0479,
        regionType: 'urban',
      }
    );
  }, [districts, selectedDistrictId]);

  const filteredDistrictOptions = useMemo(() => {
    const q = locationQuery.trim().toLowerCase();
    if (!q) return districts;
    return districts.filter(
      (d) => d.name.toLowerCase().includes(q) || d.province.toLowerCase().includes(q),
    );
  }, [districts, locationQuery]);

  const handleRefreshAll = () => {
    loadDistrictTelemetry(selectedDistrictId);
    loadGlobalFeeds();
  };

  return (
    <div className="flex min-h-screen bg-[#070d1a] text-slate-100">
      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-slate-800/90 bg-[#0a1120] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-800/80 px-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-sky-400" />
            <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
              Sovereign-Shield
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="text-slate-400 hover:text-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-4 text-xs text-slate-400">
          <div>Pakistan National Coverage</div>
          <div className="mt-0.5 text-slate-500">
            {districts.length} districts configured
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Bar */}
        <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/90 bg-[#070d1a]/95 px-4 py-3 backdrop-blur-sm lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md border border-slate-700 p-1.5 text-slate-300 hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div>
              <div className="text-sm font-semibold text-slate-100">
                {selectedDistrict.name}, {selectedDistrict.province}
              </div>
              <div className="font-mono-tabular text-xs text-slate-400">
                {nowClock.toLocaleString('en-PK', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}{' '}
                · {weather ? `Data refreshed ${formatTimestamp(weather.fetchedAt)}` : 'Refreshing data'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={locationQuery}
                onChange={(e) => setLocationQuery(e.target.value)}
                placeholder="Search location..."
                className="w-40 rounded-md border border-slate-700 bg-[#0d1526] py-1.5 pr-2.5 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none sm:w-48"
              />
            </div>

            <select
              value={selectedDistrictId}
              onChange={(e) => setSelectedDistrictId(e.target.value)}
              aria-label="Active district selector"
              className="rounded-md border border-slate-700 bg-[#0d1526] px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {filteredDistrictOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleRefreshAll}
              className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-sky-300 transition-colors hover:border-sky-500/50 hover:text-sky-200 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        {/* Active Section Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          {activeNav === 'overview' && (
            <OverviewDashboard
              district={selectedDistrict}
              districtsCount={districts.length}
              weather={weather}
              weatherLoading={weatherLoading}
              weatherError={weatherError}
              satelliteFeed={satelliteFeed}
              stationsData={stationsData}
              reports={reports}
              mlStatus={mlStatus}
              integrations={integrations}
              onNavigate={setActiveNav}
            />
          )}

          {activeNav === 'radar' && (
            <LiveThreatRadar
              districts={districts}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrictId}
              weather={weather}
              satelliteFeed={satelliteFeed}
              stationsData={stationsData}
              reports={reports}
            />
          )}

          {activeNav === 'simulator' && (
            <RiskSimulator
              districts={districts}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrictId}
              weather={weather}
              mlStatus={mlStatus}
            />
          )}

          {activeNav === 'infrastructure' && (
            <EmergencyIntelligence
              districts={districts}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrictId}
              stationsData={stationsData}
              onStationsUpdated={() => {
                loadDistrictTelemetry(selectedDistrictId);
                loadGlobalFeeds();
              }}
            />
          )}

          {activeNav === 'briefing' && (
            <AiBriefing
              districts={districts}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrictId}
            />
          )}

          {activeNav === 'timeline' && (
            <HistoricalTimeline
              districts={districts}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrictId}
              satelliteFeed={satelliteFeed}
            />
          )}

          {activeNav === 'reports' && (
            <CommunityReports
              districts={districts}
              selectedDistrict={selectedDistrict}
              reports={reports}
              onReportsChanged={loadGlobalFeeds}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsPanel
              integrations={integrations}
              mlStatus={mlStatus}
              onRefreshAll={handleRefreshAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}
