import { useEffect, useState } from 'react';
import { CheckCircle, Flag, Send } from 'lucide-react';
import type {
  CommunityReport,
  HazardReportType,
  PakistanDistrict,
} from '../types/sovereign.ts';
import { api } from '../services/api.ts';
import { formatTimestamp } from '../utils/geo.ts';

interface CommunityReportsProps {
  districts: PakistanDistrict[];
  selectedDistrict: PakistanDistrict;
  reports: CommunityReport[];
  onReportsChanged: () => void;
}

const HAZARD_LABELS: Record<HazardReportType, string> = {
  flooded_road: 'Flooded Road',
  landslide: 'Landslide',
  fire_sighting: 'Fire Sighting',
  blocked_drainage: 'Blocked Drainage',
  other: 'Other Environmental Hazard',
};

export function CommunityReports({
  districts,
  selectedDistrict,
  reports,
  onReportsChanged,
}: CommunityReportsProps) {
  const [hazardType, setHazardType] = useState<HazardReportType>('flooded_road');
  const [districtName, setDistrictName] = useState(selectedDistrict.name);
  const [lat, setLat] = useState(selectedDistrict.lat);
  const [lon, setLon] = useState(selectedDistrict.lon);
  const [description, setDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    setDistrictName(selectedDistrict.name);
    setLat(selectedDistrict.lat);
    setLon(selectedDistrict.lon);
  }, [selectedDistrict.name, selectedDistrict.lat, selectedDistrict.lon]);

  const handleDistrictChange = (name: string) => {
    setDistrictName(name);
    const found = districts.find((d) => d.name === name);
    if (found) {
      setLat(found.lat);
      setLon(found.lon);
    }
  };

  const handleImageSelect = (file: File) => {
    if (file.size > 1_500_000) {
      setFeedback({ type: 'err', msg: 'Please select an image smaller than 1.5 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.submitReport({
        hazardType,
        district: districtName,
        lat: Number(lat),
        lon: Number(lon),
        description,
        imageDataUrl,
      });
      setDescription('');
      setImageDataUrl(undefined);
      setFeedback({
        type: 'ok',
        msg: 'Report submitted and marked Pending Verification.',
      });
      onReportsChanged();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to submit report.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleModerate = async (id: string, status: CommunityReport['status']) => {
    try {
      await api.moderateReport(id, status);
      onReportsChanged();
    } catch {
      // Ignore transient error
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Community Hazard Reports</h1>
        <p className="mt-1 text-sm text-slate-400">
          Submit local observations of flooded roads, landslides, fire sightings, or blocked drainage. All submissions remain pending until verified.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-slate-800 bg-[#0d1526] p-5 lg:col-span-5"
        >
          <h2 className="text-sm font-semibold text-slate-100">Submit Hazard Report</h2>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Hazard Type</label>
            <select
              value={hazardType}
              onChange={(e) => setHazardType(e.target.value as HazardReportType)}
              className="w-full rounded-md border border-slate-700 bg-[#070d1a] px-3 py-2 text-sm text-slate-100"
            >
              {Object.entries(HAZARD_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">District</label>
            <select
              value={districtName}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-[#070d1a] px-3 py-2 text-sm text-slate-100"
            >
              {districts.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name} ({d.province})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#070d1a] px-3 py-1.5 font-mono-tabular text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={lon}
                onChange={(e) => setLon(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#070d1a] px-3 py-1.5 font-mono-tabular text-xs text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Observation Description (10–1000 chars, no URLs)
            </label>
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe water depth, road blockage, smoke direction, or affected area..."
              className="w-full rounded-md border border-slate-700 bg-[#070d1a] px-3 py-2 text-sm text-slate-100 placeholder-slate-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Optional Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImageSelect(f);
              }}
              className="block w-full text-xs text-slate-400 file:mr-3 file:rounded file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:text-slate-200"
            />
          </div>

          {feedback && (
            <div
              className={`rounded border p-2.5 text-xs ${
                feedback.type === 'ok'
                  ? 'border-emerald-500/30 text-emerald-300'
                  : 'border-red-500/30 text-red-300'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{submitting ? 'Submitting...' : 'Submit Hazard Report'}</span>
          </button>
        </form>

        {/* Moderation & Reports List */}
        <div className="rounded-lg border border-slate-800 bg-[#0d1526] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Submitted Reports ({reports.length})
            </h2>
            <span className="text-xs text-slate-400">Pending until moderator verification</span>
          </div>

          {reports.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">
              No community hazard reports have been submitted yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {reports.map((rep) => (
                <div key={rep.id} className="space-y-2 py-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium text-slate-100">
                      {HAZARD_LABELS[rep.hazardType]} · {rep.district}
                    </div>
                    <span
                      className={`font-medium ${
                        rep.status === 'verified'
                          ? 'text-emerald-400'
                          : rep.status === 'flagged'
                            ? 'text-red-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {rep.status === 'pending'
                        ? 'Pending Verification'
                        : rep.status === 'verified'
                          ? 'Verified'
                          : 'Flagged'}
                    </span>
                  </div>

                  <p className="text-slate-300">{rep.description}</p>

                  {rep.imageDataUrl && (
                    <img
                      src={rep.imageDataUrl}
                      alt="Reported hazard"
                      className="h-28 w-44 rounded border border-slate-800 object-cover"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                    <span className="font-mono-tabular">
                      {formatTimestamp(rep.reportedAt)} · {rep.lat.toFixed(4)}°N,{' '}
                      {rep.lon.toFixed(4)}°E
                    </span>

                    <div className="flex items-center gap-2">
                      {rep.status !== 'verified' && (
                        <button
                          type="button"
                          onClick={() => handleModerate(rep.id, 'verified')}
                          className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          <span>Verify</span>
                        </button>
                      )}
                      {rep.status !== 'flagged' && (
                        <button
                          type="button"
                          onClick={() => handleModerate(rep.id, 'flagged')}
                          className="flex items-center gap-1 text-red-400 hover:text-red-300"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          <span>Flag</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
