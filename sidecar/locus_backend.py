from __future__ import annotations

import argparse
import asyncio
import os
import re
import socket
import sys
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

import httpx
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from device_drivers import DeviceControlError, DeviceManager
from geo_math import LatLon, convert_coordinate, gcj02_to_wgs84, haversine_distance, wgs84_to_gcj02
from gpx_codec import GPXCodecError, export_gpx, import_gpx, import_routes_json
from route_store import RouteStore

device_manager = DeviceManager()
route_store = RouteStore()


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    device_manager.stop_tunneld()


app = FastAPI(title="Locus Desktop Backend", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LocationSetRequest(BaseModel):
    device_id: str
    latitude: float
    longitude: float


class LocationClearRequest(BaseModel):
    device_id: str


class GPXExportRequest(BaseModel):
    name: str
    waypoints: List[Dict[str, Any]]
    closeLoop: bool = False


class RouteImportRequest(BaseModel):
    filename: str
    content: str
    applyGCJCorrection: bool = False


class RoutingSnapRequest(BaseModel):
    waypoints: List[Dict[str, float]]
    mode: str = "walking"  # walking | automobile
    chinaAutoCorrect: bool = True


class WirelessPairHostRequest(BaseModel):
    hostName: Optional[str] = None


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "version": "1.0.0",
        "environment": device_manager.get_environment_status(),
    }


@app.get("/api/devices")
def list_devices(force_wireless: bool = False) -> Dict[str, Any]:
    return {
        "devices": device_manager.list_devices(force_wireless=force_wireless),
        "environment": device_manager.get_environment_status(),
    }


@app.get("/api/wireless/status")
def wireless_status() -> Dict[str, Any]:
    return device_manager.get_wireless_status()


@app.post("/api/wireless/bootstrap-usb/{device_id}")
def wireless_bootstrap_usb(device_id: str) -> Dict[str, Any]:
    try:
        return device_manager.bootstrap_wireless_usb(device_id)
    except DeviceControlError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/wireless/pair-host/start")
def wireless_pair_host_start(req: Optional[WirelessPairHostRequest] = None) -> Dict[str, Any]:
    try:
        return device_manager.start_wireless_pair_host(req.hostName if req else None)
    except DeviceControlError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/wireless/pair-host/cancel")
def wireless_pair_host_cancel() -> Dict[str, Any]:
    return device_manager.cancel_wireless_pair_host()


@app.post("/api/wireless/scan")
def wireless_scan() -> Dict[str, Any]:
    return {
        "devices": device_manager.list_devices(force_wireless=True),
        "environment": device_manager.get_environment_status(),
        "wireless": device_manager.get_wireless_status(),
    }


@app.delete("/api/wireless/records/{identifier}")
def wireless_delete_record(identifier: str) -> Dict[str, Any]:
    return device_manager.delete_wireless_record(identifier)


@app.post("/api/tunnel/start")
def start_tunnel() -> Dict[str, Any]:
    try:
        return device_manager.start_tunneld()
    except DeviceControlError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/devices/{device_id}/mount-ddi")
def mount_ddi(device_id: str) -> Dict[str, Any]:
    try:
        return device_manager.auto_mount_ddi(device_id)
    except DeviceControlError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/location/set")
def set_location(req: LocationSetRequest) -> Dict[str, Any]:
    try:
        device_manager.set_location(req.device_id, req.latitude, req.longitude)
        return {"ok": True}
    except DeviceControlError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/location/clear")
def clear_location(req: LocationClearRequest) -> Dict[str, Any]:
    try:
        device_manager.clear_location(req.device_id)
        return {"ok": True}
    except DeviceControlError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/routes")
def get_routes() -> Dict[str, Any]:
    return {"routes": route_store.load_routes()}


@app.post("/api/routes")
def save_route(route: Dict[str, Any]) -> Dict[str, Any]:
    saved = route_store.save_route(route)
    return {"route": saved, "routes": route_store.load_routes()}


@app.delete("/api/routes/{route_id}")
def delete_route(route_id: str) -> Dict[str, Any]:
    return {"routes": route_store.delete_route(route_id)}


@app.get("/api/pins")
def get_pins() -> Dict[str, Any]:
    return {"pins": route_store.load_pins()}


@app.post("/api/pins")
def save_pin(pin: Dict[str, Any]) -> Dict[str, Any]:
    saved = route_store.save_pin(pin)
    return {"pin": saved, "pins": route_store.load_pins()}


