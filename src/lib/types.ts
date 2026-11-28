export type CoordinateSystem = "wgs84" | "gcj02" | "bd09";
export type RoutingMode = "direct" | "walking" | "automobile";
export type LoopMode = "once" | "loop" | "pingPong";
export type ControlMode = "pin" | "route" | "library";
export type MapLayerId = "amap_standard" | "amap_satellite" | "osm_standard";
export type PlaybackState = "idle" | "playing" | "paused";

export interface LatLon {
  latitude: number;
  longitude: number;
}

export interface CoordinatePoint extends LatLon {
  id: string;
  name?: string | null;
}

export interface SavedRoute {
  id: string;
  name: string;
  notes: string;
  waypoints: CoordinatePoint[];
  speedMps: number;
  routingMode: RoutingMode;
  loopMode: LoopMode;
  loopCount: number;
  closeLoop: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedPin extends LatLon {
  id: string;
  name: string;
  subtitle: string;
  createdAt: string;
}

export interface IOSDevice {
  id: string;
  udid: string;
  name: string;
  model: string;
  osVersion: string;
  kind: "physical" | "simulator";
  transport: "usb" | "wifi" | "tunnel" | "simulator" | "unknown";
  connectionState: "connected" | "available" | "unavailable";
  developerModeEnabled: boolean | null;
  backend: string;
  rsdAddress?: string | null;
  rsdPort?: number | null;
}

export interface EnvironmentStatus {
  platform: string;
  isAdmin: boolean;
  pymobiledevice3Available: boolean;
  userspaceTunnelAvailable?: boolean;
  tunneldRunning: boolean;
  activeTunnelCount: number;
  devicectlAvailable: boolean;
  hints: string[];
}

export interface SearchResultItem extends LatLon {
  title: string;
  subtitle: string;
  source?: "amap" | "arcgis" | "osm";
}

export interface WirelessPairedRecord {
  identifier: string;
  name?: string | null;
  model?: string | null;
  hasAltIrk: boolean;
}

export interface PairHostState {
  status: "idle" | "advertising" | "pin_ready" | "paired" | "cancelled" | "error";
  hostName: string;
  pin?: string | null;
  pairedDevice?: { name: string; model: string; udid: string } | null;
  error?: string | null;
}

export interface WirelessStatus {
  pairedRecords: WirelessPairedRecord[];
  pairHost: PairHostState;
  userspaceTunnelAvailable: boolean;
}

export interface SpeedPreset {
  id: string;
  name: string;
  speedMps: number;
}

export const SPEED_PRESETS: SpeedPreset[] = [
  { id: "walk", name: "步行", speedMps: 1.4 },
  { id: "jog", name: "慢跑", speedMps: 2.8 },
  { id: "bike", name: "骑行", speedMps: 5.0 },
  { id: "drive", name: "驾车", speedMps: 13.9 },
  { id: "highway", name: "高速", speedMps: 27.8 },
];
