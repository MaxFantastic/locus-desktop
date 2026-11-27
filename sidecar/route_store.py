from __future__ import annotations

import json
import os
import platform
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


def default_data_dir() -> Path:
    system = platform.system()
    if system == "Windows":
        appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        return Path(appdata) / "LocusDesktop"
    if system == "Darwin":
        return Path.home() / "Library" / "Application Support" / "LocusDesktop"
    xdg = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(xdg) / "LocusDesktop"


STARTER_PINS: List[Dict[str, Any]] = [
    {
        "id": "00000000-0000-4000-8000-000000000001",
        "name": "苏州大学 · 天赐庄校区",
        "subtitle": "江苏苏州 (WGS-84)",
        "latitude": 31.304120,
        "longitude": 120.631320,
        "createdAt": "2026-11-27T00:00:00Z",
    },
    {
        "id": "00000000-0000-4000-8000-000000000002",
        "name": "上海 · 东方明珠",
        "subtitle": "陆家嘴金融中心 (WGS-84)",
        "latitude": 31.241620,
        "longitude": 121.495330,
        "createdAt": "2026-11-27T00:00:00Z",
    },
    {
        "id": "00000000-0000-4000-8000-000000000003",
        "name": "北京 · 天安门广场",
        "subtitle": "北京市中心 (WGS-84)",
        "latitude": 39.908722,
        "longitude": 116.397499,
        "createdAt": "2026-11-27T00:00:00Z",
    },
    {
        "id": "00000000-0000-4000-8000-000000000004",
        "name": "Tokyo · Shibuya Crossing",
        "subtitle": "涩谷十字路口 (WGS-84)",
        "latitude": 35.659482,
        "longitude": 139.700552,
        "createdAt": "2026-11-27T00:00:00Z",
    },
]


class RouteStore:
    def __init__(self, base_dir: Optional[Path] = None) -> None:
        self.base_dir = base_dir or default_data_dir()
        self.routes_file = self.base_dir / "routes.json"
        self.pins_file = self.base_dir / "favorites.json"

    def _ensure_dir(self) -> None:
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _atomic_write_json(self, path: Path, data: Any) -> None:
        self._ensure_dir()
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(path)

    def load_routes(self) -> List[Dict[str, Any]]:
        if not self.routes_file.exists():
            return []
        try:
            raw = json.loads(self.routes_file.read_text(encoding="utf-8"))
        except Exception:
            return []
        if not isinstance(raw, list):
            return []
        normalized: List[Dict[str, Any]] = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            item.setdefault("notes", "")
            item.setdefault("loopCount", 0)
            item.setdefault("closeLoop", False)
            item.setdefault("routingMode", "walking")
            item.setdefault("loopMode", "once")
            normalized.append(item)
        normalized.sort(key=lambda r: str(r.get("updatedAt", "")), reverse=True)
        return normalized

    def save_route(self, route: Dict[str, Any]) -> Dict[str, Any]:
        routes = self.load_routes()
        now_iso = datetime.now(timezone.utc).isoformat()
        route_id = str(route.get("id") or uuid.uuid4())
        route["id"] = route_id
        route.setdefault("createdAt", now_iso)
        route["updatedAt"] = now_iso
        route.setdefault("loopCount", 0)
        route.setdefault("closeLoop", False)

        routes = [r for r in routes if r.get("id") != route_id]
        routes.insert(0, route)
        self._atomic_write_json(self.routes_file, routes)
        return route

    def delete_route(self, route_id: str) -> List[Dict[str, Any]]:
        routes = [r for r in self.load_routes() if r.get("id") != route_id]
        self._atomic_write_json(self.routes_file, routes)
        return routes

    def load_pins(self) -> List[Dict[str, Any]]:
        if not self.pins_file.exists():
            pins = [dict(p) for p in STARTER_PINS]
            self._atomic_write_json(self.pins_file, pins)
            return pins
        try:
            raw = json.loads(self.pins_file.read_text(encoding="utf-8"))
            return raw if isinstance(raw, list) else []
        except Exception:
            return []

    def save_pin(self, pin: Dict[str, Any]) -> Dict[str, Any]:
        pins = self.load_pins()
        now_iso = datetime.now(timezone.utc).isoformat()
        pin_id = str(pin.get("id") or uuid.uuid4())
        pin["id"] = pin_id
        pin.setdefault("createdAt", now_iso)
        pins = [p for p in pins if p.get("id") != pin_id]
        pins.insert(0, pin)
        self._atomic_write_json(self.pins_file, pins)
        return pin

    def delete_pin(self, pin_id: str) -> List[Dict[str, Any]]:
        pins = [p for p in self.load_pins() if p.get("id") != pin_id]
        self._atomic_write_json(self.pins_file, pins)
        return pins
