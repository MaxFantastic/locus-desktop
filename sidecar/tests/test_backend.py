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


def test_async_pm3_v11_device_discovery_and_dvt_location(monkeypatch):
    import types
    import device_drivers

    class FakeMuxDevice:
        def __init__(self, serial: str, connection_type: str):
            self.serial = serial
            self.connection_type = connection_type
            self.is_usb = connection_type == "USB"

    def make_fake_lockdown(os_version: str):
        class FakeLockdown:
            def __init__(self):
                self.all_values = {
                    "DeviceName": "MXF",
                    "ProductType": "iPhone18,3",
                    "ProductVersion": os_version,
                }
                self.closed = False

            async def get_developer_mode_status(self):
                return True

            async def close(self):
                self.closed = True

        return FakeLockdown()

    current_os = {"ver": "27.2"}
    created_lockdowns = []
    events = []

    async def fake_list_devices():
        return [
            FakeMuxDevice("00008150-0019348A3C83C01C", "Network"),
            FakeMuxDevice("00008150-0019348A3C83C01C", "USB"),
        ]

    async def fake_create_using_usbmux(**kwargs):
        assert kwargs["serial"] == "00008150-0019348A3C83C01C"
        assert kwargs["connection_type"] == "USB"
        ld = make_fake_lockdown(current_os["ver"])
        created_lockdowns.append(ld)
        return ld

    class FakeRSD:
        def __init__(self, address):
            self.address = address

        async def connect(self):
            events.append(("rsd_connect", self.address))

        async def close(self):
            events.append(("rsd_close", self.address))

    async def fake_establish_userspace_rsd(serial: str, remotepairing_fallback: bool = False):
        events.append(("userspace_establish", serial, remotepairing_fallback))
        return FakeRSD(("userspace", serial))

    class FakeDvtProvider:
        def __init__(self, rsd):
            self.rsd = rsd

        async def __aenter__(self):
            events.append(("dvt_enter",))
            return self

        async def __aexit__(self, *args):
            events.append(("dvt_exit",))

    class FakeLocationSimulation:
        def __init__(self, dvt):
            self.dvt = dvt

        async def __aenter__(self):
            events.append(("loc_enter",))
            return self

        async def __aexit__(self, *args):
            events.append(("loc_exit",))

        async def set(self, lat: float, lon: float):
            events.append(("loc_set", lat, lon))

        async def clear(self):
            events.append(("loc_clear",))

    fake_pm3 = types.ModuleType("pymobiledevice3")
    fake_usbmux = types.ModuleType("pymobiledevice3.usbmux")
    fake_usbmux.list_devices = fake_list_devices
    fake_lockdown_mod = types.ModuleType("pymobiledevice3.lockdown")
    fake_lockdown_mod.create_using_usbmux = fake_create_using_usbmux
    fake_rsd_mod = types.ModuleType("pymobiledevice3.remote.remote_service_discovery")
    fake_rsd_mod.RemoteServiceDiscoveryService = FakeRSD
    fake_userspace_mod = types.ModuleType("pymobiledevice3.remote.userspace_tunnel")
    fake_userspace_mod.establish_userspace_rsd = fake_establish_userspace_rsd
    fake_dvt_mod = types.ModuleType("pymobiledevice3.services.dvt.instruments.dvt_provider")
    fake_dvt_mod.DvtProvider = FakeDvtProvider
    fake_loc_mod = types.ModuleType("pymobiledevice3.services.dvt.instruments.location_simulation")
    fake_loc_mod.LocationSimulation = FakeLocationSimulation

    fake_pm3.usbmux = fake_usbmux

    for name, mod in [
        ("pymobiledevice3", fake_pm3),
        ("pymobiledevice3.usbmux", fake_usbmux),
        ("pymobiledevice3.lockdown", fake_lockdown_mod),
        ("pymobiledevice3.remote", types.ModuleType("pymobiledevice3.remote")),
        ("pymobiledevice3.remote.remote_service_discovery", fake_rsd_mod),
        ("pymobiledevice3.remote.userspace_tunnel", fake_userspace_mod),
        ("pymobiledevice3.services", types.ModuleType("pymobiledevice3.services")),
        ("pymobiledevice3.services.dvt", types.ModuleType("pymobiledevice3.services.dvt")),
        ("pymobiledevice3.services.dvt.instruments", types.ModuleType("pymobiledevice3.services.dvt.instruments")),
        ("pymobiledevice3.services.dvt.instruments.dvt_provider", fake_dvt_mod),
        ("pymobiledevice3.services.dvt.instruments.location_simulation", fake_loc_mod),
    ]:
        monkeypatch.setitem(sys.modules, name, mod)

    monkeypatch.setattr(device_drivers, "_devicectl_available", lambda: False)

    # 1. iOS 27.2 -> userspace tunnel path (no tunneld needed, rsd.connect() not called twice)
    mgr = device_drivers.DeviceManager()
    monkeypatch.setattr(mgr, "_fetch_tunneld_entries", lambda: {})
    try:
        devices = mgr.list_devices()
        assert len(devices) == 1
        dev = devices[0]
        assert dev["udid"] == "00008150-0019348A3C83C01C"
        assert dev["osVersion"] == "27.2"
        assert dev["connectionState"] == "connected"
        assert dev["developerModeEnabled"] is True
        assert len(created_lockdowns) == 1 and created_lockdowns[0].closed is True

        mgr.set_location(dev["id"], 31.30412, 120.63132)
        mgr.set_location(dev["id"], 31.30500, 120.63200)
        mgr.clear_location(dev["id"])

        assert events == [
            ("userspace_establish", "00008150-0019348A3C83C01C", False),
            ("dvt_enter",),
            ("loc_enter",),
            ("loc_set", 31.30412, 120.63132),
            ("loc_set", 31.30500, 120.63200),
            ("loc_clear",),
            ("loc_exit",),
            ("dvt_exit",),
            ("rsd_close", ("userspace", "00008150-0019348A3C83C01C")),
        ]
    finally:
        mgr.stop_tunneld()

    # 2. iOS 17.2 -> tunneld fallback path with dash-insensitive UDID matching
    events.clear()
    current_os["ver"] = "17.2"
    mgr2 = device_drivers.DeviceManager()
    monkeypatch.setattr(mgr2, "_fetch_tunneld_entries", lambda: {"000081500019348A3C83C01C": ("fd00::1", 51234)})
    try:
        devices = mgr2.list_devices()
        assert len(devices) == 1
        dev = devices[0]
        assert dev["connectionState"] == "connected"
        assert dev["rsdAddress"] == "fd00::1"
        assert dev["rsdPort"] == 51234

        mgr2.set_location(dev["id"], 31.30412, 120.63132)
        mgr2.clear_location(dev["id"])

        assert events == [
            ("rsd_connect", ("fd00::1", 51234)),
            ("dvt_enter",),
            ("loc_enter",),
            ("loc_set", 31.30412, 120.63132),
            ("loc_clear",),
            ("loc_exit",),
            ("dvt_exit",),
            ("rsd_close", ("fd00::1", 51234)),
        ]
    finally:
        mgr2.stop_tunneld()


