import type { NearestStationResult, PoliceStation, ThreatLevel } from '../types/sovereign.ts';

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestThreeStations(
  stations: PoliceStation[],
  lat: number,
  lon: number,
): NearestStationResult[] {
  return stations
    .map((station) => ({
      station,
      straightLineKm: Number(haversineKm(lat, lon, station.lat, station.lon).toFixed(2)),
    }))
    .sort((a, b) => a.straightLineKm - b.straightLineKm)
    .slice(0, 3);
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function threatLabel(level: ThreatLevel): string {
  switch (level) {
    case 'high':
      return 'High Advisory';
    case 'elevated':
      return 'Elevated';
    case 'low':
      return 'Nominal';
    default:
      return 'Unavailable';
  }
}

export function threatColorClasses(level: ThreatLevel): {
  text: string;
  dot: string;
  border: string;
} {
  switch (level) {
    case 'high':
      return {
        text: 'text-red-400',
        dot: 'bg-red-500',
        border: 'border-red-500/30',
      };
    case 'elevated':
      return {
        text: 'text-amber-400',
        dot: 'bg-amber-500',
        border: 'border-amber-500/30',
      };
    case 'low':
      return {
        text: 'text-emerald-400',
        dot: 'bg-emerald-500',
        border: 'border-emerald-500/30',
      };
    default:
      return {
        text: 'text-slate-400',
        dot: 'bg-slate-500',
        border: 'border-slate-700',
      };
  }
}
