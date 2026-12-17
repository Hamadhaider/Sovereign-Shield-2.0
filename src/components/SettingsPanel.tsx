import { useState } from 'react';
import { CheckCircle2, AlertCircle, Upload } from 'lucide-react';
import type { IntegrationStatusItem, MlStatusResponse } from '../types/sovereign.ts';
import { api } from '../services/api.ts';

interface SettingsPanelProps {
  integrations: IntegrationStatusItem[];
  mlStatus: MlStatusResponse | null;
  onRefreshAll: () => void;
}

export function SettingsPanel({
  integrations,
  mlStatus,
  onRefreshAll,
}: SettingsPanelProps) {
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [mlUploadMsg, setMlUploadMsg] = useState<string | null>(null);

  const handleUploadCsv = async (file: File) => {
    setUploadMsg('Uploading CSV...');
    try {
      const text = await file.text();
      const res = await api.importStationsCsv(text);
      setUploadMsg(
        `Loaded ${res.importedCount} stations across ${res.districtsCovered} districts.`,
      );
      onRefreshAll();
    } catch (err) {
      setUploadMsg(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  const handleUploadMetrics = async (file: File) => {
    setMlUploadMsg('Uploading metrics JSON...');
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api.importMlMetrics(parsed);
      setMlUploadMsg(`Updated ${res.task} model evaluation artifacts.`);
      onRefreshAll();
    } catch (err) {
      setMlUploadMsg(err instanceof Error ? err.message : 'Invalid metrics JSON.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Settings & Integrations</h1>
        <p className="mt-1 text-sm text-slate-400">
          Inspect live data source connectivity, upload your national police station dataset, and manage trained ML metrics.
        </p>
      </div>

      {/* Data Sources & Integration Connectivity */}
      <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            Data Source Connectivity
          </h2>
          <button
            type="button"
            onClick={onRefreshAll}
            className="rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-500/50"
          >
            Re-check Connections
          </button>
        </div>

        <div className="divide-y divide-slate-800/80">
          {integrations.map((item) => {
            const isOk = item.status === 'connected';
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-4 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-100">{item.name}</div>
                  <div className="text-slate-400">{item.detail}</div>
                </div>
                <div
                  className={`flex items-center gap-1.5 font-medium shrink-0 ${
                    isOk ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {isOk ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <AlertCircle className="h-4 w-4" />
                  )}
                  <span>
                    {item.status === 'connected'
                      ? 'Connected'
                      : item.status === 'requires_key'
                        ? item.id === 'supabase'
                          ? 'Optional (Local Storage Active)'
                          : 'API Key Needed'
                        : 'Dataset Needed'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dataset Import & ML Pipeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5">
          <h2 className="text-sm font-semibold text-slate-100">
            Police Station Dataset Import (645 Stations / 66 Districts)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Upload a CSV file containing columns for station name, district, province, latitude, and longitude to update the national station registry.
          </p>

          <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500">
            <Upload className="h-3.5 w-3.5" />
            <span>Select Police Stations CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadCsv(f);
              }}
            />
          </label>

          {uploadMsg && <p className="mt-3 text-xs text-sky-300">{uploadMsg}</p>}
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5">
          <h2 className="text-sm font-semibold text-slate-100">
            ML Artifacts & Python Runtime
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Upload updated <span className="font-mono-tabular text-slate-200">*_metrics.json</span> or{' '}
            <span className="font-mono-tabular text-slate-200">*_forest.json</span> artifacts for Flood and Wildfire models.
          </p>

          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-500/50">
            <Upload className="h-3.5 w-3.5" />
            <span>Upload ML JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadMetrics(f);
              }}
            />
          </label>
          {mlUploadMsg && <p className="mt-2 text-xs text-sky-300">{mlUploadMsg}</p>}

          {mlStatus && (
            <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-slate-800 bg-[#070d1a] p-2.5">
                <span className="text-slate-400">Python 3:</span>{' '}
                <span className={mlStatus.pythonAvailable ? 'text-emerald-400' : 'text-red-400'}>
                  {mlStatus.pythonAvailable ? 'Available' : 'Missing'}
                </span>
              </div>
              {Object.entries(mlStatus.packagesInstalled).map(([pkg, installed]) => (
                <div key={pkg} className="rounded border border-slate-800 bg-[#070d1a] p-2.5">
                  <span className="text-slate-400">{pkg}:</span>{' '}
                  <span className={installed ? 'text-emerald-400' : 'text-amber-400'}>
                    {installed ? 'Installed' : 'Not Installed'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
