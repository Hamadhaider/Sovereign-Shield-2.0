import { useState } from 'react';
import { Copy, FileText, Printer, Sparkles } from 'lucide-react';
import type { BriefingResult, PakistanDistrict } from '../types/sovereign.ts';
import { api } from '../services/api.ts';
import { formatTimestamp } from '../utils/geo.ts';

interface AiBriefingProps {
  districts: PakistanDistrict[];
  selectedDistrict: PakistanDistrict;
  onSelectDistrict: (id: string) => void;
}

export function AiBriefing({
  districts,
  selectedDistrict,
  onSelectDistrict,
}: AiBriefingProps) {
  const [briefing, setBriefing] = useState<BriefingResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await api.generateBriefing(selectedDistrict.id);
      setBriefing(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate AI disaster briefing.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!briefing) return;
    await navigator.clipboard.writeText(briefing.reportMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">AI Disaster Briefing</h1>
          <p className="mt-1 text-sm text-slate-400">
            Generate a plain-language emergency intelligence brief grounded strictly in real fetched telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedDistrict.id}
            onChange={(e) => onSelectDistrict(e.target.value)}
            aria-label="Select district for briefing"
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
            onClick={handleGenerate}
            disabled={loading}
            className="flex items-center gap-2 rounded-md bg-sky-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{loading ? 'Generating Briefing...' : 'Generate Intelligence Briefing'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-[#0d1526] p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {!briefing && !loading && !error && (
        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-sky-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-100">
            Ready to Brief on {selectedDistrict.name}
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-400">
            Click Generate Intelligence Briefing to synthesize real Open-Meteo weather, GloFAS river discharge, NASA observations, and nearest police station data using Gemini.
          </p>
        </div>
      )}

      {loading && (
        <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0d1526] p-6">
          <div className="h-4 w-1/3 animate-pulse rounded bg-slate-800" />
          <div className="h-3 w-full animate-pulse rounded bg-slate-800" />
          <div className="h-3 w-5/6 animate-pulse rounded bg-slate-800" />
          <div className="h-3 w-4/6 animate-pulse rounded bg-slate-800" />
        </div>
      )}

      {briefing && !loading && (
        <article className="print-surface rounded-lg border border-slate-800 bg-[#0d1526] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">
                Sovereign-Shield Intelligence Brief — {briefing.districtName}
              </h2>
              <p className="mt-0.5 font-mono-tabular text-xs text-slate-400">
                Generated {formatTimestamp(briefing.generatedAt)} · Sources:{' '}
                {briefing.sourcesUsed.join(' / ')}
              </p>
            </div>

            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/50"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copied ? 'Copied' : 'Copy Text'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#131e33] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/50"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Export PDF</span>
              </button>
            </div>
          </div>

          <div className="space-y-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
            {briefing.reportMarkdown}
          </div>
        </article>
      )}
    </div>
  );
}
