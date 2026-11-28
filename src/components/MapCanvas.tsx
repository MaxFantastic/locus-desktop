import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { CoordinatePoint, LatLon, MapLayerId } from "../lib/types";
import { gcj02ToWgs84, isOutOfChina, wgs84ToGcj02 } from "../lib/geo";

export interface ViewportAction {
  type: "center" | "fitRoute" | "zoomIn" | "zoomOut";
  center?: LatLon;
  zoom?: number;
  nonce: number;
}

interface MapCanvasProps {
  mapLayer: MapLayerId;
  chinaAutoCorrect: boolean;
  activeMode: "pin" | "route" | "library";
  selectedPin: LatLon | null;
  activeSimulated: LatLon | null;
  activeHeading: number;
  isPlaying: boolean;
  waypoints: CoordinatePoint[];
  resolvedPath: LatLon[];
  completedTrail: LatLon[];
  routingMode: string;
  viewportAction: ViewportAction | null;
  followBeacon: boolean;
  onDisableFollow: () => void;
  initialView?: { center: LatLon; zoom: number } | null;
  onViewportChange?: (centerWgs: LatLon, zoom: number) => void;
  onMapClickPin: (wgs84: LatLon) => void;
  onMapClickAddWaypoint: (wgs84: LatLon) => void;
  onDragWaypoint: (id: string, wgs84: LatLon) => void;
  onContextTeleport: (wgs84: LatLon) => void;
  onContextFavorite: (wgs84: LatLon) => void;
  onCopyWGS84: (wgs84: LatLon) => void;
}

const LAYER_CONFIG: Record<
  MapLayerId,
  { url: string; overlayUrl?: string; subdomains?: string[]; usesGCJ: boolean; maxNativeZoom: number; attribution: string }
> = {
  amap_standard: {
    url: "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
    subdomains: ["1", "2", "3", "4"],
    usesGCJ: true,
    maxNativeZoom: 18,
    attribution: "© 高德地图",
  },
  amap_satellite: {
    url: "https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}",
    overlayUrl: "https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}",
    subdomains: ["1", "2", "3", "4"],
    usesGCJ: true,
    maxNativeZoom: 18,
    attribution: "© 高德卫星",
  },
  osm_standard: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    usesGCJ: false,
    maxNativeZoom: 19,
    attribution: "© OpenStreetMap",
  },
};

