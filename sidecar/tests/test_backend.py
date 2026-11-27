from __future__ import annotations

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import locus_backend
from geo_math import (
    LatLon,
    convert_coordinate,
    gcj02_to_wgs84,
    haversine_distance,
    is_out_of_china,
    offset_coordinate,
    parse_coordinate_string,
    wgs84_to_gcj02,
)
from gpx_codec import export_gpx, import_gpx, import_routes_json
from route_store import RouteStore


def test_coordinate_converter_round_trip():
    suzhou = LatLon(31.304120, 120.631320)
    assert not is_out_of_china(suzhou.latitude, suzhou.longitude)
    gcj = wgs84_to_gcj02(suzhou.latitude, suzhou.longitude)
    assert haversine_distance(suzhou, gcj) > 100.0

    back = gcj02_to_wgs84(gcj.latitude, gcj.longitude)
    assert abs(back.latitude - suzhou.latitude) < 1e-6
    assert abs(back.longitude - suzhou.longitude) < 1e-6

    bd = convert_coordinate(suzhou.latitude, suzhou.longitude, "wgs84", "bd09")
    back_from_bd = convert_coordinate(bd.latitude, bd.longitude, "bd09", "wgs84")
    assert abs(back_from_bd.latitude - suzhou.latitude) < 1e-4
    assert abs(back_from_bd.longitude - suzhou.longitude) < 1e-4


def test_outside_china_and_parse():
    tokyo = LatLon(35.659482, 139.700552)
    assert is_out_of_china(tokyo.latitude, tokyo.longitude)
    gcj = wgs84_to_gcj02(tokyo.latitude, tokyo.longitude)
    assert abs(gcj.latitude - tokyo.latitude) < 1e-9

    parsed = parse_coordinate_string("31.304120，120.631320")
    assert parsed is not None
    assert abs(parsed.latitude - 31.304120) < 1e-6
    assert parse_coordinate_string("95.0, 120.0") is None


def test_offset_and_distance():
    p1 = LatLon(31.3000, 120.6300)
    p2 = offset_coordinate(p1, 500.0, 90.0)
    assert abs(haversine_distance(p1, p2) - 500.0) < 1.5


def test_gpx_and_json_roundtrip():
    pts = [
        {"latitude": 31.30412, "longitude": 120.63132, "name": "起点"},
        {"latitude": 31.30910, "longitude": 120.63820, "name": "终点"},
    ]
    xml = export_gpx("苏州测试", pts)
    name, imported = import_gpx(xml)
    assert name == "苏州测试"
    assert len(imported) == 2
    assert imported[1]["name"] == "终点"

    devicectl_json = json.dumps(
        {"speed": 4.2, "waypoints": [{"latitude": 31.24, "longitude": 121.49}, {"latitude": 31.25, "longitude": 121.50}]}
    )
    routes = import_routes_json(devicectl_json, default_name="浦东")
    assert len(routes) == 1
    assert routes[0]["name"] == "浦东"
    assert abs(routes[0]["speedMps"] - 4.2) < 1e-5


def test_route_store_and_api(tmp_path: Path):
    locus_backend.route_store = RouteStore(base_dir=tmp_path)
    client = TestClient(locus_backend.app)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    pins_resp = client.get("/api/pins")
    assert pins_resp.status_code == 200
    assert len(pins_resp.json()["pins"]) >= 4

    save_resp = client.post(
        "/api/routes",
        json={
            "name": "夜跑环线",
            "waypoints": [
                {"latitude": 31.30, "longitude": 120.63},
                {"latitude": 31.31, "longitude": 120.64},
            ],
            "speedMps": 4.5,
            "routingMode": "walking",
            "loopMode": "loop",
            "loopCount": 12,
            "closeLoop": True,
        },
    )
    assert save_resp.status_code == 200
    saved = save_resp.json()["route"]
    assert saved["loopCount"] == 12
    assert saved["closeLoop"] is True

    gpx_resp = client.post(
        "/api/gpx/export",
        json={"name": "夜跑环线", "waypoints": saved["waypoints"], "closeLoop": True},
    )
    assert gpx_resp.status_code == 200
    assert gpx_resp.json()["gpx"].count("<trkpt") == 3