@app.delete("/api/pins/{pin_id}")
def delete_pin(pin_id: str) -> Dict[str, Any]:
    return {"pins": route_store.delete_pin(pin_id)}


@app.post("/api/gpx/export")
def api_export_gpx(req: GPXExportRequest) -> Dict[str, Any]:
    pts = list(req.waypoints)
    if req.closeLoop and len(pts) >= 2:
        pts.append(pts[0])
    return {"gpx": export_gpx(req.name, pts)}


@app.post("/api/gpx/import")
def api_import_route(req: RouteImportRequest) -> Dict[str, Any]:
    ext = os.path.splitext(req.filename)[1].lower()
    base_name = os.path.splitext(os.path.basename(req.filename))[0] or "导入的路线"
    try:
        if ext in (".gpx", ".xml"):
            name, waypoints = import_gpx(req.content)
            if req.applyGCJCorrection:
                for pt in waypoints:
                    wgs = gcj02_to_wgs84(pt["latitude"], pt["longitude"])
                    pt["latitude"], pt["longitude"] = wgs.latitude, wgs.longitude
            route = {
                "name": name or base_name,
                "notes": "",
                "waypoints": waypoints,
                "speedMps": 1.4,
                "routingMode": "direct",
                "loopMode": "once",
                "loopCount": 0,
                "closeLoop": False,
            }
            saved = route_store.save_route(route)
            return {"routes": [saved]}

        imported = import_routes_json(req.content, default_name=base_name)
        saved_list = []
        for item in imported:
            item.pop("id", None)
            if req.applyGCJCorrection:
                for pt in item["waypoints"]:
                    wgs = gcj02_to_wgs84(pt["latitude"], pt["longitude"])
                    pt["latitude"], pt["longitude"] = wgs.latitude, wgs.longitude
            saved_list.append(route_store.save_route(item))
        return {"routes": saved_list}
    except GPXCodecError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/routing/snap")
async def snap_route(req: RoutingSnapRequest) -> Dict[str, Any]:
    """Queries public OSRM routing engine in WGS-84; falls back cleanly to straight segments on failure."""
    pts = req.waypoints
    if len(pts) < 2:
        return {"path": pts, "snapped": False}

    profile = "foot" if req.mode == "walking" else "driving"
    coord_pairs = ";".join(f"{p['longitude']:.6f},{p['latitude']:.6f}" for p in pts)
    url = f"https://router.project-osrm.org/route/v1/{profile}/{coord_pairs}?overview=full&geometries=geojson"

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(url)
            if resp.status_code == 200:
                data = resp.json()
                routes = data.get("routes") or []
                if routes:
                    coords = routes[0].get("geometry", {}).get("coordinates") or []
                    if len(coords) >= 2:
                        path = [{"latitude": c[1], "longitude": c[0]} for c in coords]
                        return {"path": path, "snapped": True}
    except Exception:
        pass

    return {"path": pts, "snapped": False}


def _normalize_place_title(title: str) -> str:
    return re.sub(r"[\s·•\-_,，.。()（）\[\]【】]+", "", title.strip().lower())


async def _search_amap(
    client: httpx.AsyncClient, query: str, amap_key: str, china_auto_correct: bool
) -> List[Dict[str, Any]]:
    url = "https://restapi.amap.com/v3/place/text"
    params = {
        "keywords": query,
        "key": amap_key,
        "offset": 8,
        "page": 1,
        "extensions": "base",
    }
    resp = await client.get(url, params=params)
    if resp.status_code != 200:
        return []
    data = resp.json()
    if str(data.get("status")) != "1":
        return []
    out: List[Dict[str, Any]] = []
    for poi in data.get("pois") or []:
        loc = str(poi.get("location") or "")
        if "," not in loc:
            continue
        lon_s, lat_s = loc.split(",", 1)
        try:
            lon_f = float(lon_s)
            lat_f = float(lat_s)
        except ValueError:
            continue
        if china_auto_correct:
            wgs = gcj02_to_wgs84(lat_f, lon_f)
            lat_f, lon_f = wgs.latitude, wgs.longitude
        parts = [p for p in [poi.get("pname"), poi.get("cityname"), poi.get("adname"), poi.get("address")] if isinstance(p, str) and p]
        out.append(
            {
                "title": str(poi.get("name") or query),
                "subtitle": " · ".join(parts) or str(poi.get("type") or "高德地点"),
                "latitude": lat_f,
                "longitude": lon_f,
                "source": "amap",
            }
        )
    return out


