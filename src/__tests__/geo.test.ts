import { describe, expect, it } from "vitest";
import {
  completedSubpath,
  convertCoordinate,
  cumulativeDistances,
  gcj02ToWgs84,
  haversineDistance,
  interpolateAlongPath,
  isOutOfChina,
  offsetCoordinate,
  parseCoordinateString,
  singleLapDistanceForRoute,
  totalPlannedDistance,
  wgs84ToGcj02,
} from "../lib/geo";

describe("geo math", () => {
  it("converts WGS-84 <-> GCJ-02 <-> BD-09 accurately inside China", () => {
    const suzhou = { latitude: 31.30412, longitude: 120.63132 };
    expect(isOutOfChina(suzhou)).toBe(false);

    const gcj = wgs84ToGcj02(suzhou);
    expect(haversineDistance(suzhou, gcj)).toBeGreaterThan(100);

    const back = gcj02ToWgs84(gcj);
    expect(Math.abs(back.latitude - suzhou.latitude)).toBeLessThan(1e-6);
    expect(Math.abs(back.longitude - suzhou.longitude)).toBeLessThan(1e-6);

    const bd = convertCoordinate(suzhou, "wgs84", "bd09");
    const backFromBd = convertCoordinate(bd, "bd09", "wgs84");
    expect(Math.abs(backFromBd.latitude - suzhou.latitude)).toBeLessThan(1e-4);
    expect(Math.abs(backFromBd.longitude - suzhou.longitude)).toBeLessThan(1e-4);
  });

  it("parses coordinate strings and offsets distances", () => {
    const parsed = parseCoordinateString("31.304120，120.631320");
    expect(parsed).not.toBeNull();
    expect(parsed!.latitude).toBeCloseTo(31.30412, 5);
    expect(parseCoordinateString("invalid")).toBeNull();

    const p1 = { latitude: 31.3, longitude: 120.63 };
    const p2 = offsetCoordinate(p1, 500, 90);
    expect(Math.abs(haversineDistance(p1, p2) - 500)).toBeLessThan(1.5);
  });

  it("computes single-lap and total planned distance for looped routes", () => {
    const p1 = { id: "1", latitude: 31.3, longitude: 120.63 };
    const moved = offsetCoordinate(p1, 500, 90);
    const p2 = { id: "2", latitude: moved.latitude, longitude: moved.longitude };

    const openLap = singleLapDistanceForRoute({ waypoints: [p1, p2], closeLoop: false });
    expect(Math.abs(openLap - 500)).toBeLessThan(1.5);

    expect(totalPlannedDistance(openLap, "once", 5)).toBeCloseTo(openLap, 2);
    expect(totalPlannedDistance(openLap, "loop", 12)).toBeCloseTo(openLap * 12, 2);
    expect(totalPlannedDistance(openLap, "pingPong", 3)).toBeCloseTo(openLap * 6, 2);
  });

  it("interpolates and builds completed subpath using precomputed cumulative distances", () => {
    const p1 = { latitude: 31.3, longitude: 120.63 };
    const p2 = offsetCoordinate(p1, 200, 90);
    const p3 = offsetCoordinate(p2, 200, 0);
    const pts = [p1, p2, p3];
    const cum = cumulativeDistances(pts);

    const mid = interpolateAlongPath(pts, cum[1] + 100, cum);
    const expected = interpolateAlongPath(pts, cum[1] + 100);
    expect(mid.progress).toBeCloseTo(expected.progress, 6);
    expect(mid.coordinate.latitude).toBeCloseTo(expected.coordinate.latitude, 6);
    expect(mid.coordinate.longitude).toBeCloseTo(expected.coordinate.longitude, 6);

    const trail = completedSubpath(pts, cum[1] + 100, cum);
    expect(trail).toHaveLength(3);
    expect(trail[2].latitude).toBeCloseTo(mid.coordinate.latitude, 6);
  });
});
