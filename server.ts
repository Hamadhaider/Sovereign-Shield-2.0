import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { PAKISTAN_DISTRICTS } from './server/districts.ts';
import { fetchDistrictWeather, fetchEra5History } from './server/weatherService.ts';
import { fetchSatelliteObservations } from './server/satelliteService.ts';
import {
  fetchRoadRoute,
  findNearestStations,
  getMergedDistricts,
  getStationsForContext,
  loadCustomStations,
  parseCsvPoliceDataset,
  saveCustomStations,
} from './server/infrastructureService.ts';
import {
  createCommunityReport,
  listCommunityReports,
  updateReportStatus,
} from './server/reportsService.ts';
import { generateDisasterBriefing } from './server/geminiService.ts';
import {
  clearForestCache,
  isForestRuntimeAvailable,
  runRandomForestPrediction,
} from './server/mlInferenceService.ts';
import type {
  IntegrationStatusItem,
  MlAlgorithmMetrics,
  MlModelMeta,
  MlStatusResponse,
  PoliceStation,
} from './src/types/sovereign.ts';

const PORT = 3000;
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'ml', 'artifacts');
const BUNDLED_METRICS_FILES: Record<'flood' | 'wildfire', string> = {
  flood: path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'flood_metrics_062a9ec9.json'),
  wildfire: path.resolve(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'wildfire_metrics_03f4e862.json',
  ),
};

function normalizeAlgoMetrics(raw: any): MlAlgorithmMetrics {
  if (!raw || typeof raw !== 'object') {
    return {
      accuracy: null,
      precision: null,
      recall: null,
      f1Score: null,
      rocAuc: null,
      confusionMatrix: null,
    };
  }
  return {
    accuracy: typeof raw.accuracy === 'number' ? raw.accuracy : null,
    precision: typeof raw.precision === 'number' ? raw.precision : null,
    recall: typeof raw.recall === 'number' ? raw.recall : null,
    f1Score: typeof raw.f1_score === 'number' ? raw.f1_score : typeof raw.f1Score === 'number' ? raw.f1Score : null,
    rocAuc: typeof raw.roc_auc === 'number' ? raw.roc_auc : typeof raw.rocAuc === 'number' ? raw.rocAuc : null,
    confusionMatrix: Array.isArray(raw.confusion_matrix)
      ? raw.confusion_matrix
      : Array.isArray(raw.confusionMatrix)
        ? raw.confusionMatrix
        : null,
  };
}

function buildModelMeta(
  id: 'flood' | 'wildfire',
  name: string,
  requiredDataset: string,
  rawMeta: any,
): MlModelMeta {
  if (!rawMeta) {
    return {
      id,
      name,
      status: 'not_trained',
      reason: `Awaiting labeled historical Pakistan ${id} dataset and Python ML dependencies.`,
      requiredDataset,
      bestModel: null,
      trainRows: null,
      testRows: null,
      algorithms: ['Random Forest', 'XGBoost'],
      features: [],
      featureImportance: {},
      metrics: normalizeAlgoMetrics(null),
      modelComparison: {},
    };
  }

  const bestModel = typeof rawMeta.best_model === 'string' ? rawMeta.best_model : 'random_forest';
  const rawModels = rawMeta.models ?? rawMeta.evaluation ?? {};
  const modelComparison: Record<string, MlAlgorithmMetrics> = {};
  for (const [algoKey, algoVal] of Object.entries(rawModels)) {
    modelComparison[algoKey] = normalizeAlgoMetrics(algoVal);
  }

  const primaryRaw = rawMeta.metrics ?? rawModels[bestModel];
  const primaryMetrics = normalizeAlgoMetrics(primaryRaw);

  let featureImportance: Record<string, number> = {};
  if (rawMeta.feature_importance && typeof rawMeta.feature_importance === 'object') {
    featureImportance = rawMeta.feature_importance;
  } else if (rawModels[bestModel]?.shap_global_importance) {
    featureImportance = rawModels[bestModel].shap_global_importance;
  }

  const trainRows = typeof rawMeta.train_rows === 'number' ? rawMeta.train_rows : null;
  const testRows = typeof rawMeta.test_rows === 'number' ? rawMeta.test_rows : null;
  const bestLabel = bestModel === 'random_forest' ? 'Random Forest' : bestModel === 'xgboost' ? 'XGBoost' : bestModel;

  return {
    id,
    name,
    status: 'trained',
    reason: `Trained (${bestLabel}) on ${trainRows ?? '—'} train / ${testRows ?? '—'} test rows.`,
    requiredDataset,
    bestModel,
    trainRows,
    testRows,
    algorithms: ['Random Forest', 'XGBoost'],
    features: Array.isArray(rawMeta.features)
      ? rawMeta.features
      : Array.isArray(rawMeta.feature_columns)
        ? rawMeta.feature_columns
        : Object.keys(featureImportance),
    featureImportance,
    metrics: primaryMetrics,
    modelComparison,
  };
}

