import fs from 'fs';
import path from 'path';
import type { ThreatLevel } from '../src/types/sovereign.ts';

interface TreeNode {
  id: number;
  leaf: boolean;
  feature?: string;
  threshold?: number;
  left?: number;
  right?: number;
  prob?: number;
}

interface ForestArtifact {
  model_type: string;
  n_trees: number;
  features: string[];
  trees: TreeNode[][];
}

const ARTIFACTS_DIR = path.resolve(process.cwd(), 'ml', 'artifacts');
const BUNDLED_FOREST_FILES: Record<'flood' | 'wildfire', string> = {
  flood: path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'flood_forest_88916c55.json'),
  wildfire: path.resolve(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'wildfire_forest_25e8eec3.json',
  ),
};

const forestCache: Partial<Record<'flood' | 'wildfire', ForestArtifact>> = {};

export function clearForestCache(task?: 'flood' | 'wildfire'): void {
  if (task) {
    delete forestCache[task];
  } else {
    delete forestCache.flood;
    delete forestCache.wildfire;
  }
}

export function loadForestModel(task: 'flood' | 'wildfire'): ForestArtifact | null {
  if (forestCache[task]) return forestCache[task]!;

  const candidates = [
    path.join(ARTIFACTS_DIR, `${task}_forest.json`),
    BUNDLED_FOREST_FILES[task],
  ];

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as ForestArtifact;
      if (Array.isArray(parsed?.trees) && parsed.trees.length > 0 && Array.isArray(parsed.features)) {
        forestCache[task] = parsed;
        return parsed;
      }
    } catch {
      // try next candidate
    }
  }

  return null;
}

export function isForestRuntimeAvailable(): boolean {
  return Boolean(loadForestModel('flood') || loadForestModel('wildfire'));
}

function evaluateTree(tree: TreeNode[], features: Record<string, number>): number {
  let idx = 0;
  let steps = 0;
  const maxSteps = tree.length + 1;

  while (steps < maxSteps) {
    const node = tree[idx];
    if (!node) break;
    if (node.leaf) {
      return typeof node.prob === 'number' ? node.prob : 0;
    }
    const featVal = node.feature ? (features[node.feature] ?? 0) : 0;
    const threshold = node.threshold ?? 0;
    const nextIdx = featVal <= threshold ? node.left : node.right;
    if (typeof nextIdx !== 'number' || nextIdx < 0 || nextIdx >= tree.length) {
      break;
    }
    idx = nextIdx;
    steps += 1;
  }
  return 0;
}

function predictProbability(
  task: 'flood' | 'wildfire',
  features: Record<string, number>,
): { probability: number; treesEvaluated: number } | null {
  const forest = loadForestModel(task);
  if (!forest || forest.trees.length === 0) return null;

  let probSum = 0;
  for (const tree of forest.trees) {
    probSum += evaluateTree(tree, features);
  }
  const probability = probSum / forest.trees.length;
  return {
    probability: Number(Math.min(1, Math.max(0, probability)).toFixed(4)),
    treesEvaluated: forest.trees.length,
  };
}

function probabilityToThreatLevel(prob: number): ThreatLevel {
  if (prob >= 0.65) return 'high';
  if (prob >= 0.35) return 'elevated';
  return 'low';
}

export function computeDistrictCode(districtName: string, allDistrictNames: string[]): number {
  const sorted = [...new Set(allDistrictNames.map((n) => n.trim().toLowerCase()))].sort();
  const idx = sorted.indexOf(districtName.trim().toLowerCase());
  return idx >= 0 ? idx : Math.floor(sorted.length / 2);
}

export interface MlPredictionInput {
  districtName: string;
  allDistrictNames: string[];
  precipMm: number;
  precip3dSum: number;
  precip7dSum: number;
  tempMaxC: number;
  humidityPct: number;
  windSpeedKmh: number;
  riverDischargeM3s: number;
  elevationM: number;
}

export function runRandomForestPrediction(input: MlPredictionInput) {
  const districtCode = computeDistrictCode(input.districtName, input.allDistrictNames);

  const featureVector: Record<string, number> = {
    precip_mm: input.precipMm,
    precip_3d_sum: input.precip3dSum,
    precip_7d_sum: input.precip7dSum,
    temp_max_c: input.tempMaxC,
    humidity_pct: input.humidityPct,
    wind_speed_kmh: input.windSpeedKmh,
    river_discharge_m3s: input.riverDischargeM3s,
    elevation_m: input.elevationM,
    district_code: districtCode,
  };

  const floodRes = predictProbability('flood', featureVector);
  const wildfireRes = predictProbability('wildfire', featureVector);

  return {
    available: Boolean(floodRes || wildfireRes),
    modelType: 'Random Forest Classifier (150 Trees)',
    flood: floodRes
      ? {
          probability: floodRes.probability,
          level: probabilityToThreatLevel(floodRes.probability),
          treesEvaluated: floodRes.treesEvaluated,
        }
      : null,
    wildfire: wildfireRes
      ? {
          probability: wildfireRes.probability,
          level: probabilityToThreatLevel(wildfireRes.probability),
          treesEvaluated: wildfireRes.treesEvaluated,
        }
      : null,
  };
}
