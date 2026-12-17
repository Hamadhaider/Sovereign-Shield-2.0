import type {
  BriefingResult,
  CommunityReport,
  Era5HistoryResponse,
  HazardReportType,
  IntegrationStatusItem,
  MlPredictionPayload,
  MlPredictionResponse,
  MlStatusResponse,
  PakistanDistrict,
  SatelliteFeedResponse,
  StationsResponse,
  WeatherSnapshot,
} from '../types/sovereign.ts';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Request failed (HTTP ${res.status})`);
  }
  return body as T;
}

export const api = {
  getDistricts: () => fetchJson<{ districts: PakistanDistrict[] }>('/api/districts'),

  getWeather: (districtId: string) =>
    fetchJson<WeatherSnapshot>(`/api/weather?districtId=${encodeURIComponent(districtId)}`),

  getSatellite: () => fetchJson<SatelliteFeedResponse>('/api/satellite'),

  getStations: (districtId: string) =>
    fetchJson<StationsResponse>(`/api/stations?districtId=${encodeURIComponent(districtId)}`),

  importStationsCsv: (csvText: string) =>
    fetchJson<{ ok: boolean; importedCount: number; districtsCovered: number }>(
      '/api/stations/import',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      },
    ),

  getStationRoute: (fromLat: number, fromLon: number, toLat: number, toLon: number) =>
    fetchJson<{ distanceKm: number; durationMin: number; geometry: [number, number][] }>(
      `/api/stations/route?fromLat=${fromLat}&fromLon=${fromLon}&toLat=${toLat}&toLon=${toLon}`,
    ),

  getHistory: (districtId: string, startDate: string, endDate: string) =>
    fetchJson<Era5HistoryResponse>(
      `/api/history?districtId=${encodeURIComponent(districtId)}&startDate=${encodeURIComponent(
        startDate,
      )}&endDate=${encodeURIComponent(endDate)}`,
    ),

  getReports: () => fetchJson<{ reports: CommunityReport[] }>('/api/reports'),

  submitReport: (payload: {
    hazardType: HazardReportType;
    district: string;
    lat: number;
    lon: number;
    description: string;
    imageDataUrl?: string;
  }) =>
    fetchJson<{ report: CommunityReport }>('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  moderateReport: (id: string, status: CommunityReport['status']) =>
    fetchJson<{ report: CommunityReport }>(`/api/reports/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),

  getMlStatus: () => fetchJson<MlStatusResponse>('/api/ml/status'),

  importMlMetrics: (metricsJson: unknown) =>
    fetchJson<{ ok: boolean; task: string; status: MlStatusResponse }>('/api/ml/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metricsJson),
    }),

  predictMlRisk: (payload: MlPredictionPayload) =>
    fetchJson<MlPredictionResponse>('/api/ml/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getIntegrations: () => fetchJson<{ integrations: IntegrationStatusItem[] }>('/api/integrations'),

  generateBriefing: (districtId: string) =>
    fetchJson<BriefingResult>('/api/briefing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ districtId }),
    }),
};
