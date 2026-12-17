import type {
  Era5HistoryResponse,
  PakistanDistrict,
  RiverDischargeDay,
  ThreatLevel,
  WeatherForecastDay,
  WeatherSnapshot,
} from '../src/types/sovereign.ts';

const WMO_WEATHER_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

export function decodeWmoCode(code: number): string {
  return WMO_WEATHER_LABELS[code] ?? `Weather code ${code}`;
}

function computeAdvisoryIndicators(
  current: WeatherSnapshot['current'],
  daily: WeatherForecastDay[],
  riverLatest: number | null,
  riverMean: number | null,
): WeatherSnapshot['derivedIndicators'] {
  const next72hRain = daily.slice(0, 3).reduce((sum, d) => sum + (d.precipMm || 0), 0);

  let floodAdvisoryLevel: ThreatLevel = 'low';
  if (
    next72hRain >= 75 ||
    current.precipitationMm >= 25 ||
    (riverLatest !== null && riverMean !== null && riverMean > 0 && riverLatest > riverMean * 2.2)
  ) {
    floodAdvisoryLevel = 'high';
  } else if (
    next72hRain >= 30 ||
    current.precipitationMm >= 8 ||
    (riverLatest !== null && riverMean !== null && riverMean > 0 && riverLatest > riverMean * 1.5)
  ) {
    floodAdvisoryLevel = 'elevated';
  }

  let wildfireAdvisoryLevel: ThreatLevel = 'low';
  if (current.temperatureC >= 38 && current.humidityPct <= 25 && current.windSpeedKmh >= 20) {
    wildfireAdvisoryLevel = 'high';
  } else if (current.temperatureC >= 33 && current.humidityPct <= 35 && next72hRain < 2) {
    wildfireAdvisoryLevel = 'elevated';
  }

  let heatAdvisoryLevel: ThreatLevel = 'low';
  if (current.apparentTemperatureC >= 45 || current.temperatureC >= 43) {
    heatAdvisoryLevel = 'high';
  } else if (current.apparentTemperatureC >= 39 || current.temperatureC >= 38) {
    heatAdvisoryLevel = 'elevated';
  }

  const parts: string[] = [];
  parts.push(`72h forecast rain total: ${next72hRain.toFixed(1)} mm`);
  parts.push(`Current humidity: ${current.humidityPct}%`);
  if (riverLatest !== null) {
    parts.push(`GloFAS river discharge: ${riverLatest.toFixed(1)} m³/s`);
  }

  return {
    floodAdvisoryLevel,
    wildfireAdvisoryLevel,
    heatAdvisoryLevel,
    summary: parts.join(' · '),
  };
}

