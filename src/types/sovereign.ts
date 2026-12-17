export type NavSection =
  | 'overview'
  | 'radar'
  | 'simulator'
  | 'infrastructure'
  | 'briefing'
  | 'timeline'
  | 'reports'
  | 'settings';

export type ThreatLevel = 'low' | 'elevated' | 'high' | 'unknown';

export interface PakistanDistrict {
  id: string;
  name: string;
  province: string;
  lat: number;
  lon: number;
  regionType: 'urban' | 'riverine' | 'coastal' | 'mountain' | 'arid';
}

export interface WeatherForecastDay {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  precipMm: number;
  precipProbPct: number | null;
  windMaxKmh: number;
  weatherCode: number;
  weatherLabel: string;
}

export interface RiverDischargeDay {
  date: string;
  dischargeM3s: number | null;
  dischargeMeanM3s: number | null;
  dischargeMaxM3s: number | null;
}

export interface WeatherSnapshot {
  districtId: string;
  districtName: string;
  lat: number;
  lon: number;
  elevationMeters: number | null;
  observedAt: string;
  fetchedAt: string;
  source: string;
  current: {
    temperatureC: number;
    apparentTemperatureC: number;
    humidityPct: number;
    precipitationMm: number;
    rainMm: number;
    windSpeedKmh: number;
    windGustsKmh: number;
    surfacePressureHpa: number;
    weatherCode: number;
    weatherLabel: string;
  };
  daily: WeatherForecastDay[];
  riverDischarge: {
    available: boolean;
    source: string;
    latestM3s: number | null;
    meanM3s: number | null;
    days: RiverDischargeDay[];
  };
  derivedIndicators: {
    floodAdvisoryLevel: ThreatLevel;
    wildfireAdvisoryLevel: ThreatLevel;
    heatAdvisoryLevel: ThreatLevel;
    summary: string;
  };
}

export interface SatelliteObservation {
  id: string;
  title: string;
  hazardType: 'wildfire' | 'flood' | 'storm' | 'thermal_anomaly' | 'other';
  severity: 'low' | 'elevated' | 'high';
  lat: number;
  lon: number;
  observedAt: string;
  isHistorical: boolean;
  source: 'NASA FIRMS' | 'NASA EONET';
  satelliteOrInstrument: string;
  confidence?: string;
  brightnessK?: number;
  frpMw?: number;
  link?: string;
}

export interface SatelliteFeedResponse {
  fetchedAt: string;
  firmsConfigured: boolean;
  firmsStatusMessage: string;
  observations: SatelliteObservation[];
}

export interface PoliceStation {
  id: string;
  name: string;
  district: string;
  province: string;
  lat: number;
  lon: number;
  source: 'osm_overpass' | 'uploaded_dataset' | 'bundled_dataset';
  contactNumber?: string;
  emailAddress?: string;
  address?: string;
}

export interface NearestStationResult {
  station: PoliceStation;
  straightLineKm: number;
  roadDistanceKm?: number;
  roadDurationMin?: number;
  routeGeometry?: [number, number][];
}

export interface StationsResponse {
  fetchedAt: string;
  source: 'osm_overpass' | 'uploaded_dataset' | 'bundled_dataset' | 'mixed';
  totalCount: number;
  districtsCovered: number;
  stations: PoliceStation[];
  notice?: string;
}

export interface Era5HistoricalRecord {
  date: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  precipMm: number | null;
  windMaxKmh: number | null;
}

export interface Era5HistoryResponse {
  districtId: string;
  districtName: string;
  startDate: string;
  endDate: string;
  source: string;
  fetchedAt: string;
  records: Era5HistoricalRecord[];
}

export type HazardReportType =
  | 'flooded_road'
  | 'landslide'
  | 'fire_sighting'
  | 'blocked_drainage'
  | 'other';

export interface CommunityReport {
  id: string;
  hazardType: HazardReportType;
  district: string;
  lat: number;
  lon: number;
  description: string;
  imageDataUrl?: string;
  reportedAt: string;
  status: 'pending' | 'verified' | 'flagged';
  storageBackend: 'local_file' | 'supabase';
}

export interface MlAlgorithmMetrics {
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1Score: number | null;
  rocAuc: number | null;
  confusionMatrix: number[][] | null;
}

export interface MlModelMeta {
  id: 'flood' | 'wildfire';
  name: string;
  status: 'not_trained' | 'trained';
  reason: string;
  requiredDataset: string;
  bestModel: string | null;
  trainRows: number | null;
  testRows: number | null;
  algorithms: string[];
  features: string[];
  featureImportance: Record<string, number>;
  metrics: MlAlgorithmMetrics;
  modelComparison: Record<string, MlAlgorithmMetrics>;
}

export interface MlStatusResponse {
  pythonAvailable: boolean;
  inferenceRuntimeAvailable: boolean;
  packagesInstalled: {
    pandas: boolean;
    numpy: boolean;
    scikitLearn: boolean;
    xgboost: boolean;
    shap: boolean;
  };
  pipelineScriptPath: string;
  models: MlModelMeta[];
}

export interface MlPredictionPayload {
  districtName: string;
  precipMm: number;
  precip3dSum: number;
  precip7dSum: number;
  tempMaxC: number;
  humidityPct: number;
  windSpeedKmh: number;
  riverDischargeM3s: number;
  elevationM: number;
}

export interface MlPredictionResponse {
  available: boolean;
  modelType: string;
  flood: {
    probability: number;
    level: ThreatLevel;
    treesEvaluated: number;
  } | null;
  wildfire: {
    probability: number;
    level: ThreatLevel;
    treesEvaluated: number;
  } | null;
}

export interface IntegrationStatusItem {
  id: string;
  name: string;
  category: 'weather' | 'satellite' | 'geospatial' | 'ai' | 'database' | 'ml';
  status: 'connected' | 'requires_key' | 'requires_dataset' | 'degraded';
  detail: string;
  lastCheckedAt: string;
}

export interface BriefingResult {
  districtName: string;
  generatedAt: string;
  model: string;
  reportMarkdown: string;
  sourcesUsed: string[];
}
