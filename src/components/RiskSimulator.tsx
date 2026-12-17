import { useEffect, useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Cpu, Sliders } from 'lucide-react';
import type {
  MlModelMeta,
  MlPredictionResponse,
  MlStatusResponse,
  PakistanDistrict,
  ThreatLevel,
  WeatherSnapshot,
} from '../types/sovereign.ts';
import { api } from '../services/api.ts';
import { threatColorClasses, threatLabel } from '../utils/geo.ts';

interface RiskSimulatorProps {
  districts: PakistanDistrict[];
  selectedDistrict: PakistanDistrict;
  onSelectDistrict: (id: string) => void;
  weather: WeatherSnapshot | null;
  mlStatus: MlStatusResponse | null;
}

const FEATURE_LABELS: Record<string, string> = {
  river_discharge_m3s: 'River Discharge (m³/s)',
  precip_3d_sum: '3-Day Rainfall Sum (mm)',
  precip_7d_sum: '7-Day Rainfall Sum (mm)',
  precip_mm: 'Daily Precipitation (mm)',
  humidity_pct: 'Relative Humidity (%)',
  temp_max_c: 'Max Temperature (°C)',
  wind_speed_kmh: 'Wind Speed (km/h)',
  elevation_m: 'DEM Elevation (m)',
  district_code: 'District Spatial Index',
};

function evaluatePhysicalScenario(params: {
  rain24hMm: number;
  tempC: number;
  humidityPct: number;
  windKmh: number;
  dischargeMultiplier: number;
  baselineRiverM3s: number | null;
}) {
  let floodLevel: ThreatLevel = 'low';
  const effectiveRiver = (params.baselineRiverM3s ?? 0) * params.dischargeMultiplier;
  if (params.rain24hMm >= 70 || params.dischargeMultiplier >= 2.2) {
    floodLevel = 'high';
  } else if (params.rain24hMm >= 25 || params.dischargeMultiplier >= 1.5) {
    floodLevel = 'elevated';
  }

  const es = 0.6108 * Math.exp((17.27 * params.tempC) / (params.tempC + 237.3));
  const vpd = es * (1 - params.humidityPct / 100);

  let wildfireLevel: ThreatLevel = 'low';
  if (params.tempC >= 38 && params.humidityPct <= 25 && params.windKmh >= 20 && params.rain24hMm < 2) {
    wildfireLevel = 'high';
  } else if (vpd >= 3.2 && params.rain24hMm < 3) {
    wildfireLevel = 'elevated';
  }

  const drivers: string[] = [];
  if (params.rain24hMm >= 25) drivers.push(`24h rainfall simulated at ${params.rain24hMm} mm`);
  if (params.dischargeMultiplier > 1.2 && params.baselineRiverM3s !== null) {
    drivers.push(
      `River discharge scaled ${params.dischargeMultiplier.toFixed(1)}x (${effectiveRiver.toFixed(1)} m³/s)`,
    );
  }
  drivers.push(`Vapor pressure deficit: ${vpd.toFixed(2)} kPa`);
  if (params.windKmh >= 20) drivers.push(`Sustained wind speed: ${params.windKmh} km/h`);

  return { floodLevel, wildfireLevel, vpd, drivers };
}

function formatPct(val: number | null): string {
  if (val === null || Number.isNaN(val)) return '—';
  return `${(val * 100).toFixed(2)}%`;
}

