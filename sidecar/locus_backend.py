from __future__ import annotations

import argparse
import os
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
from geo_math import LatLon, convert_coordinate, gcj02_to_wgs84, wgs84_to_gcj02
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


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "version": "1.0.0",
        "environment": device_manager.get_environment_status(),
    }


@app.get("/api/devices")
def list_devices() -> Dict[str, Any]:
    return {
        "devices": device_manager.list_devices(),
        "environment": device_manager.get_environment_status(),
    }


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


@app.get("/api/search")
async def search_places(q: str, chinaAutoCorrect: bool = True) -> Dict[str, Any]:
    query = q.strip()
    if not query:
        return {"results": []}

    url = "https://nominatim.openstreetmap.org/search"
    params = {"q": query, "format": "jsonv2", "limit": 6, "accept-language": "zh-CN,en"}
    headers = {"User-Agent": "LocusDesktop/1.0 (https://github.com/locus-gps)"}

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(url, params=params, headers=headers)
            if resp.status_code == 200:
                items = resp.json()
                results = []
                for item in items:
                    results.append(
                        {
                            "title": item.get("name") or item.get("display_name", "").split(",")[0],
                            "subtitle": item.get("display_name", ""),
                            "latitude": float(item["lat"]),
                            "longitude": float(item["lon"]),
                        }
                    )
                return {"results": results}
    except Exception:
        pass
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
