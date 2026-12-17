import fs from 'fs';
import path from 'path';
import type { NearestStationResult, PakistanDistrict, PoliceStation, StationsResponse } from '../src/types/sovereign.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CUSTOM_DATASET_FILE = path.join(DATA_DIR, 'custom_police_stations.json');
const BUNDLED_CSV_FILE = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'police_stations_clean_137daba9.csv',
);
const OSM_CACHE_FILE = path.join(DATA_DIR, 'osm_police_cache.json');

let bundledStationsCache: PoliceStation[] | null = null;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function splitCsvRow(row: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvPoliceDataset(
  csvText: string,
  source: PoliceStation['source'] = 'uploaded_dataset',
): PoliceStation[] {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase().replace(/['"]/g, ''));

  const findCol = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const iName = findCol(['station_name', 'name', 'station', 'ps_name', 'title']);
  const iDistrict = findCol(['district', 'city', 'tehsil']);
  const iProvince = findCol(['province', 'state', 'region']);
  const iLat = findCol(['latitude', 'lat', 'y']);
  const iLon = findCol(['longitude', 'lon', 'lng', 'long', 'x']);
  const iPhone = findCol(['contact', 'phone', 'tel', 'number']);
  const iEmail = findCol(['email', 'mail']);
  const iAddr = findCol(['address', 'location']);

  if (iLat === -1 || iLon === -1) {
    throw new Error('CSV must contain latitude and longitude columns.');
  }

  const parsed: PoliceStation[] = [];
  for (let r = 1; r < lines.length; r++) {
    const row = lines[r];
    if (!row.trim()) continue;
    const cols = splitCsvRow(row);
    const clean = (idx: number) =>
      idx !== -1 && cols[idx] ? cols[idx].replace(/^"|"$/g, '').trim() : '';

    const lat = Number(clean(iLat));
    const lon = Number(clean(iLon));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const district = clean(iDistrict) || 'Unspecified District';
    const rawPhone = clean(iPhone);
    const contactNumber = rawPhone && rawPhone !== '-' ? rawPhone : undefined;
    const rawEmail = clean(iEmail);
    const emailAddress = rawEmail && rawEmail.includes('@') ? rawEmail : undefined;

    parsed.push({
      id: `${source === 'bundled_dataset' ? 'pk' : 'ds'}-${r}`,
      name: clean(iName) || `Police Station #${r}`,
      district,
      province: clean(iProvince) || inferProvince(district),
      lat,
      lon,
      source,
      contactNumber,
      emailAddress,
      address: clean(iAddr) || undefined,
    });
  }
  return parsed;
}

function inferProvince(district: string): string {
  const d = district.toLowerCase();
  const kp = [
    'peshawar', 'charsadda', 'nowshera', 'khyber', 'mohmand', 'mardan', 'swabi', 'swat',
    'shangla', 'buner', 'malakand', 'dir', 'chitral', 'abbottabad', 'haripur', 'mansehra',
    'battagram', 'torghar', 'kohistan', 'kolai', 'kohat', 'hangu', 'orakzai', 'kurram',
    'bannu', 'lakki marwat', 'waziristan', 'di khan', 'tank',
  ];
  const sindh = [
    'sukkur', 'khairpur', 'shikarpur', 'badin', 'sujawal', 'thatta', 'karachi', 'hyderabad',
    'larkana', 'dadu', 'jacobabad', 'mirpurkhas', 'nawabshah', 'sanghar', 'ghotki',
  ];
  const balochistan = ['quetta', 'gwadar', 'turbat', 'nasirabad', 'jaffarabad', 'khuzdar'];
  const gb = ['gilgit', 'skardu', 'hunza'];
  const ajk = ['muzaffarabad', 'mirpur'];

  if (kp.some((k) => d.includes(k))) return 'Khyber Pakhtunkhwa';
  if (sindh.some((k) => d.includes(k))) return 'Sindh';
  if (balochistan.some((k) => d.includes(k))) return 'Balochistan';
  if (gb.some((k) => d.includes(k))) return 'Gilgit-Baltistan';
  if (ajk.some((k) => d.includes(k))) return 'Azad Jammu & Kashmir';
  if (d.includes('islamabad')) return 'Islamabad Capital Territory';
  return 'Punjab';
}

export function loadBundledStations(): PoliceStation[] {
  if (bundledStationsCache) return bundledStationsCache;
  try {
    if (fs.existsSync(BUNDLED_CSV_FILE)) {
      const csvText = fs.readFileSync(BUNDLED_CSV_FILE, 'utf-8');
      bundledStationsCache = parseCsvPoliceDataset(csvText, 'bundled_dataset');
      return bundledStationsCache;
    }
  } catch {
    // ignore
  }
  return [];
}

export function loadCustomStations(): PoliceStation[] {
  try {
    if (fs.existsSync(CUSTOM_DATASET_FILE)) {
      const raw = fs.readFileSync(CUSTOM_DATASET_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore corrupt file
  }
  return loadBundledStations();
}

export function saveCustomStations(stations: PoliceStation[]): void {
  ensureDataDir();
  fs.writeFileSync(CUSTOM_DATASET_FILE, JSON.stringify(stations, null, 2), 'utf-8');
}

export function getMergedDistricts(baseDistricts: PakistanDistrict[]): PakistanDistrict[] {
  const stations = loadCustomStations();
  const byId = new Map<string, PakistanDistrict>();
  const byName = new Map<string, PakistanDistrict>();

  for (const d of baseDistricts) {
    byId.set(d.id, d);
    byName.set(d.name.toLowerCase(), d);
  }

  const grouped = new Map<string, PoliceStation[]>();
  for (const st of stations) {
    const key = st.district.trim();
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(st);
  }

  for (const [distName, list] of grouped.entries()) {
    const lower = distName.toLowerCase();
    const altMatch =
      byName.get(lower) ||
      (lower === 'di khan' ? byName.get('dera ismail khan') : undefined);
    if (altMatch) continue;

    const avgLat = list.reduce((s, x) => s + x.lat, 0) / list.length;
    const avgLon = list.reduce((s, x) => s + x.lon, 0) / list.length;
    const id = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    if (!byId.has(id)) {
      const created: PakistanDistrict = {
        id,
        name: distName,
        province: list[0]?.province || inferProvince(distName),
        lat: Number(avgLat.toFixed(4)),
        lon: Number(avgLon.toFixed(4)),
        regionType: 'urban',
      };
      byId.set(id, created);
      byName.set(lower, created);
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

interface OsmCache {
  fetchedAt: string;
  stationsByRegion: Record<string, PoliceStation[]>;
}

function loadOsmCache(): OsmCache {
  try {
    if (fs.existsSync(OSM_CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(OSM_CACHE_FILE, 'utf-8'));
    }
  } catch {
    // ignore
  }
  return { fetchedAt: '', stationsByRegion: {} };
}

function saveOsmCache(cache: OsmCache): void {
  ensureDataDir();
  fs.writeFileSync(OSM_CACHE_FILE, JSON.stringify(cache), 'utf-8');
}

export async function queryOsmPoliceNear(
  districtName: string,
  province: string,
  lat: number,
  lon: number,
  radiusMeters = 35000,
): Promise<PoliceStation[]> {
  const cacheKey = `${districtName.toLowerCase()}-${radiusMeters}`;
  const cache = loadOsmCache();
  if (cache.stationsByRegion[cacheKey]?.length) {
    return cache.stationsByRegion[cacheKey];
  }

  const query = `[out:json][timeout:12];(node["amenity"="police"](around:${radiusMeters},${lat},${lon});way["amenity"="police"](around:${radiusMeters},${lat},${lon}););out center 120;`;

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(query)}`,
    signal: AbortSignal.timeout(13000),
  });

  if (!res.ok) {
    throw new Error(`Overpass API returned HTTP ${res.status}`);
  }

  const json = await res.json();
  const elements: any[] = json.elements ?? [];
  const stations: PoliceStation[] = [];
  const seen = new Set<string>();

  for (const el of elements) {
    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    if (!Number.isFinite(elLat) || !Number.isFinite(elLon)) continue;
    const tags = el.tags ?? {};
    const name: string = tags.name || tags['name:en'] || 'Police Station (OpenStreetMap)';
    const key = `${name}-${Number(elLat).toFixed(4)}-${Number(elLon).toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    stations.push({
      id: `osm-${el.type}-${el.id}`,
      name,
      district: tags['addr:district'] || tags['addr:city'] || districtName,
      province: tags['addr:province'] || province,
      lat: Number(elLat),
      lon: Number(elLon),
      source: 'osm_overpass',
      address: tags['addr:full'] || tags['addr:street'] || undefined,
    });
  }

  cache.fetchedAt = new Date().toISOString();
  cache.stationsByRegion[cacheKey] = stations;
  saveOsmCache(cache);
  return stations;
}

export async function getStationsForContext(
  districtName: string,
  province: string,
  lat: number,
  lon: number,
): Promise<StationsResponse> {
  const datasetStations = loadCustomStations();
  if (datasetStations.length > 0) {
    const districtsSet = new Set(datasetStations.map((s) => s.district));
    const source = datasetStations[0]?.source === 'uploaded_dataset' ? 'uploaded_dataset' : 'bundled_dataset';
    return {
      fetchedAt: new Date().toISOString(),
      source,
      totalCount: datasetStations.length,
      districtsCovered: districtsSet.size,
      stations: datasetStations,
      notice: `Loaded ${datasetStations.length} police stations across ${districtsSet.size} districts from Sovereign-Shield national police dataset.`,
    };
  }

  try {
    const osmStations = await queryOsmPoliceNear(districtName, province, lat, lon, 35000);
    const districtsSet = new Set(osmStations.map((s) => s.district));
    return {
      fetchedAt: new Date().toISOString(),
      source: 'osm_overpass',
      totalCount: osmStations.length,
      districtsCovered: districtsSet.size,
      stations: osmStations,
      notice: `Live OpenStreetMap Overpass query around ${districtName} (35 km radius).`,
    };
  } catch (err) {
    return {
      fetchedAt: new Date().toISOString(),
      source: 'osm_overpass',
      totalCount: 0,
      districtsCovered: 0,
      stations: [],
      notice: `OpenStreetMap Overpass query unavailable (${err instanceof Error ? err.message : 'timeout'}).`,
    };
  }
}

export function findNearestStations(
  stations: PoliceStation[],
  lat: number,
  lon: number,
  limit = 3,
): NearestStationResult[] {
  return stations
    .map((station) => ({
      station,
      straightLineKm: Number(haversineKm(lat, lon, station.lat, station.lon).toFixed(2)),
    }))
    .sort((a, b) => a.straightLineKm - b.straightLineKm)
    .slice(0, limit);
}

export async function fetchRoadRoute(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number,
): Promise<{ distanceKm: number; durationMin: number; geometry: [number, number][] } | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLon},${fromLat};${toLon},${toLat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const data = await res.json();
    const route = data.routes?.[0];
    if (!route) return null;
    const coords: [number, number][] = (route.geometry?.coordinates ?? []).map(
      ([lon, lat]: [number, number]) => [lat, lon],
    );
    return {
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMin: Number((route.duration / 60).toFixed(1)),
      geometry: coords,
    };
  } catch {
    return null;
  }
}