def test_ddi_auto_mount_retry_on_invalid_service(monkeypatch):
    import device_drivers

    mgr = device_drivers.DeviceManager()
    dev = device_drivers.DeviceInfo(
        id="00008150-0019348A3C83C01C",
        udid="00008150-0019348A3C83C01C",
        name="MXF",
        model="iPhone18,3",
        osVersion="27.2",
        kind="physical",
        transport="usb",
        connectionState="connected",
        developerModeEnabled=True,
        backend="pymobiledevice3_rsd",
    )
    mgr._cached_devices[dev.id] = dev

    calls = []
    attempts = {"count": 0}

    async def fake_set_location_async(target_dev, addr, port, lat, lon):
        attempts["count"] += 1
        calls.append(("set_attempt", attempts["count"], lat, lon))
        if attempts["count"] == 1:
            raise RuntimeError("InvalidServiceError: com.apple.instruments.dtservicehub")

    async def fake_auto_mount(udid: str):
        calls.append(("auto_mount", udid))

    monkeypatch.setattr(device_drivers, "_pymobiledevice3_available", lambda: True)
    monkeypatch.setattr(device_drivers, "_userspace_tunnel_available", lambda: True)
    monkeypatch.setattr(mgr, "_lookup_tunnel_for_udid", lambda udid: None)
    monkeypatch.setattr(mgr, "_pm3_rsd_set_location_async", fake_set_location_async)
    monkeypatch.setattr(mgr, "_auto_mount_ddi_async", fake_auto_mount)

    try:
        mgr.set_location(dev.id, 31.30412, 120.63132)
        assert calls == [
            ("set_attempt", 1, 31.30412, 120.63132),
            ("auto_mount", "00008150-0019348A3C83C01C"),
            ("set_attempt", 2, 31.30412, 120.63132),
        ]
    finally:
        mgr.stop_tunneld()