function getMlStatus(): MlStatusResponse {
  let pythonAvailable = false;
  let packagesInstalled = {
    pandas: false,
    numpy: false,
    scikitLearn: false,
    xgboost: false,
    shap: false,
  };

  try {
    const out = execSync(
      'python3 -c "import json; mods=[\'pandas\',\'numpy\',\'sklearn\',\'xgboost\',\'shap\']; res={m:False for m in mods}; \nfor m in mods:\n try:\n  __import__(m); res[m]=True\n except Exception:\n  pass\nprint(json.dumps(res))"',
      { timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] },
    )
      .toString()
      .trim();
    const parsed = JSON.parse(out);
    pythonAvailable = true;
    packagesInstalled = {
      pandas: Boolean(parsed.pandas),
      numpy: Boolean(parsed.numpy),
      scikitLearn: Boolean(parsed.sklearn),
      xgboost: Boolean(parsed.xgboost),
      shap: Boolean(parsed.shap),
    };
  } catch {
    pythonAvailable = false;
  }

  const readMetrics = (task: 'flood' | 'wildfire') => {
    const candidates = [
      path.join(ARTIFACTS_DIR, `${task}_metrics.json`),
      BUNDLED_METRICS_FILES[task],
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) {
        try {
          return JSON.parse(fs.readFileSync(file, 'utf-8'));
        } catch {
          // try next
        }
      }
    }
    return null;
  };

  const floodMeta = readMetrics('flood');
  const fireMeta = readMetrics('wildfire');

  const inferenceRuntimeAvailable =
    isForestRuntimeAvailable() ||
    (pythonAvailable && packagesInstalled.scikitLearn && packagesInstalled.xgboost);

  return {
    pythonAvailable,
    inferenceRuntimeAvailable,
    packagesInstalled,
    pipelineScriptPath: 'ml/train_pipeline.py',
    models: [
      buildModelMeta(
        'flood',
        'Flood Risk Classifier',
        'CSV with date, district, precip_mm, precip_3d_sum, precip_7d_sum, temp_max_c, humidity_pct, river_discharge_m3s, elevation_m, flood_occurred (0/1)',
        floodMeta,
      ),
      buildModelMeta(
        'wildfire',
        'Wildfire Risk Classifier',
        'CSV with date, district, temp_max_c, humidity_pct, wind_speed_kmh, precip_7d_sum, elevation_m, fire_occurred (0/1)',
        fireMeta,
      ),
    ],
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/tiles/:mode/:z/:x/:y.png', async (req, res) => {
    const mode = req.params.mode === 'street' ? 'street' : 'dark';
    const z = Number(req.params.z);
    const x = Number(req.params.x);
    const y = Number(req.params.y);

    if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 0 || z > 19) {
      return res.status(400).end();
    }

    const candidates =
      mode === 'dark'
        ? [
            `https://a.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`,
            `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`,
          ]
        : [
            `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
            `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`,
          ];

    for (const tileUrl of candidates) {
      try {
        const upstream = await fetch(tileUrl, {
          headers: { 'User-Agent': 'Sovereign-Shield/2.0 (Climate Intelligence)' },
          signal: AbortSignal.timeout(6000),
        });
        const contentType = upstream.headers.get('content-type') || '';
        if (upstream.ok && contentType.startsWith('image/')) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.setHeader('Content-Type', contentType);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.send(buf);
        }
      } catch {
        // Try next tile provider
      }
    }

    return res.status(502).end();
  });

  app.get('/api/districts', (_req, res) => {
    res.json({ districts: getMergedDistricts(PAKISTAN_DISTRICTS) });
  });

  app.get('/api/weather', async (req, res) => {
    try {
      const allDistricts = getMergedDistricts(PAKISTAN_DISTRICTS);
      const districtId = String(req.query.districtId ?? 'islamabad');
      const district = allDistricts.find((d) => d.id === districtId) ?? allDistricts[0];
      const snapshot = await fetchDistrictWeather(district);
      res.json(snapshot);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch weather data',
      });
    }
  });

  app.get('/api/satellite', async (_req, res) => {
    try {
      const feed = await fetchSatelliteObservations();
      res.json(feed);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch satellite observations',
      });
    }
  });

  app.get('/api/stations', async (req, res) => {
    try {
      const allDistricts = getMergedDistricts(PAKISTAN_DISTRICTS);
      const districtId = String(req.query.districtId ?? 'islamabad');
      const district = allDistricts.find((d) => d.id === districtId) ?? allDistricts[0];
      const data = await getStationsForContext(
        district.name,
        district.province,
        district.lat,
        district.lon,
      );
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to load police station dataset',
      });
    }
  });

  app.post('/api/stations/import', (req, res) => {
    try {
      const { csvText, stationsJson } = req.body ?? {};
      let parsed: PoliceStation[] = [];
      if (typeof csvText === 'string' && csvText.trim()) {
        parsed = parseCsvPoliceDataset(csvText);
      } else if (Array.isArray(stationsJson)) {
        parsed = stationsJson
          .filter((s) => Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon)))
          .map((s, idx) => ({
            id: String(s.id ?? `ds-${idx + 1}`),
            name: String(s.name ?? `Police Station #${idx + 1}`),
            district: String(s.district ?? 'Unspecified'),
            province: String(s.province ?? 'Pakistan'),
            lat: Number(s.lat),
            lon: Number(s.lon),
            source: 'uploaded_dataset' as const,
            address: s.address ? String(s.address) : undefined,
          }));
      } else {
        return res.status(400).json({ error: 'Provide either csvText or stationsJson array.' });
      }

      if (parsed.length === 0) {
        return res.status(400).json({ error: 'No valid station coordinates found in uploaded file.' });
      }

      saveCustomStations(parsed);
      const districtsCovered = new Set(parsed.map((s) => s.district)).size;
      res.json({
        ok: true,
        importedCount: parsed.length,
        districtsCovered,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to parse uploaded dataset',
      });
    }
  });

  app.get('/api/stations/route', async (req, res) => {
    const fromLat = Number(req.query.fromLat);
    const fromLon = Number(req.query.fromLon);
    const toLat = Number(req.query.toLat);
    const toLon = Number(req.query.toLon);

    if (
      !Number.isFinite(fromLat) ||
      !Number.isFinite(fromLon) ||
      !Number.isFinite(toLat) ||
      !Number.isFinite(toLon)
    ) {
      return res.status(400).json({ error: 'Valid coordinates required.' });
    }

    const route = await fetchRoadRoute(fromLat, fromLon, toLat, toLon);
    if (!route) {
      return res.status(404).json({
        error: 'Road routing unavailable for this segment; using straight-line geographic distance.',
      });
    }
    res.json(route);
  });

  app.get('/api/history', async (req, res) => {
    try {
      const allDistricts = getMergedDistricts(PAKISTAN_DISTRICTS);
      const districtId = String(req.query.districtId ?? 'islamabad');
      const district = allDistricts.find((d) => d.id === districtId) ?? allDistricts[0];

      const today = new Date();
      const endDefault = new Date(today.getTime() - 5 * 86400000).toISOString().slice(0, 10);
      const startDefault = new Date(today.getTime() - 35 * 86400000).toISOString().slice(0, 10);

      const startDate = String(req.query.startDate ?? startDefault);
      const endDate = String(req.query.endDate ?? endDefault);

      const history = await fetchEra5History(district, startDate, endDate);
      res.json(history);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch ERA5 historical records',
      });
    }
  });

  app.get('/api/reports', (_req, res) => {
    res.json({ reports: listCommunityReports() });
  });

  app.post('/api/reports', async (req, res) => {
    try {
      const clientKey = req.ip || 'local';
      const report = await createCommunityReport(clientKey, req.body);
      res.status(201).json({ report });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid hazard report submission',
      });
    }
  });

  app.patch('/api/reports/:id', (req, res) => {
    const status = req.body?.status;
    if (!['pending', 'verified', 'flagged'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const updated = updateReportStatus(req.params.id, status);
    if (!updated) {
      return res.status(404).json({ error: 'Report not found' });
    }
    res.json({ report: updated });
  });

  app.get('/api/ml/status', (_req, res) => {
    res.json(getMlStatus());
  });

  app.post('/api/ml/import', (req, res) => {
    try {
      const payload = req.body;
      if (
        payload?.model_type === 'random_forest_classifier' &&
        Array.isArray(payload?.trees) &&
        Array.isArray(payload?.features)
      ) {
        const inferredTask: 'flood' | 'wildfire' = payload.features.includes('river_discharge_m3s')
          ? 'flood'
          : 'wildfire';
        fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
        fs.writeFileSync(
          path.join(ARTIFACTS_DIR, `${inferredTask}_forest.json`),
          JSON.stringify(payload),
          'utf-8',
        );
        clearForestCache(inferredTask);
        return res.json({ ok: true, task: inferredTask, artifactType: 'forest', status: getMlStatus() });
      }

      const task = payload?.task === 'flood' || payload?.task === 'wildfire' ? payload.task : null;
      if (!task) {
        return res.status(400).json({ error: 'Metrics JSON must specify task: "flood" or "wildfire".' });
      }
      fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(ARTIFACTS_DIR, `${task}_metrics.json`),
        JSON.stringify(payload, null, 2),
        'utf-8',
      );
      res.json({ ok: true, task, status: getMlStatus() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid ML artifact JSON',
      });
    }
  });

  app.post('/api/ml/predict', (req, res) => {
    try {
      const body = req.body ?? {};
      const allDistricts = getMergedDistricts(PAKISTAN_DISTRICTS);
      const districtName = String(body.districtName ?? 'Islamabad');
      const toNum = (v: unknown, fallback: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
      };

      const prediction = runRandomForestPrediction({
        districtName,
        allDistrictNames: allDistricts.map((d) => d.name),
        precipMm: toNum(body.precipMm, 0),
        precip3dSum: toNum(body.precip3dSum, 0),
        precip7dSum: toNum(body.precip7dSum, 0),
        tempMaxC: toNum(body.tempMaxC, 28),
        humidityPct: toNum(body.humidityPct, 45),
        windSpeedKmh: toNum(body.windSpeedKmh, 12),
        riverDischargeM3s: toNum(body.riverDischargeM3s, 0),
        elevationM: toNum(body.elevationM, 500),
      });

      res.json(prediction);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to run ML inference',
      });
    }
  });

  app.get('/api/integrations', (_req, res) => {
    const now = new Date().toISOString();
    const customStations = loadCustomStations();
    const ml = getMlStatus();
    const anyTrained = ml.models.some((m) => m.status === 'trained');

    const items: IntegrationStatusItem[] = [
      {
        id: 'open-meteo',
        name: 'Open-Meteo Weather & GloFAS Flood',
        category: 'weather',
        status: 'connected',
        detail: 'Live meteorological forecasts, Copernicus DEM elevation, and GloFAS river discharge (no API key required).',
        lastCheckedAt: now,
      },
      {
        id: 'era5',
        name: 'ERA5 Historical Climate Archive',
        category: 'weather',
        status: 'connected',
        detail: 'Reanalysis historical daily records via Open-Meteo Archive API.',
        lastCheckedAt: now,
      },
      {
        id: 'nasa-eonet',
        name: 'NASA EONET Earth Observatory',
        category: 'satellite',
        status: 'connected',
        detail: 'Natural event tracking filtered to Pakistan bounding coordinates.',
        lastCheckedAt: now,
      },
      {
        id: 'nasa-firms',
        name: 'NASA FIRMS Active Fire / Thermal',
        category: 'satellite',
        status: process.env.NASA_FIRMS_MAP_KEY ? 'connected' : 'requires_key',
        detail: process.env.NASA_FIRMS_MAP_KEY
          ? 'VIIRS SNPP near-real-time thermal anomaly feed configured.'
          : 'Requires NASA_FIRMS_MAP_KEY environment variable for VIIRS thermal hotspots.',
        lastCheckedAt: now,
      },
      {
        id: 'osm-overpass',
        name: 'OpenStreetMap Overpass & OSRM',
        category: 'geospatial',
        status: 'connected',
        detail: 'Live district police station lookup and road routing fallback.',
        lastCheckedAt: now,
      },
      {
        id: 'police-dataset',
        name: 'National Police Station Dataset (645 Stations / 66 Districts)',
        category: 'geospatial',
        status: customStations.length > 0 ? 'connected' : 'requires_dataset',
        detail:
          customStations.length > 0
            ? `${customStations.length} stations loaded across ${new Set(customStations.map((s) => s.district)).size} districts.`
            : 'Using live OpenStreetMap Overpass queries.',
        lastCheckedAt: now,
      },
      {
        id: 'gemini',
        name: 'Gemini AI Disaster Briefing',
        category: 'ai',
        status: process.env.GEMINI_API_KEY ? 'connected' : 'requires_key',
        detail: process.env.GEMINI_API_KEY
          ? 'Server-side Gemini API configured for grounded disaster intelligence reports.'
          : 'Requires GEMINI_API_KEY in environment secrets.',
        lastCheckedAt: now,
      },
      {
        id: 'ml-pipeline',
        name: 'Scikit-Learn & XGBoost Risk Models',
        category: 'ml',
        status: anyTrained ? 'connected' : 'requires_dataset',
        detail: anyTrained
          ? `Trained evaluation artifacts loaded (${ml.models
              .filter((m) => m.status === 'trained')
              .map((m) => `${m.id}: F1 ${m.metrics.f1Score?.toFixed(3) ?? '—'}`)
              .join(', ')}).`
          : 'Pipeline script ready (ml/train_pipeline.py); awaiting labeled historical training datasets & Python ML packages.',
        lastCheckedAt: now,
      },
      {
        id: 'supabase',
        name: 'Supabase Database & Storage',
        category: 'database',
        status: process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY ? 'connected' : 'requires_key',
        detail:
          process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY
            ? 'Supabase REST persistence active alongside local fallback.'
            : 'Using local server JSON persistence; set SUPABASE_URL & SUPABASE_ANON_KEY for cloud sync.',
        lastCheckedAt: now,
      },
    ];

    res.json({ integrations: items });
  });

  app.post('/api/briefing', async (req, res) => {
    try {
      const allDistricts = getMergedDistricts(PAKISTAN_DISTRICTS);
      const districtId = String(req.body?.districtId ?? 'islamabad');
      const district = allDistricts.find((d) => d.id === districtId) ?? allDistricts[0];

      const [weather, satFeed, stationFeed] = await Promise.all([
        fetchDistrictWeather(district).catch(() => null),
        fetchSatelliteObservations().catch(() => ({ observations: [] })),
        getStationsForContext(district.name, district.province, district.lat, district.lon).catch(
          () => ({ stations: [] }),
        ),
      ]);

      const nearestStations = findNearestStations(
        stationFeed.stations,
        district.lat,
        district.lon,
        3,
      );

      const briefing = await generateDisasterBriefing({
        district,
        weather,
        satelliteObservations: satFeed.observations,
        nearestStations,
        reports: listCommunityReports(),
        mlStatus: getMlStatus(),
      });

      res.json(briefing);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate AI briefing';
      const statusCode = msg.includes('GEMINI_API_KEY') ? 400 : 502;
      res.status(statusCode).json({ error: msg });
    }
  });

  // Mount Vite middleware in dev or serve built assets in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sovereign-Shield server listening on http://localhost:${PORT}`);
  });
}

startServer();
