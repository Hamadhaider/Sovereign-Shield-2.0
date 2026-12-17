import { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import type {
  Era5HistoryResponse,
  PakistanDistrict,
  SatelliteFeedResponse,
} from '../types/sovereign.ts';
import { api } from '../services/api.ts';
import { formatTimestamp } from '../utils/geo.ts';

interface HistoricalTimelineProps {
  districts: PakistanDistrict[];
  selectedDistrict: PakistanDistrict;
  onSelectDistrict: (id: string) => void;
  satelliteFeed: SatelliteFeedResponse | null;
}

export function HistoricalTimeline({
  districts,
  selectedDistrict,
  onSelectDistrict,
  satelliteFeed,
}: HistoricalTimelineProps) {
  const today = new Date();
  const defaultEnd = new Date(today.getTime() - 5 * 86400000).toISOString().slice(0, 10);
  const defaultStart = new Date(today.getTime() - 35 * 86400000).toISOString().slice(0, 10);

  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [history, setHistory] = useState<Era5HistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sliderIdx, setSliderIdx] = useState(0);

  const loadHistory = async (dId: string, s: string, e: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getHistory(dId, s, e);
      setHistory(data);
      setSliderIdx(Math.max(0, data.records.length - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ERA5 records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory(selectedDistrict.id, startDate, endDate);
  }, [selectedDistrict.id]);

  const records = history?.records ?? [];
  const selectedDay = records[sliderIdx] ?? null;
  const maxPrecip = Math.max(1, ...records.map((r) => r.precipMm ?? 0));
  const historicalSatEvents =
    satelliteFeed?.observations.filter((o) => o.isHistorical) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Historical Timeline</h1>
          <p className="mt-1 text-sm text-slate-400">
            Explore verified ERA5 reanalysis weather history and past regional satellite observations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedDistrict.id}
            onChange={(e) => onSelectDistrict(e.target.value)}
            aria-label="Select district for historical timeline"
            className="rounded-md border border-slate-700 bg-[#0d1526] px-3 py-1.5 text-sm text-slate-100"
          >
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.province})
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="rounded-md border border-slate-700 bg-[#0d1526] px-2.5 py-1.5 text-slate-100"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="rounded-md border border-slate-700 bg-[#0d1526] px-2.5 py-1.5 text-slate-100"
          />
          <button
            type="button"
            onClick={() => loadHistory(selectedDistrict.id, startDate, endDate)}
            className="rounded-md bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
          >
            Load ERA5 Records
          </button>
        </div>
      </div>

      {/* Notable Historical Presets */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-400">Presets:</span>
        <button
          type="button"
          onClick={() => {
            setStartDate('2022-08-01');
            setEndDate('2022-08-31');
            loadHistory(selectedDistrict.id, '2022-08-01', '2022-08-31');
          }}
          className="rounded border border-slate-700 bg-[#0d1526] px-2.5 py-1 text-slate-300 hover:border-sky-500/50"
        >
          Aug 2022 Monsoon Floods
        </button>
        <button
          type="button"
          onClick={() => {
            setStartDate('2024-05-15');
            setEndDate('2024-06-05');
            loadHistory(selectedDistrict.id, '2024-05-15', '2024-06-05');
          }}
          className="rounded border border-slate-700 bg-[#0d1526] px-2.5 py-1 text-slate-300 hover:border-sky-500/50"
        >
          May 2024 Heatwave
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-[#0d1526] p-4 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Precipitation & Timeline Scrubber */}
      <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Calendar className="h-4 w-4 text-sky-400" />
            <span>
              ERA5 Daily Precipitation & Temperature — {selectedDistrict.name}
            </span>
          </div>
          <span className="text-xs text-slate-400">
            {history?.source || 'Open-Meteo ERA5 Archive'}
          </span>
        </div>

        {loading ? (
          <div className="mt-6 h-40 animate-pulse rounded bg-slate-800/50" />
        ) : records.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">
            No ERA5 records returned for this date range.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Bar visualization */}
            <div className="flex h-36 items-end gap-1 rounded border border-slate-800/80 bg-[#070d1a] p-3">
              {records.map((rec, i) => {
                const hPct = Math.max(
                  4,
                  Math.round(((rec.precipMm ?? 0) / maxPrecip) * 100),
                );
                const isSelected = i === sliderIdx;
                return (
                  <button
                    key={rec.date}
                    type="button"
                    onClick={() => setSliderIdx(i)}
                    title={`${rec.date}: ${rec.precipMm ?? 0} mm`}
                    className={`flex-1 rounded-t transition-colors ${
                      isSelected
                        ? 'bg-sky-400'
                        : (rec.precipMm ?? 0) > 15
                          ? 'bg-amber-500/80 hover:bg-amber-400'
                          : 'bg-sky-700/60 hover:bg-sky-500/80'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                );
              })}
            </div>

            {/* Interactive Slider */}
            <div className="space-y-2">
              <input
                type="range"
                min={0}
                max={Math.max(0, records.length - 1)}
                value={sliderIdx}
                onChange={(e) => setSliderIdx(Number(e.target.value))}
                aria-label="Historical date slider"
                className="w-full accent-sky-500"
              />
              {selectedDay && (
                <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-800 bg-[#070d1a] p-3.5 text-xs sm:grid-cols-5">
                  <div>
                    <div className="text-slate-400">Date</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-slate-100">
                      {selectedDay.date}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Max Temp</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-slate-100">
                      {selectedDay.tempMaxC !== null ? `${selectedDay.tempMaxC.toFixed(1)}°C` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Min Temp</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-slate-100">
                      {selectedDay.tempMinC !== null ? `${selectedDay.tempMinC.toFixed(1)}°C` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Precipitation</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-sky-300">
                      {selectedDay.precipMm !== null ? `${selectedDay.precipMm.toFixed(1)} mm` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Max Wind</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-slate-100">
                      {selectedDay.windMaxKmh !== null ? `${selectedDay.windMaxKmh.toFixed(1)} km/h` : '—'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Historical Satellite Events */}
      <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5">
        <h2 className="text-sm font-semibold text-slate-100">
          Historical Satellite Event Records (NASA EONET)
        </h2>
        {historicalSatEvents.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            No closed historical satellite events returned in the 180-day Pakistan EONET archive query.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-800/80 text-xs">
            {historicalSatEvents.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="font-medium text-slate-200">{ev.title}</div>
                  <div className="text-slate-400">
                    Historical Record · {ev.source} ({ev.satelliteOrInstrument})
                  </div>
                </div>
                <span className="font-mono-tabular text-slate-400">
                  {formatTimestamp(ev.observedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
