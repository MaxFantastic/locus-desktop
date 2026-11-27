from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Iterable, List, Optional, Tuple

EARTH_RADIUS_METERS = 6_371_000.0
_A = 6378245.0
_EE = 0.00669342162296594323
_X_PI = math.pi * 3000.0 / 180.0


@dataclass(frozen=True)
class LatLon:
    latitude: float
    longitude: float


def is_out_of_china(lat: float, lon: float) -> bool:
    return lon < 72.004 or lon > 137.8347 or lat < 0.8293 or lat > 55.8271


def _transform_lat(x: float, y: float) -> float:
    ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * math.sqrt(abs(x))
    ret += (20.0 * math.sin(6.0 * x * math.pi) + 20.0 * math.sin(2.0 * x * math.pi)) * 2.0 / 3.0
    ret += (20.0 * math.sin(y * math.pi) + 40.0 * math.sin(y / 3.0 * math.pi)) * 2.0 / 3.0
    ret += (160.0 * math.sin(y / 12.0 * math.pi) + 320.0 * math.sin(y * math.pi / 30.0)) * 2.0 / 3.0
    return ret


def _transform_lon(x: float, y: float) -> float:
    ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * math.sqrt(abs(x))
    ret += (20.0 * math.sin(6.0 * x * math.pi) + 20.0 * math.sin(2.0 * x * math.pi)) * 2.0 / 3.0
    ret += (20.0 * math.sin(x * math.pi) + 40.0 * math.sin(x / 3.0 * math.pi)) * 2.0 / 3.0
    ret += (150.0 * math.sin(x / 12.0 * math.pi) + 300.0 * math.sin(x / 30.0 * math.pi)) * 2.0 / 3.0
    return ret


def _delta(lat: float, lon: float) -> Tuple[float, float]:
    d_lat = _transform_lat(lon - 105.0, lat - 35.0)
    d_lon = _transform_lon(lon - 105.0, lat - 35.0)
    rad_lat = lat / 180.0 * math.pi
    magic = math.sin(rad_lat)
    magic = 1.0 - _EE * magic * magic
    sqrt_magic = math.sqrt(magic)
    d_lat = (d_lat * 180.0) / ((_A * (1.0 - _EE)) / (magic * sqrt_magic) * math.pi)
    d_lon = (d_lon * 180.0) / (_A / sqrt_magic * math.cos(rad_lat) * math.pi)
    return d_lat, d_lon


def wgs84_to_gcj02(lat: float, lon: float) -> LatLon:
    if is_out_of_china(lat, lon):
        return LatLon(lat, lon)
    d_lat, d_lon = _delta(lat, lon)
    return LatLon(lat + d_lat, lon + d_lon)


def gcj02_to_wgs84(lat: float, lon: float) -> LatLon:
    if is_out_of_china(lat, lon):
        return LatLon(lat, lon)
    guess_lat, guess_lon = lat, lon
    for _ in range(4):
        shifted = wgs84_to_gcj02(guess_lat, guess_lon)
        d_lat = shifted.latitude - lat
        d_lon = shifted.longitude - lon
        guess_lat -= d_lat
        guess_lon -= d_lon
        if abs(d_lat) < 1e-9 and abs(d_lon) < 1e-9:
            break
    return LatLon(guess_lat, guess_lon)


def gcj02_to_bd09(lat: float, lon: float) -> LatLon:
    z = math.sqrt(lon * lon + lat * lat) + 0.00002 * math.sin(lat * _X_PI)
    theta = math.atan2(lat, lon) + 0.000003 * math.cos(lon * _X_PI)
    return LatLon(z * math.sin(theta) + 0.006, z * math.cos(theta) + 0.0065)


def bd09_to_gcj02(lat: float, lon: float) -> LatLon:
    x = lon - 0.0065
    y = lat - 0.006
    z = math.sqrt(x * x + y * y) - 0.00002 * math.sin(y * _X_PI)
    theta = math.atan2(y, x) - 0.000003 * math.cos(x * _X_PI)
    return LatLon(z * math.sin(theta), z * math.cos(theta))


def convert_coordinate(lat: float, lon: float, source: str, target: str) -> LatLon:
    if source == target:
        return LatLon(lat, lon)
    if source == "wgs84":
        wgs = LatLon(lat, lon)
    elif source == "gcj02":
        wgs = gcj02_to_wgs84(lat, lon)
    elif source == "bd09":
        gcj = bd09_to_gcj02(lat, lon)
        wgs = gcj02_to_wgs84(gcj.latitude, gcj.longitude)
    else:
        raise ValueError(f"Unsupported coordinate system: {source}")

    if target == "wgs84":
        return wgs
    if target == "gcj02":
        return wgs84_to_gcj02(wgs.latitude, wgs.longitude)
    if target == "bd09":
        gcj = wgs84_to_gcj02(wgs.latitude, wgs.longitude)
        return gcj02_to_bd09(gcj.latitude, gcj.longitude)
    raise ValueError(f"Unsupported coordinate system: {target}")


def haversine_distance(a: LatLon, b: LatLon) -> float:
    lat1 = math.radians(a.latitude)
    lat2 = math.radians(b.latitude)
    d_lat = math.radians(b.latitude - a.latitude)
    d_lon = math.radians(b.longitude - a.longitude)
    h = math.sin(d_lat / 2.0) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(d_lon / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(h), math.sqrt(max(0.0, 1.0 - h)))
    return EARTH_RADIUS_METERS * c


def total_distance(points: Iterable[LatLon]) -> float:
    pts = list(points)
    if len(pts) < 2:
        return 0.0
    return sum(haversine_distance(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def bearing_degrees(a: LatLon, b: LatLon) -> float:
    lat1 = math.radians(a.latitude)
    lat2 = math.radians(b.latitude)
    d_lon = math.radians(b.longitude - a.longitude)
    y = math.sin(d_lon) * math.cos(lat2)
    x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(d_lon)
    deg = math.degrees(math.atan2(y, x))
    return (deg + 360.0) % 360.0


def offset_coordinate(coord: LatLon, distance_meters: float, bearing_deg: float) -> LatLon:
    if distance_meters == 0:
        return coord
    angular_dist = distance_meters / EARTH_RADIUS_METERS
    bearing_rad = math.radians(bearing_deg)
    lat1 = math.radians(coord.latitude)
    lon1 = math.radians(coord.longitude)
    lat2 = math.asin(
        math.sin(lat1) * math.cos(angular_dist)
        + math.cos(lat1) * math.sin(angular_dist) * math.cos(bearing_rad)
    )
    lon2 = lon1 + math.atan2(
        math.sin(bearing_rad) * math.sin(angular_dist) * math.cos(lat1),
        math.cos(angular_dist) - math.sin(lat1) * math.sin(lat2),
    )
    return LatLon(math.degrees(lat2), math.degrees(lon2))


def parse_coordinate_string(text: str) -> Optional[LatLon]:
    cleaned = text.strip().replace("，", ",").replace(";", ",")
    parts = [p for p in re.split(r"[,\s]+", cleaned) if p]
    if len(parts) != 2:
        return None
    try:
        lat = float(parts[0])
        lon = float(parts[1])
    except ValueError:
        return None
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return None
    return LatLon(lat, lon)
