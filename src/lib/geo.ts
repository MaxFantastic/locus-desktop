import { CoordinateSystem, LatLon, LoopMode, SavedRoute } from "./types";

const EARTH_RADIUS_METERS = 6_371_000.0;
const A = 6378245.0;
const EE = 0.00669342162296594323;
const X_PI = (Math.PI * 3000.0) / 180.0;

export function isOutOfChina(coord: LatLon): boolean {
  return coord.longitude < 72.004 || coord.longitude > 137.8347 || coord.latitude < 0.8293 || coord.latitude > 55.8271;
}

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320.0 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLon(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

function delta(lat: number, lon: number): { dLat: number; dLon: number } {
  let dLat = transformLat(lon - 105.0, lat - 35.0);
  let dLon = transformLon(lon - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * Math.PI);
  dLon = (dLon * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return { dLat, dLon };
}

export function wgs84ToGcj02(coord: LatLon): LatLon {
  if (isOutOfChina(coord)) return coord;
  const { dLat, dLon } = delta(coord.latitude, coord.longitude);
  return { latitude: coord.latitude + dLat, longitude: coord.longitude + dLon };
}

export function gcj02ToWgs84(coord: LatLon): LatLon {
  if (isOutOfChina(coord)) return coord;
  let guessLat = coord.latitude;
  let guessLon = coord.longitude;
  for (let i = 0; i < 4; i++) {
    const shifted = wgs84ToGcj02({ latitude: guessLat, longitude: guessLon });
    const dLat = shifted.latitude - coord.latitude;
    const dLon = shifted.longitude - coord.longitude;
    guessLat -= dLat;
    guessLon -= dLon;
    if (Math.abs(dLat) < 1e-9 && Math.abs(dLon) < 1e-9) break;
  }
  return { latitude: guessLat, longitude: guessLon };
}

export function gcj02ToBd09(coord: LatLon): LatLon {
  const x = coord.longitude;
  const y = coord.latitude;
  const z = Math.sqrt(x * x + y * y) + 0.00002 * Math.sin(y * X_PI);
  const theta = Math.atan2(y, x) + 0.000003 * Math.cos(x * X_PI);
  return { latitude: z * Math.sin(theta) + 0.006, longitude: z * Math.cos(theta) + 0.0065 };
}

export function bd09ToGcj02(coord: LatLon): LatLon {
  const x = coord.longitude - 0.0065;
  const y = coord.latitude - 0.006;
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
  return { latitude: z * Math.sin(theta), longitude: z * Math.cos(theta) };
}

export function convertCoordinate(coord: LatLon, from: CoordinateSystem, to: CoordinateSystem): LatLon {
  if (from === to) return coord;
  let wgs: LatLon;
  if (from === "wgs84") wgs = coord;
  else if (from === "gcj02") wgs = gcj02ToWgs84(coord);
  else wgs = gcj02ToWgs84(bd09ToGcj02(coord));

  if (to === "wgs84") return wgs;
  if (to === "gcj02") return wgs84ToGcj02(wgs);
  return gcj02ToBd09(wgs84ToGcj02(wgs));
}

export function parseCoordinateString(text: string): LatLon | null {
  const normalized = text.trim().replace(/，/g, ",").replace(/;/g, ",");
  const parts = normalized.split(/[,\s]+/).filter(Boolean);
  if (parts.length !== 2) return null;
  const lat = Number(parts[0]);
  const lon = Number(parts[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { latitude: lat, longitude: lon };
}

export function haversineDistance(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function totalDistance(points: LatLon[]): number {
  if (points.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < points.length - 1; i++) {
    sum += haversineDistance(points[i], points[i + 1]);
  }
  return sum;
}

export function cumulativeDistances(points: LatLon[]): number[] {
  if (points.length === 0) return [];
  const res = [0];
  for (let i = 1; i < points.length; i++) {
    res.push(res[i - 1] + haversineDistance(points[i - 1], points[i]));
  }
  return res;
}

export function bearingDegrees(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function interpolateAlongPath(
  points: LatLon[],
  targetMeters: number,
  precomputedCum?: number[]
): { coordinate: LatLon; heading: number; progress: number } {
  if (points.length === 0) return { coordinate: { latitude: 0, longitude: 0 }, heading: 0, progress: 0 };
  if (points.length === 1) return { coordinate: points[0], heading: 0, progress: 0 };

  const cum = precomputedCum && precomputedCum.length === points.length ? precomputedCum : cumulativeDistances(points);
  const total = cum[cum.length - 1];
  if (total <= 0.0001) return { coordinate: points[0], heading: 0, progress: 0 };

  const clamped = Math.min(Math.max(targetMeters, 0), total);
  if (clamped >= total) {
    const last = points.length - 1;
    return {
      coordinate: points[last],
      heading: bearingDegrees(points[last - 1], points[last]),
      progress: 1,
    };
  }

  for (let i = 0; i < points.length - 1; i++) {
    const start = cum[i];
    const end = cum[i + 1];
    const segLen = end - start;
    if (clamped <= end || i === points.length - 2) {
      const t = segLen > 0.0001 ? (clamped - start) / segLen : 0;
      const a = points[i];
      const b = points[i + 1];
      return {
        coordinate: {
          latitude: a.latitude + (b.latitude - a.latitude) * t,
          longitude: a.longitude + (b.longitude - a.longitude) * t,
        },
        heading: segLen > 0.0001 ? bearingDegrees(a, b) : 0,
        progress: clamped / total,
      };
    }
  }
  return { coordinate: points[0], heading: 0, progress: 0 };
}

export function completedSubpath(points: LatLon[], targetMeters: number, precomputedCum?: number[]): LatLon[] {
  if (points.length < 2) return points;
  const cum = precomputedCum && precomputedCum.length === points.length ? precomputedCum : cumulativeDistances(points);
  const total = cum[cum.length - 1];
  if (total <= 0.0001) return [points[0]];

  const clamped = Math.min(Math.max(targetMeters, 0), total);
  const res: LatLon[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const start = cum[i];
    const end = cum[i + 1];
    const segLen = end - start;
    if (clamped >= end) {
      res.push(points[i + 1]);
    } else {
      const t = segLen > 0.0001 ? (clamped - start) / segLen : 0;
      const a = points[i];
      const b = points[i + 1];
      res.push({
        latitude: a.latitude + (b.latitude - a.latitude) * t,
        longitude: a.longitude + (b.longitude - a.longitude) * t,
      });
      break;
    }
  }
  return res;
}

export function offsetCoordinate(coord: LatLon, distanceMeters: number, bearingDeg: number): LatLon {
  if (distanceMeters === 0) return coord;
  const angularDist = distanceMeters / EARTH_RADIUS_METERS;
  const brg = (bearingDeg * Math.PI) / 180;
  const lat1 = (coord.latitude * Math.PI) / 180;
  const lon1 = (coord.longitude * Math.PI) / 180;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDist) + Math.cos(lat1) * Math.sin(angularDist) * Math.cos(brg)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brg) * Math.sin(angularDist) * Math.cos(lat1),
      Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2)
    );
  return { latitude: (lat2 * 180) / Math.PI, longitude: (lon2 * 180) / Math.PI };
}

export function singleLapDistanceForRoute(route: Pick<SavedRoute, "waypoints" | "closeLoop">): number {
  if (route.waypoints.length < 2) return 0;
  const pts = route.closeLoop ? [...route.waypoints, route.waypoints[0]] : route.waypoints;
  return totalDistance(pts);
}

export function totalPlannedDistance(
  singleLapMeters: number,
  loopMode: LoopMode,
  loopCount: number
): number {
  if (loopMode === "once") return singleLapMeters;
  if (loopMode === "loop") return loopCount > 0 ? singleLapMeters * loopCount : singleLapMeters;
  return loopCount > 0 ? singleLapMeters * 2 * loopCount : singleLapMeters * 2;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
