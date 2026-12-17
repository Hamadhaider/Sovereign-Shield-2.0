import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { CommunityReport, HazardReportType } from '../src/types/sovereign.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const REPORTS_FILE = path.join(DATA_DIR, 'community_reports.json');

const rateLimitMap = new Map<string, number>();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function listCommunityReports(): CommunityReport[] {
  try {
    if (fs.existsSync(REPORTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(REPORTS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return [];
}

function saveCommunityReports(reports: CommunityReport[]): void {
  ensureDataDir();
  fs.writeFileSync(REPORTS_FILE, JSON.stringify(reports, null, 2), 'utf-8');
}

const SPAM_PATTERNS = [/https?:\/\//i, /buy now/i, /crypto/i, /casino/i, /(.)\1{8,}/i];

export async function createCommunityReport(
  clientKey: string,
  payload: {
    hazardType: HazardReportType;
    district: string;
    lat: number;
    lon: number;
    description: string;
    imageDataUrl?: string;
  },
): Promise<CommunityReport> {
  const now = Date.now();
  const lastSubmit = rateLimitMap.get(clientKey) ?? 0;
  if (now - lastSubmit < 15000) {
    throw new Error('Please wait 15 seconds between hazard report submissions.');
  }

  const desc = payload.description.trim();
  if (desc.length < 10 || desc.length > 1000) {
    throw new Error('Report description must be between 10 and 1000 characters.');
  }
  if (SPAM_PATTERNS.some((re) => re.test(desc))) {
    throw new Error('Report rejected by spam protection filter (links or repeated characters).');
  }
  if (!Number.isFinite(payload.lat) || !Number.isFinite(payload.lon)) {
    throw new Error('Valid latitude and longitude are required.');
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseKey = process.env.SUPABASE_ANON_KEY?.trim();
  let storageBackend: CommunityReport['storageBackend'] = 'local_file';

  const report: CommunityReport = {
    id: crypto.randomUUID(),
    hazardType: payload.hazardType,
    district: payload.district,
    lat: payload.lat,
    lon: payload.lon,
    description: desc,
    imageDataUrl: payload.imageDataUrl,
    reportedAt: new Date().toISOString(),
    status: 'pending',
    storageBackend,
  };

  const isValidSupabaseApiUrl = Boolean(
    supabaseUrl &&
      supabaseKey &&
      /^https:\/\/[a-z0-9-]+\.supabase\.(co|in|net)/i.test(supabaseUrl) &&
      !supabaseUrl.includes('/dashboard/'),
  );

  if (isValidSupabaseApiUrl && supabaseUrl && supabaseKey) {
    try {
      const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/community_reports`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          id: report.id,
          hazard_type: report.hazardType,
          district: report.district,
          lat: report.lat,
          lon: report.lon,
          description: report.description,
          reported_at: report.reportedAt,
          status: report.status,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        report.storageBackend = 'supabase';
      }
    } catch {
      // Fall back to local persistence
    }
  }

  const existing = listCommunityReports();
  existing.unshift(report);
  saveCommunityReports(existing);
  rateLimitMap.set(clientKey, now);

  return report;
}

export function updateReportStatus(
  id: string,
  status: CommunityReport['status'],
): CommunityReport | null {
  const reports = listCommunityReports();
  const idx = reports.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  reports[idx] = { ...reports[idx], status };
  saveCommunityReports(reports);
  return reports[idx];
}
