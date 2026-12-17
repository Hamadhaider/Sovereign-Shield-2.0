import type { SatelliteFeedResponse, SatelliteObservation } from '../src/types/sovereign.ts';

// Pakistan national bounding box [minLon, minLat, maxLon, maxLat]
const PK_BBOX = {
  minLon: 60.8,
  minLat: 23.6,
  maxLon: 77.8,
  maxLat: 37.1,
};

function parseFirmsCsv(csvText: string): SatelliteObservation[] {
  const lines = csvText.trim().split('\n');
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  const idx = (name: string) => headers.indexOf(name);

  const iLat = idx('latitude');
  const iLon = idx('longitude');
  const iBright = idx('bright_ti4') !== -1 ? idx('bright_ti4') : idx('brightness');
  const iDate = idx('acq_date');
  const iTime = idx('acq_time');
  const iSat = idx('satellite');
  const iConf = idx('confidence');
  const iFrp = idx('frp');

  const results: SatelliteObservation[] = [];
  for (let r = 1; r < lines.length && results.length < 250; r++) {
    const cols = lines[r].split(',');
    if (cols.length < 5) continue;
    const lat = Number(cols[iLat]);
    const lon = Number(cols[iLon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const acqDate = cols[iDate] ?? '';
    const rawTime = (cols[iTime] ?? '0000').padStart(4, '0');
    const observedAt = acqDate
      ? `${acqDate}T${rawTime.slice(0, 2)}:${rawTime.slice(2, 4)}:00Z`
      : new Date().toISOString();

    const frp = iFrp !== -1 ? Number(cols[iFrp]) : undefined;
    const conf = iConf !== -1 ? cols[iConf]?.trim() : undefined;
    const severity =
      (frp !== undefined && frp >= 30) || conf === 'h' || conf === 'high'
        ? 'high'
        : frp !== undefined && frp >= 10
          ? 'elevated'
          : 'low';

    results.push({
      id: `firms-${r}-${lat.toFixed(3)}-${lon.toFixed(3)}`,
      title: `VIIRS Thermal Anomaly (${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E)`,
      hazardType: 'thermal_anomaly',
      severity,
      lat,
      lon,
      observedAt,
      isHistorical: false,
      source: 'NASA FIRMS',
      satelliteOrInstrument: cols[iSat] ? `VIIRS ${cols[iSat].trim()}` : 'VIIRS SNPP',
      confidence: conf,
      brightnessK: iBright !== -1 ? Number(cols[iBright]) : undefined,
      frpMw: frp,
    });
  }
  return results;
}

function mapEonetCategory(catId: string): SatelliteObservation['hazardType'] {
  const lower = catId.toLowerCase();
  if (lower.includes('wildfire') || lower.includes('fire')) return 'wildfire';
  if (lower.includes('flood')) return 'flood';
  if (lower.includes('storm') || lower.includes('cyclone')) return 'storm';
  return 'other';
}

export async function fetchSatelliteObservations(): Promise<SatelliteFeedResponse> {
  const observations: SatelliteObservation[] = [];
  const firmsKey = process.env.NASA_FIRMS_MAP_KEY?.trim();
  let firmsConfigured = Boolean(firmsKey);
  let firmsStatusMessage = firmsConfigured
    ? 'NASA FIRMS VIIRS NRT feed active.'
    : 'NASA_FIRMS_MAP_KEY not configured. Displaying NASA EONET natural event observations only; thermal hotspot feed requires a free NASA FIRMS MAP_KEY.';

  if (firmsKey) {
    try {
      const area = `${PK_BBOX.minLon},${PK_BBOX.minLat},${PK_BBOX.maxLon},${PK_BBOX.maxLat}`;
      const firmsUrl = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(
        firmsKey,
      )}/VIIRS_SNPP_NRT/${area}/2`;
      const res = await fetch(firmsUrl, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const csv = await res.text();
        if (csv.includes('Invalid MAP_KEY') || csv.includes('exceeded')) {
          firmsConfigured = false;
          firmsStatusMessage = `NASA FIRMS API notice: ${csv.slice(0, 120)}`;
        } else {
          const parsed = parseFirmsCsv(csv);
          observations.push(...parsed);
          firmsStatusMessage = `NASA FIRMS VIIRS NRT returned ${parsed.length} observation(s) over the past 48 hours.`;
        }
      } else {
        firmsStatusMessage = `NASA FIRMS endpoint returned HTTP ${res.status}.`;
      }
    } catch (err) {
      firmsStatusMessage = `NASA FIRMS request failed: ${err instanceof Error ? err.message : 'timeout'}.`;
    }
  }

  // Always query NASA EONET v3 (no key required) for Pakistan region open + recent closed events
  try {
    const bboxParam = `${PK_BBOX.minLon},${PK_BBOX.maxLat},${PK_BBOX.maxLon},${PK_BBOX.minLat}`;
    const eonetUrl = `https://eonet.gsfc.nasa.gov/api/v3/events?bbox=${bboxParam}&limit=40&days=180`;
    const res = await fetch(eonetUrl, { signal: AbortSignal.timeout(9000) });
    if (res.ok) {
      const data = await res.json();
      const events: any[] = data.events ?? [];
      for (const ev of events) {
        const latestGeo = ev.geometry?.[ev.geometry.length - 1];
        if (!latestGeo || !Array.isArray(latestGeo.coordinates)) continue;
        const [lon, lat] = latestGeo.coordinates;
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const catId = ev.categories?.[0]?.id ?? 'other';
        const isClosed = Boolean(ev.closed);

        observations.push({
          id: `eonet-${ev.id}`,
          title: ev.title ?? 'NASA EONET Event',
          hazardType: mapEonetCategory(catId),
          severity: isClosed ? 'low' : 'elevated',
          lat: Number(lat),
          lon: Number(lon),
          observedAt: latestGeo.date ?? new Date().toISOString(),
          isHistorical: isClosed,
          source: 'NASA EONET',
          satelliteOrInstrument: ev.sources?.[0]?.id ?? 'NASA Earth Observatory',
          link: ev.link,
        });
      }
    }
  } catch {
    // Graceful degradation if EONET is unreachable
  }

  return {
    fetchedAt: new Date().toISOString(),
    firmsConfigured,
    firmsStatusMessage,
    observations,
  };
}