function ModelEvaluationCard({ model }: { model: MlModelMeta }) {
  const sortedFeatures = Object.entries(model.featureImportance).sort((a, b) => b[1] - a[1]);
  const maxImp = Math.max(0.01, ...sortedFeatures.map(([, v]) => v));
  const cm = model.metrics.confusionMatrix;

  return (
    <div className="space-y-4 rounded-lg border border-slate-800 bg-[#0d1526] p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-100">{model.name}</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {model.status === 'trained'
              ? `Best model: ${model.bestModel === 'random_forest' ? 'Random Forest' : model.bestModel} · ${model.trainRows?.toLocaleString()} train / ${model.testRows?.toLocaleString()} test rows`
              : model.reason}
          </p>
        </div>
        <span
          className={`flex items-center gap-1.5 text-xs font-medium ${
            model.status === 'trained' ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          {model.status === 'trained' && <CheckCircle2 className="h-3.5 w-3.5" />}
          <span>{model.status === 'trained' ? 'Trained' : 'Not Trained'}</span>
        </span>
      </div>

      {model.status === 'trained' ? (
        <>
          {/* Headline Evaluation Metrics */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div className="rounded border border-slate-800 bg-[#070d1a] p-2.5 text-xs">
              <div className="text-slate-400">Accuracy</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-100">
                {formatPct(model.metrics.accuracy)}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#070d1a] p-2.5 text-xs">
              <div className="text-slate-400">Precision</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-100">
                {formatPct(model.metrics.precision)}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#070d1a] p-2.5 text-xs">
              <div className="text-slate-400">Recall</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-100">
                {formatPct(model.metrics.recall)}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#070d1a] p-2.5 text-xs">
              <div className="text-slate-400">F1-Score</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-sky-300">
                {formatPct(model.metrics.f1Score)}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#070d1a] p-2.5 text-xs">
              <div className="text-slate-400">ROC-AUC</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-emerald-300">
                {model.metrics.rocAuc !== null ? model.metrics.rocAuc.toFixed(4) : '—'}
              </div>
            </div>
          </div>

          {/* Model Comparison Table */}
          {Object.keys(model.modelComparison).length > 0 && (
            <div>
              <div className="mb-2 text-xs font-medium text-slate-300">
                Random Forest vs. XGBoost Comparison
              </div>
              <div className="overflow-x-auto rounded border border-slate-800 bg-[#070d1a]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-medium">Algorithm</th>
                      <th className="px-3 py-2 text-right font-medium">Accuracy</th>
                      <th className="px-3 py-2 text-right font-medium">Precision</th>
                      <th className="px-3 py-2 text-right font-medium">Recall</th>
                      <th className="px-3 py-2 text-right font-medium">F1</th>
                      <th className="px-3 py-2 text-right font-medium">ROC-AUC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {Object.entries(model.modelComparison).map(([algoKey, algo]) => (
                      <tr key={algoKey}>
                        <td className="px-3 py-2 font-medium text-slate-200">
                          {algoKey === 'random_forest'
                            ? 'Random Forest'
                            : algoKey === 'xgboost'
                              ? 'XGBoost'
                              : algoKey}
                          {algoKey === model.bestModel && (
                            <span className="ml-2 text-[11px] text-sky-400">(Selected)</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-tabular text-slate-300">
                          {formatPct(algo.accuracy)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-tabular text-slate-300">
                          {formatPct(algo.precision)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-tabular text-slate-300">
                          {formatPct(algo.recall)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-tabular text-slate-200">
                          {formatPct(algo.f1Score)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-tabular text-slate-300">
                          {algo.rocAuc !== null ? algo.rocAuc.toFixed(4) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Feature Importance + Confusion Matrix */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <BarChart3 className="h-3.5 w-3.5 text-sky-400" />
                <span>Feature Importance (Explainability)</span>
              </div>
              <div className="space-y-2 rounded border border-slate-800 bg-[#070d1a] p-3 text-xs">
                {sortedFeatures.map(([feat, imp]) => (
                  <div key={feat} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-300">{FEATURE_LABELS[feat] || feat}</span>
                      <span className="font-mono-tabular text-slate-200">
                        {(imp * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800">
                      <div
                        className="h-full bg-sky-500"
                        style={{ width: `${Math.round((imp / maxImp) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {cm && cm.length === 2 && (
              <div className="sm:col-span-5">
                <div className="mb-2 text-xs font-medium text-slate-300">
                  Test Confusion Matrix
                </div>
                <div className="grid grid-cols-2 gap-2 rounded border border-slate-800 bg-[#070d1a] p-3 text-center text-xs">
                  <div className="rounded border border-slate-800/80 bg-[#0d1526] p-2">
                    <div className="text-[11px] text-slate-400">True Neg</div>
                    <div className="mt-0.5 font-mono-tabular text-base font-semibold text-emerald-300">
                      {cm[0]?.[0] ?? 0}
                    </div>
                  </div>
                  <div className="rounded border border-slate-800/80 bg-[#0d1526] p-2">
                    <div className="text-[11px] text-slate-400">False Pos</div>
                    <div className="mt-0.5 font-mono-tabular text-base font-semibold text-amber-300">
                      {cm[0]?.[1] ?? 0}
                    </div>
                  </div>
                  <div className="rounded border border-slate-800/80 bg-[#0d1526] p-2">
                    <div className="text-[11px] text-slate-400">False Neg</div>
                    <div className="mt-0.5 font-mono-tabular text-base font-semibold text-red-300">
                      {cm[1]?.[0] ?? 0}
                    </div>
                  </div>
                  <div className="rounded border border-slate-800/80 bg-[#0d1526] p-2">
                    <div className="text-[11px] text-slate-400">True Pos</div>
                    <div className="mt-0.5 font-mono-tabular text-base font-semibold text-sky-300">
                      {cm[1]?.[1] ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="font-mono-tabular text-xs text-slate-400">
          Required dataset: {model.requiredDataset}
        </p>
      )}
    </div>
  );
}

export function RiskSimulator({
  districts,
  selectedDistrict,
  onSelectDistrict,
  weather,
  mlStatus,
}: RiskSimulatorProps) {
  const baseTemp = weather ? Math.round(weather.current.temperatureC) : 28;
  const baseHumidity = weather ? Math.round(weather.current.humidityPct) : 45;
  const baseRain = weather ? Math.round(weather.current.precipitationMm) : 0;
  const baseWind = weather ? Math.round(weather.current.windSpeedKmh) : 12;
  const baseRain3d = weather
    ? Number(weather.daily.slice(0, 3).reduce((s, d) => s + (d.precipMm || 0), 0).toFixed(1))
    : 0;
  const baseRain7d = weather
    ? Number(weather.daily.slice(0, 7).reduce((s, d) => s + (d.precipMm || 0), 0).toFixed(1))
    : 0;
  const baseRiver = weather?.riverDischarge.latestM3s ?? 0;
  const baseElevation = weather?.elevationMeters ?? 500;

  const [rain24hMm, setRain24hMm] = useState<number>(baseRain);
  const [tempC, setTempC] = useState<number>(baseTemp);
  const [humidityPct, setHumidityPct] = useState<number>(baseHumidity);
  const [windKmh, setWindKmh] = useState<number>(baseWind);
  const [dischargeMultiplier, setDischargeMultiplier] = useState<number>(1.0);
  const [baselineMl, setBaselineMl] = useState<MlPredictionResponse | null>(null);
  const [simulatedMl, setSimulatedMl] = useState<MlPredictionResponse | null>(null);

  useEffect(() => {
    setRain24hMm(baseRain);
    setTempC(baseTemp);
    setHumidityPct(baseHumidity);
    setWindKmh(baseWind);
    setDischargeMultiplier(1.0);
  }, [selectedDistrict.id, baseRain, baseTemp, baseHumidity, baseWind]);

  useEffect(() => {
    let cancelled = false;
    api
      .predictMlRisk({
        districtName: selectedDistrict.name,
        precipMm: baseRain,
        precip3dSum: baseRain3d,
        precip7dSum: baseRain7d,
        tempMaxC: baseTemp,
        humidityPct: baseHumidity,
        windSpeedKmh: baseWind,
        riverDischargeM3s: baseRiver,
        elevationM: baseElevation,
      })
      .then((res) => {
        if (!cancelled) setBaselineMl(res);
      })
      .catch(() => {
        // Keep physical indicators if prediction call fails
      });
    return () => {
      cancelled = true;
    };
  }, [
    selectedDistrict.name,
    baseRain,
    baseRain3d,
    baseRain7d,
    baseTemp,
    baseHumidity,
    baseWind,
    baseRiver,
    baseElevation,
  ]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const rainDelta = rain24hMm - baseRain;
      const simRain3d = Math.max(0, Math.max(rain24hMm, baseRain3d + rainDelta * 1.5));
      const simRain7d = Math.max(0, Math.max(simRain3d, baseRain7d + rainDelta * 2.0));
      const effectiveRiverBase = baseRiver > 0 ? baseRiver : 500;
      api
        .predictMlRisk({
          districtName: selectedDistrict.name,
          precipMm: rain24hMm,
          precip3dSum: simRain3d,
          precip7dSum: simRain7d,
          tempMaxC: tempC,
          humidityPct,
          windSpeedKmh: windKmh,
          riverDischargeM3s: effectiveRiverBase * dischargeMultiplier,
          elevationM: baseElevation,
        })
        .then((res) => {
          if (!cancelled) setSimulatedMl(res);
        })
        .catch(() => {
          // Keep physical indicators if prediction call fails
        });
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    selectedDistrict.name,
    rain24hMm,
    tempC,
    humidityPct,
    windKmh,
    dischargeMultiplier,
    baseRain,
    baseRain3d,
    baseRain7d,
    baseRiver,
    baseElevation,
  ]);

  const resetToObserved = () => {
    setRain24hMm(baseRain);
    setTempC(baseTemp);
    setHumidityPct(baseHumidity);
    setWindKmh(baseWind);
    setDischargeMultiplier(1.0);
  };

  const baselineEval = useMemo(
    () =>
      evaluatePhysicalScenario({
        rain24hMm: baseRain,
        tempC: baseTemp,
        humidityPct: baseHumidity,
        windKmh: baseWind,
        dischargeMultiplier: 1.0,
        baselineRiverM3s: weather?.riverDischarge.latestM3s ?? null,
      }),
    [baseRain, baseTemp, baseHumidity, baseWind, weather],
  );

  const simulatedEval = useMemo(
    () =>
      evaluatePhysicalScenario({
        rain24hMm,
        tempC,
        humidityPct,
        windKmh,
        dischargeMultiplier,
        baselineRiverM3s: weather?.riverDischarge.latestM3s ?? null,
      }),
    [rain24hMm, tempC, humidityPct, windKmh, dischargeMultiplier, weather],
  );

  const trainedModelsExist = mlStatus?.models.some((m) => m.status === 'trained') ?? false;
  const inferenceActive = mlStatus?.inferenceRuntimeAvailable ?? false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Risk Simulator & ML Evaluation</h1>
          <p className="mt-1 text-sm text-slate-400">
            Inspect trained Random Forest and XGBoost evaluation metrics, feature importance, and hypothetical weather scenarios.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedDistrict.id}
            onChange={(e) => onSelectDistrict(e.target.value)}
            aria-label="Select district for simulation"
            className="rounded-md border border-slate-700 bg-[#0d1526] px-3 py-1.5 text-sm text-slate-100"
          >
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.province})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={resetToObserved}
            className="rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/50 whitespace-nowrap shrink-0"
          >
            Reset to Observed Weather
          </button>
        </div>
      </div>

      {/* Honest Runtime Status Banner */}
      <div
        className={`rounded-lg border bg-[#0d1526] p-4 ${
          trainedModelsExist ? 'border-sky-500/30' : 'border-amber-500/30'
        }`}
      >
        <div className="flex items-start gap-3">
          <Cpu
            className={`mt-0.5 h-5 w-5 shrink-0 ${
              trainedModelsExist ? 'text-sky-400' : 'text-amber-400'
            }`}
          />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-slate-100">
              {trainedModelsExist
                ? inferenceActive
                  ? 'Random Forest Inference Engine & Evaluation Metrics Active'
                  : 'Trained Flood & Wildfire Evaluation Artifacts Loaded'
                : 'ML Models Not Yet Trained'}
            </div>
            <p className="text-slate-300">
              {trainedModelsExist
                ? inferenceActive
                  ? 'Real 150-tree Random Forest flood & wildfire classifiers and evaluation metrics are active. Adjusting the sliders runs live Random Forest tree inference alongside physical thresholds.'
                  : 'Verified evaluation metrics, confusion matrices, and feature importance from your Random Forest and XGBoost training runs are loaded below.'
                : 'No trained Flood or Wildfire evaluation artifacts found yet.'}
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Hypothetical Simulator */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Sliders className="h-4 w-4 text-sky-400" />
            <span>Hypothetical Environmental Variables</span>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <div className="mb-1 flex justify-between">
                <label htmlFor="sim-rain" className="text-slate-300">
                  Rainfall Intensity (24h mm)
                </label>
                <span className="font-mono-tabular text-sky-300">{rain24hMm} mm</span>
              </div>
              <input
                id="sim-rain"
                type="range"
                min={0}
                max={200}
                value={rain24hMm}
                onChange={(e) => setRain24hMm(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <label htmlFor="sim-temp" className="text-slate-300">
                  Air Temperature (°C)
                </label>
                <span className="font-mono-tabular text-sky-300">{tempC}°C</span>
              </div>
              <input
                id="sim-temp"
                type="range"
                min={-5}
                max={52}
                value={tempC}
                onChange={(e) => setTempC(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <label htmlFor="sim-hum" className="text-slate-300">
                  Relative Humidity (%)
                </label>
                <span className="font-mono-tabular text-sky-300">{humidityPct}%</span>
              </div>
              <input
                id="sim-hum"
                type="range"
                min={5}
                max={100}
                value={humidityPct}
                onChange={(e) => setHumidityPct(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <label htmlFor="sim-wind" className="text-slate-300">
                  Wind Speed (km/h)
                </label>
                <span className="font-mono-tabular text-sky-300">{windKmh} km/h</span>
              </div>
              <input
                id="sim-wind"
                type="range"
                min={0}
                max={90}
                value={windKmh}
                onChange={(e) => setWindKmh(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <label htmlFor="sim-river" className="text-slate-300">
                  River Discharge Multiplier
                </label>
                <span className="font-mono-tabular text-sky-300">
                  {dischargeMultiplier.toFixed(1)}x
                </span>
              </div>
              <input
                id="sim-river"
                type="range"
                min={0.5}
                max={3.5}
                step={0.1}
                value={dischargeMultiplier}
                onChange={(e) => setDischargeMultiplier(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-4">
              <div className="text-xs text-slate-400">Baseline (Observed Weather)</div>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Flood Risk</span>
                  <span
                    className={
                      threatColorClasses(
                        baselineMl?.flood?.level ?? baselineEval.floodLevel,
                      ).text
                    }
                  >
                    {baselineMl?.flood
                      ? `${(baselineMl.flood.probability * 100).toFixed(1)}% (${threatLabel(
                          baselineMl.flood.level,
                        )})`
                      : threatLabel(baselineEval.floodLevel)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Wildfire Risk</span>
                  <span
                    className={
                      threatColorClasses(
                        baselineMl?.wildfire?.level ?? baselineEval.wildfireLevel,
                      ).text
                    }
                  >
                    {baselineMl?.wildfire
                      ? `${(baselineMl.wildfire.probability * 100).toFixed(1)}% (${threatLabel(
                          baselineMl.wildfire.level,
                        )})`
                      : threatLabel(baselineEval.wildfireLevel)}
                  </span>
                </div>
              </div>
              <p className="mt-3 font-mono-tabular text-xs text-slate-400">
                {baselineMl?.available ? '150-tree RF · ' : ''}VPD: {baselineEval.vpd.toFixed(2)} kPa · Rain: {baseRain} mm
              </p>
            </div>

            <div className="rounded-lg border border-sky-500/30 bg-[#0d1526] p-4">
              <div className="text-xs text-sky-300">
                {simulatedMl?.available
                  ? 'Simulated Scenario (Random Forest Inference)'
                  : 'Simulated Hypothetical Scenario (Physical Thresholds)'}
              </div>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Flood Risk</span>
                  <span
                    className={
                      threatColorClasses(
                        simulatedMl?.flood?.level ?? simulatedEval.floodLevel,
                      ).text
                    }
                  >
                    {simulatedMl?.flood
                      ? `${(simulatedMl.flood.probability * 100).toFixed(1)}% (${threatLabel(
                          simulatedMl.flood.level,
                        )})`
                      : threatLabel(simulatedEval.floodLevel)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Wildfire Risk</span>
                  <span
                    className={
                      threatColorClasses(
                        simulatedMl?.wildfire?.level ?? simulatedEval.wildfireLevel,
                      ).text
                    }
                  >
                    {simulatedMl?.wildfire
                      ? `${(simulatedMl.wildfire.probability * 100).toFixed(1)}% (${threatLabel(
                          simulatedMl.wildfire.level,
                        )})`
                      : threatLabel(simulatedEval.wildfireLevel)}
                  </span>
                </div>
              </div>
              <p className="mt-3 font-mono-tabular text-xs text-slate-400">
                {simulatedMl?.available ? '150-tree RF · ' : ''}VPD: {simulatedEval.vpd.toFixed(2)} kPa · Rain: {rain24hMm} mm
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5">
            <h2 className="text-sm font-semibold text-slate-100">
              Result Explanation & Physical Drivers
            </h2>
            <ul className="mt-3 space-y-1.5 text-xs text-slate-300">
              {simulatedEval.drivers.map((drv) => (
                <li key={drv}>• {drv}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-400">
              Note: Historical model training highlights river discharge (27.0%) and 3-day rainfall (26.6%) as top flood drivers, and relative humidity (37.5%) and max temperature (36.6%) as top wildfire drivers.
            </p>
          </div>
        </div>
      </div>

      {/* Trained Model Evaluation Cards */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {(mlStatus?.models ?? []).map((model) => (
          <ModelEvaluationCard key={model.id} model={model} />
        ))}
      </div>
    </div>
  );
}