async def _search_arcgis(client: httpx.AsyncClient, query: str) -> List[Dict[str, Any]]:
    url = "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates"
    params = {
        "SingleLine": query,
        "f": "json",
        "maxLocations": 6,
        "langCode": "ZH",
        "outSR": 4326,
        "outFields": "PlaceName,Place_addr,Type",
    }
    resp = await client.get(url, params=params)
    if resp.status_code != 200:
        return []
    cands = resp.json().get("candidates") or []
    high_conf = [c for c in cands if float(c.get("score") or 0) >= 70]
    chosen = high_conf or cands
    out: List[Dict[str, Any]] = []
    for c in chosen:
        loc = c.get("location") or {}
        if "x" not in loc or "y" not in loc:
            continue
        attrs = c.get("attributes") or {}
        title = str(attrs.get("PlaceName") or c.get("address") or "").strip()
        if not title:
            continue
        subtitle = str(attrs.get("Place_addr") or c.get("address") or title).strip()
        out.append(
            {
                "title": title,
                "subtitle": subtitle,
                "latitude": float(loc["y"]),
                "longitude": float(loc["x"]),
                "source": "arcgis",
            }
        )
    return out


async def _search_nominatim(client: httpx.AsyncClient, query: str) -> List[Dict[str, Any]]:
    url = "https://nominatim.openstreetmap.org/search"
    params = {"q": query, "format": "jsonv2", "limit": 6, "accept-language": "zh-CN,en"}
    headers = {"User-Agent": "LocusDesktop/1.0 (https://github.com/JYSci-Tech/locus-desktop)"}
    resp = await client.get(url, params=params, headers=headers)
    if resp.status_code != 200:
        return []
    items = resp.json()
    out: List[Dict[str, Any]] = []
    for item in items:
        out.append(
            {
                "title": item.get("name") or item.get("display_name", "").split(",")[0],
                "subtitle": item.get("display_name", ""),
                "latitude": float(item["lat"]),
                "longitude": float(item["lon"]),
                "source": "osm",
            }
        )
    return out


def _dedupe_search_results(candidates: List[Dict[str, Any]], limit: int = 8) -> List[Dict[str, Any]]:
    kept: List[Dict[str, Any]] = []
    for item in candidates:
        coord = LatLon(float(item["latitude"]), float(item["longitude"]))
        norm_title = _normalize_place_title(str(item.get("title") or ""))
        duplicate = False
        for existing in kept:
            ex_coord = LatLon(float(existing["latitude"]), float(existing["longitude"]))
            dist = haversine_distance(coord, ex_coord)
            if dist <= 60.0:
                duplicate = True
                break
            if dist <= 200.0 and norm_title and norm_title == _normalize_place_title(str(existing.get("title") or "")):
                duplicate = True
                break
        if not duplicate:
            kept.append(item)
            if len(kept) >= limit:
                break
    return kept


@app.get("/api/search")
async def search_places(
    q: str, chinaAutoCorrect: bool = True, amapKey: Optional[str] = None
) -> Dict[str, Any]:
    query = q.strip()
    if not query:
        return {"results": []}

    key = (amapKey or "").strip()
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            tasks = []
            if key:
                tasks.append(_search_amap(client, query, key, chinaAutoCorrect))
            tasks.append(_search_arcgis(client, query))
            tasks.append(_search_nominatim(client, query))
            batches = await asyncio.gather(*tasks, return_exceptions=True)

        merged: List[Dict[str, Any]] = []
        for batch in batches:
            if isinstance(batch, list):
                merged.extend(batch)
        return {"results": _dedupe_search_results(merged, limit=8)}
    except Exception:
        return {"results": []}


def _bind_port(preferred: int) -> int:
    if preferred > 0:
        return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def main() -> None:
    if len(sys.argv) >= 2 and sys.argv[1] == "--pm3":
        from pymobiledevice3.__main__ import main as pm3_main

        sys.argv = ["pymobiledevice3", *sys.argv[2:]]
        pm3_main()
        return

    parser = argparse.ArgumentParser(description="Locus Desktop Python Sidecar")
    parser.add_argument("--port", type=int, default=18923, help="TCP port to listen on (0 for ephemeral)")
    args = parser.parse_args()

    port = _bind_port(args.port)
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)

    # Emit readiness marker right as uvicorn begins serving
    orig_startup = server.startup

    async def patched_startup(sockets=None):
        await orig_startup(sockets=sockets)
        print(f"LOCUS_BACKEND_READY:{port}", flush=True)

    server.startup = patched_startup  # type: ignore[method-assign]
    server.run()


if __name__ == "__main__":
    main()