export async function fetchDistrictWeather(district: PakistanDistrict): Promise<WeatherSnapshot> {
  const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast');
  forecastUrl.searchParams.set('latitude', String(district.lat));
  forecastUrl.searchParams.set('longitude', String(district.lon));
  forecastUrl.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,surface_pressure,wind_speed_10m,wind_gusts_10m',
  );
  forecastUrl.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
  );
  forecastUrl.searchParams.set('timezone', 'Asia/Karachi');
  forecastUrl.searchParams.set('forecast_days', '7');

  const floodUrl = new URL('https://flood-api.open-meteo.com/v1/flood');
  floodUrl.searchParams.set('latitude', String(district.lat));
  floodUrl.searchParams.set('longitude', String(district.lon));
  floodUrl.searchParams.set('daily', 'river_discharge,river_discharge_mean,river_discharge_max');
  floodUrl.searchParams.set('forecast_days', '7');

  const [forecastRes, floodRes] = await Promise.all([
    fetch(forecastUrl.toString(), { signal: AbortSignal.timeout(10000) }),
    fetch(floodUrl.toString(), { signal: AbortSignal.timeout(8000) }).catch(() => null),
  ]);

  if (!forecastRes.ok) {
    throw new Error(`Open-Meteo forecast error: HTTP ${forecastRes.status}`);
  }

  const fData = await forecastRes.json();
  const c = fData.current ?? {};
  const d = fData.daily ?? {};

  const daily: WeatherForecastDay[] = (d.time ?? []).map((date: string, i: number) => {
    const code = Number(d.weather_code?.[i] ?? 0);
    return {
      date,
      tempMaxC: Number(d.temperature_2m_max?.[i] ?? 0),
      tempMinC: Number(d.temperature_2m_min?.[i] ?? 0),
      precipMm: Number(d.precipitation_sum?.[i] ?? 0),
      precipProbPct:
        d.precipitation_probability_max?.[i] != null
          ? Number(d.precipitation_probability_max[i])
          : null,
      windMaxKmh: Number(d.wind_speed_10m_max?.[i] ?? 0),
      weatherCode: code,
      weatherLabel: decodeWmoCode(code),
    };
  });

  let riverDays: RiverDischargeDay[] = [];
  let riverAvailable = false;
  let latestM3s: number | null = null;
  let meanM3s: number | null = null;

  if (floodRes && floodRes.ok) {
    try {
      const flData = await floodRes.json();
      const fd = flData.daily ?? {};
      const times: string[] = fd.time ?? [];
      riverDays = times.map((date, i) => ({
        date,
        dischargeM3s: fd.river_discharge?.[i] ?? null,
        dischargeMeanM3s: fd.river_discharge_mean?.[i] ?? null,
        dischargeMaxM3s: fd.river_discharge_max?.[i] ?? null,
      }));
      const firstValid = riverDays.find((r) => r.dischargeM3s !== null);
      if (firstValid) {
        riverAvailable = true;
        latestM3s = firstValid.dischargeM3s;
        meanM3s = firstValid.dischargeMeanM3s;
      }
    } catch {
      riverAvailable = false;
    }
  }

  const currentCode = Number(c.weather_code ?? 0);
  const current = {
    temperatureC: Number(c.temperature_2m ?? 0),
    apparentTemperatureC: Number(c.apparent_temperature ?? c.temperature_2m ?? 0),
    humidityPct: Number(c.relative_humidity_2m ?? 0),
    precipitationMm: Number(c.precipitation ?? 0),
    rainMm: Number(c.rain ?? 0),
    windSpeedKmh: Number(c.wind_speed_10m ?? 0),
    windGustsKmh: Number(c.wind_gusts_10m ?? 0),
    surfacePressureHpa: Number(c.surface_pressure ?? 1013),
    weatherCode: currentCode,
    weatherLabel: decodeWmoCode(currentCode),
  };

  return {
    districtId: district.id,
    districtName: district.name,
    lat: district.lat,
    lon: district.lon,
    elevationMeters: typeof fData.elevation === 'number' ? fData.elevation : null,
    observedAt: c.time ?? new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    source: 'Open-Meteo Weather & Copernicus DEM 90m',
    current,
    daily,
    riverDischarge: {
      available: riverAvailable,
      source: 'Open-Meteo GloFAS Hydrological Model',
      latestM3s,
      meanM3s,
      days: riverDays,
    },
    derivedIndicators: computeAdvisoryIndicators(current, daily, latestM3s, meanM3s),
  };
}

export async function fetchEra5History(
  district: PakistanDistrict,
  startDate: string,
  endDate: string,
): Promise<Era5HistoryResponse> {
  const archiveUrl = new URL('https://archive-api.open-meteo.com/v1/archive');
  archiveUrl.searchParams.set('latitude', String(district.lat));
  archiveUrl.searchParams.set('longitude', String(district.lon));
  archiveUrl.searchParams.set('start_date', startDate);
  archiveUrl.searchParams.set('end_date', endDate);
  archiveUrl.searchParams.set(
    'daily',
    'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max',
  );
  archiveUrl.searchParams.set('timezone', 'Asia/Karachi');

  const res = await fetch(archiveUrl.toString(), { signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`ERA5 archive error: HTTP ${res.status} ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const d = data.daily ?? {};
  const dates: string[] = d.time ?? [];

  const records = dates.map((date, i) => ({
    date,
    tempMaxC: d.temperature_2m_max?.[i] ?? null,
    tempMinC: d.temperature_2m_min?.[i] ?? null,
    precipMm: d.precipitation_sum?.[i] ?? null,
    windMaxKmh: d.wind_speed_10m_max?.[i] ?? null,
  }));

  return {
    districtId: district.id,
    districtName: district.name,
    startDate,
    endDate,
    source: 'ERA5 Reanalysis via Open-Meteo Historical Archive',
    fetchedAt: new Date().toISOString(),
    records,
  };
}
