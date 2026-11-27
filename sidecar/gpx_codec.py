from __future__ import annotations

import json
import uuid
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from xml.sax.saxutils import escape


class GPXCodecError(ValueError):
    pass


def export_gpx(name: str, waypoints: List[Dict[str, Any]]) -> str:
    escaped_name = escape(name)
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gpx version="1.1" creator="Locus Desktop" xmlns="http://www.topografix.com/GPX/1/1">',
        "  <metadata>",
        f"    <name>{escaped_name}</name>",
        "  </metadata>",
        "  <trk>",
        f"    <name>{escaped_name}</name>",
        "    <trkseg>",
    ]
    for pt in waypoints:
        lat = f"{float(pt['latitude']):.7f}"
        lon = f"{float(pt['longitude']):.7f}"
        pt_name = pt.get("name")
        if pt_name:
            lines.append(f'      <trkpt lat="{lat}" lon="{lon}"><name>{escape(str(pt_name))}</name></trkpt>')
        else:
            lines.append(f'      <trkpt lat="{lat}" lon="{lon}" />')
    lines.extend(["    </trkseg>", "  </trk>", "</gpx>"])
    return "\n".join(lines) + "\n"


def _strip_ns(tag: str) -> str:
    return tag.split("}", 1)[-1].lower() if "}" in tag else tag.lower()


def import_gpx(xml_text: str) -> Tuple[Optional[str], List[Dict[str, Any]]]:
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        raise GPXCodecError("无法解析 GPX XML 文件，请检查格式。") from exc

    track_name: Optional[str] = None
    waypoints: List[Dict[str, Any]] = []

    for elem in root.iter():
        tag = _strip_ns(elem.tag)
        if tag in ("metadata", "trk", "rte") and track_name is None:
            for child in elem:
                if _strip_ns(child.tag) == "name" and child.text and child.text.strip():
                    track_name = child.text.strip()
                    break
        elif tag in ("trkpt", "rtept", "wpt"):
            lat_raw = elem.attrib.get("lat")
            lon_raw = elem.attrib.get("lon")
            if lat_raw is None or lon_raw is None:
                continue
            try:
                lat = float(lat_raw)
                lon = float(lon_raw)
            except ValueError:
                continue
            pt_name: Optional[str] = None
            for child in elem:
                if _strip_ns(child.tag) == "name" and child.text and child.text.strip():
                    pt_name = child.text.strip()
                    break
            waypoints.append(
                {
                    "id": str(uuid.uuid4()),
                    "latitude": lat,
                    "longitude": lon,
                    "name": pt_name,
                }
            )

    if not waypoints:
        raise GPXCodecError("GPX 文件中未找到有效坐标点。")
    return track_name, waypoints


def _normalize_route_dict(raw: Dict[str, Any], default_name: str) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    pts: List[Dict[str, Any]] = []
    for item in raw.get("waypoints", []):
        pts.append(
            {
                "id": str(item.get("id") or uuid.uuid4()),
                "latitude": float(item["latitude"]),
                "longitude": float(item["longitude"]),
                "name": item.get("name"),
            }
        )
    return {
        "id": str(raw.get("id") or uuid.uuid4()),
        "name": str(raw.get("name") or default_name),
        "notes": str(raw.get("notes") or ""),
        "waypoints": pts,
        "speedMps": float(raw.get("speedMps") or raw.get("speed") or 3.0),
        "routingMode": str(raw.get("routingMode") or "direct"),
        "loopMode": str(raw.get("loopMode") or "once"),
        "loopCount": int(raw.get("loopCount") or 0),
        "closeLoop": bool(raw.get("closeLoop") or False),
        "createdAt": str(raw.get("createdAt") or now_iso),
        "updatedAt": str(raw.get("updatedAt") or now_iso),
    }


def import_routes_json(raw_text: str, default_name: str = "导入的路线") -> List[Dict[str, Any]]:
    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise GPXCodecError("无法解析 JSON 文件。") from exc

    if isinstance(parsed, list):
        routes = [_normalize_route_dict(item, default_name) for item in parsed if isinstance(item, dict) and item.get("waypoints")]
        if routes:
            return routes
    elif isinstance(parsed, dict) and parsed.get("waypoints"):
        return [_normalize_route_dict(parsed, default_name)]

    raise GPXCodecError("不支持的 JSON 路线格式。")