export const MapCanvas: React.FC<MapCanvasProps> = ({
  mapLayer,
  chinaAutoCorrect,
  activeMode,
  selectedPin,
  activeSimulated,
  activeHeading,
  isPlaying,
  waypoints,
  resolvedPath,
  completedTrail,
  routingMode,
  viewportAction,
  followBeacon,
  onDisableFollow,
  initialView,
  onViewportChange,
  onMapClickPin,
  onMapClickAddWaypoint,
  onDragWaypoint,
  onContextTeleport,
  onContextFavorite,
  onCopyWGS84,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayTileLayerRef = useRef<L.TileLayer | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);
  const beaconMarkerRef = useRef<L.Marker | null>(null);
  const beaconIconStateRef = useRef<{ heading: number; isPlaying: boolean } | null>(null);
  const wpMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const routeLineRef = useRef<L.Polyline | null>(null);
  const trailLineRef = useRef<L.Polyline | null>(null);

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; wgs: LatLon } | null>(null);

  // Latest callbacks in refs so Leaflet listeners never go stale
  const callbacksRef = useRef({
    activeMode,
    mapLayer,
    chinaAutoCorrect,
    followBeacon,
    onDisableFollow,
    onViewportChange,
    onMapClickPin,
    onMapClickAddWaypoint,
    onDragWaypoint,
  });
  callbacksRef.current = {
    activeMode,
    mapLayer,
    chinaAutoCorrect,
    followBeacon,
    onDisableFollow,
    onViewportChange,
    onMapClickPin,
    onMapClickAddWaypoint,
    onDragWaypoint,
  };

  const toDisplay = (wgs: LatLon): [number, number] => {
    const cfg = LAYER_CONFIG[mapLayer];
    if (cfg.usesGCJ && chinaAutoCorrect && !isOutOfChina(wgs)) {
      const gcj = wgs84ToGcj02(wgs);
      return [gcj.latitude, gcj.longitude];
    }
    return [wgs.latitude, wgs.longitude];
  };

  const fromDisplay = (latlng: L.LatLng): LatLon => {
    const { mapLayer: layer, chinaAutoCorrect: autoCorrect } = callbacksRef.current;
    const cfg = LAYER_CONFIG[layer];
    const coord = { latitude: latlng.lat, longitude: latlng.lng };
    if (cfg.usesGCJ && autoCorrect && !isOutOfChina(coord)) {
      return gcj02ToWgs84(coord);
    }
    return coord;
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const startCenter = initialView?.center ?? { latitude: 31.30412, longitude: 120.63132 };
    const startZoom = initialView?.zoom ?? 15;
    const initialDisplay = toDisplay(startCenter);
    const map = L.map(containerRef.current, {
      center: initialDisplay,
      zoom: startZoom,
      minZoom: 3,
      maxZoom: 21,
      zoomControl: false,
      attributionControl: true,
    });

    map.on("click", (e: L.LeafletMouseEvent) => {
      setContextMenu(null);
      const wgs = fromDisplay(e.latlng);
      if (callbacksRef.current.activeMode === "route") {
        callbacksRef.current.onMapClickAddWaypoint(wgs);
      } else {
        callbacksRef.current.onMapClickPin(wgs);
      }
    });

    map.on("contextmenu", (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault();
      const wgs = fromDisplay(e.latlng);
      setContextMenu({ x: e.originalEvent.clientX, y: e.originalEvent.clientY, wgs });
    });

    map.on("movestart", () => setContextMenu(null));
    map.on("dragstart", () => {
      if (callbacksRef.current.followBeacon) {
        callbacksRef.current.onDisableFollow();
      }
    });
    map.on("moveend", () => {
      callbacksRef.current.onViewportChange?.(fromDisplay(map.getCenter()), map.getZoom());
    });
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Swap tile layer when mapLayer changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (overlayTileLayerRef.current) {
      map.removeLayer(overlayTileLayerRef.current);
      overlayTileLayerRef.current = null;
    }
    const cfg = LAYER_CONFIG[mapLayer];
    const layer = L.tileLayer(cfg.url, {
      subdomains: cfg.subdomains || ["a", "b", "c"],
      minZoom: 3,
      maxZoom: 21,
      maxNativeZoom: cfg.maxNativeZoom,
      keepBuffer: 4,
      attribution: cfg.attribution,
    });
    layer.addTo(map);
    tileLayerRef.current = layer;

    if (cfg.overlayUrl) {
      const overlay = L.tileLayer(cfg.overlayUrl, {
        subdomains: cfg.subdomains || ["1", "2", "3", "4"],
        minZoom: 3,
        maxZoom: 21,
        maxNativeZoom: cfg.maxNativeZoom,
        keepBuffer: 4,
        zIndex: 2,
      });
      overlay.addTo(map);
      overlayTileLayerRef.current = overlay;
    }
  }, [mapLayer]);

  // Sync Target Pin Marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!selectedPin) {
      if (pinMarkerRef.current) {
        map.removeLayer(pinMarkerRef.current);
        pinMarkerRef.current = null;
      }
      return;
    }
    const pos = toDisplay(selectedPin);
    if (pinMarkerRef.current) {
      pinMarkerRef.current.setLatLng(pos);
    } else {
      const icon = L.divIcon({
        className: "",
        html: '<div class="locus-pin-dot"></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      pinMarkerRef.current = L.marker(pos, { icon, zIndexOffset: 200 }).addTo(map);
    }
  }, [selectedPin, mapLayer, chinaAutoCorrect]);

  // Sync Active Simulated Beacon Marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!activeSimulated) {
      if (beaconMarkerRef.current) {
        map.removeLayer(beaconMarkerRef.current);
        beaconMarkerRef.current = null;
      }
      beaconIconStateRef.current = null;
      return;
    }
    const pos = toDisplay(activeSimulated);
    const roundedHeading = ((Math.round(activeHeading) % 360) + 360) % 360;
    const buildIcon = () => {
      const headingArrow = isPlaying
        ? `<div style="position:absolute;left:50%;top:2px;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:10px solid #0a7aff;transform:translateX(-50%) rotate(${roundedHeading}deg);transform-origin:50% 22px;"></div>`
        : "";
      return L.divIcon({
        className: "",
        html: `<div class="locus-beacon-wrap"><div class="locus-beacon-pulse"></div>${headingArrow}<div class="locus-beacon-core"></div></div>`,
        iconSize: [48, 48],
        iconAnchor: [24, 24],
      });
    };

    if (beaconMarkerRef.current) {
      beaconMarkerRef.current.setLatLng(pos);
      const prev = beaconIconStateRef.current;
      if (!prev || prev.heading !== roundedHeading || prev.isPlaying !== isPlaying) {
        beaconMarkerRef.current.setIcon(buildIcon());
        beaconIconStateRef.current = { heading: roundedHeading, isPlaying };
      }
    } else {
      beaconMarkerRef.current = L.marker(pos, { icon: buildIcon(), zIndexOffset: 500 }).addTo(map);
      beaconIconStateRef.current = { heading: roundedHeading, isPlaying };
    }

    if (followBeacon) {
      map.panTo(pos, { animate: false });
    }
  }, [activeSimulated, activeHeading, isPlaying, mapLayer, chinaAutoCorrect, followBeacon]);

  // Sync Waypoints
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const activeIds = new Set(waypoints.map((w) => w.id));

    for (const [id, marker] of wpMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        map.removeLayer(marker);
        wpMarkersRef.current.delete(id);
      }
    }

    waypoints.forEach((wp, idx) => {
      const pos = toDisplay(wp);
      const color = idx === 0 ? "#29b870" : idx === waypoints.length - 1 ? "#e6474d" : "#0a7aff";
      const icon = L.divIcon({
        className: "",
        html: `<div class="locus-wp-badge" style="background:${color}">${idx + 1}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const existing = wpMarkersRef.current.get(wp.id);
      if (existing) {
        existing.setLatLng(pos);
        existing.setIcon(icon);
      } else {
        const marker = L.marker(pos, { icon, draggable: true, zIndexOffset: 350 }).addTo(map);
        marker.on("dragend", () => {
          callbacksRef.current.onDragWaypoint(wp.id, fromDisplay(marker.getLatLng()));
        });
        wpMarkersRef.current.set(wp.id, marker);
      }
    });
  }, [waypoints, mapLayer, chinaAutoCorrect]);

  // Sync Route Polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (routeLineRef.current) {
      map.removeLayer(routeLineRef.current);
      routeLineRef.current = null;
    }
    if (resolvedPath.length >= 2) {
      const latlngs = resolvedPath.map((pt) => toDisplay(pt));
      routeLineRef.current = L.polyline(latlngs, {
        color: "#0a7aff",
        weight: 4.5,
        opacity: 0.9,
        dashArray: routingMode === "direct" ? "8 6" : undefined,
      }).addTo(map);
    }
  }, [resolvedPath, routingMode, mapLayer, chinaAutoCorrect]);

  // Sync Completed Trail Polyline (update in place to avoid 20Hz layer churn)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (completedTrail.length < 2) {
      if (trailLineRef.current) {
        map.removeLayer(trailLineRef.current);
        trailLineRef.current = null;
      }
      return;
    }
    const latlngs = completedTrail.map((pt) => toDisplay(pt));
    if (trailLineRef.current) {
      trailLineRef.current.setLatLngs(latlngs);
    } else {
      trailLineRef.current = L.polyline(latlngs, {
        color: "#29b870",
        weight: 5.5,
        opacity: 0.95,
      }).addTo(map);
    }
  }, [completedTrail, mapLayer, chinaAutoCorrect]);

  // Handle Viewport Requests
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !viewportAction) return;
    if (viewportAction.type === "center" && viewportAction.center) {
      map.setView(toDisplay(viewportAction.center), viewportAction.zoom ?? Math.max(map.getZoom(), 15), { animate: true });
    } else if (viewportAction.type === "fitRoute") {
      if (routeLineRef.current) {
        map.fitBounds(routeLineRef.current.getBounds(), { padding: [70, 70], maxZoom: 18, animate: true });
      } else if (activeSimulated || selectedPin) {
        const target = activeSimulated || selectedPin!;
        map.setView(toDisplay(target), Math.max(map.getZoom(), 15), { animate: true });
      }
    } else if (viewportAction.type === "zoomIn") {
      map.zoomIn();
    } else if (viewportAction.type === "zoomOut") {
      map.zoomOut();
    }
  }, [viewportAction]);

  return (
    <>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      {contextMenu && (
        <div
          className="context-menu glass-surface"
          style={{ left: Math.min(contextMenu.x, window.innerWidth - 220), top: Math.min(contextMenu.y, window.innerHeight - 170) }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              onContextTeleport(contextMenu.wgs);
              setContextMenu(null);
            }}
          >
            立即虚拟定位到此处
          </button>
          <button
            onClick={() => {
              onMapClickAddWaypoint(contextMenu.wgs);
              setContextMenu(null);
            }}
          >
            添加为轨迹途经点
          </button>
          <button
            onClick={() => {
              onContextFavorite(contextMenu.wgs);
              setContextMenu(null);
            }}
          >
            收藏此地点
          </button>
          <button
            onClick={() => {
              onCopyWGS84(contextMenu.wgs);
              setContextMenu(null);
            }}
          >
            复制 WGS-84 ({contextMenu.wgs.latitude.toFixed(5)}, {contextMenu.wgs.longitude.toFixed(5)})
          </button>
        </div>
      )}
    </>
  );
};
