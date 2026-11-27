import {
  EnvironmentStatus,
  IOSDevice,
  LatLon,
  RoutingMode,
  SavedPin,
  SavedRoute,
  SearchResultItem,
} from "./types";

let cachedBaseUrl: string | null = null;

export async function getBackendBaseUrl(): Promise<string> {
  if (cachedBaseUrl) return cachedBaseUrl;
  const tauriInternals = (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  if (tauriInternals) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const url = await invoke<string>("get_backend_url");
      if (url) {
        cachedBaseUrl = url;
        return url;
      }
    } catch {
      // Fallback below
    }
  }
  cachedBaseUrl = "http://127.0.0.1:18923";
  return cachedBaseUrl;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const base = await getBackendBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) message = String(data.detail);
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<{ status: string; environment: EnvironmentStatus }>("/api/health"),
  listDevices: () => request<{ devices: IOSDevice[]; environment: EnvironmentStatus }>("/api/devices"),
  startTunnel: () => request<{ started: boolean; alreadyRunning: boolean; activeTunnelCount: number }>("/api/tunnel/start", { method: "POST" }),
  mountDDI: (deviceId: string) => request<{ ok: boolean; message: string }>(`/api/devices/${encodeURIComponent(deviceId)}/mount-ddi`, { method: "POST" }),
  setLocation: (deviceId: string, latitude: number, longitude: number) =>
    request<{ ok: boolean }>("/api/location/set", {
      method: "POST",
      body: JSON.stringify({ device_id: deviceId, latitude, longitude }),
    }),
  clearLocation: (deviceId: string) =>
    request<{ ok: boolean }>("/api/location/clear", {
      method: "POST",
      body: JSON.stringify({ device_id: deviceId }),
    }),
  getRoutes: () => request<{ routes: SavedRoute[] }>("/api/routes"),
  saveRoute: (route: Partial<SavedRoute>) =>
    request<{ route: SavedRoute; routes: SavedRoute[] }>("/api/routes", {
      method: "POST",
      body: JSON.stringify(route),
    }),
  deleteRoute: (id: string) => request<{ routes: SavedRoute[] }>(`/api/routes/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getPins: () => request<{ pins: SavedPin[] }>("/api/pins"),
  savePin: (pin: Partial<SavedPin>) =>
    request<{ pin: SavedPin; pins: SavedPin[] }>("/api/pins", {
      method: "POST",
      body: JSON.stringify(pin),
    }),
  deletePin: (id: string) => request<{ pins: SavedPin[] }>(`/api/pins/${encodeURIComponent(id)}`, { method: "DELETE" }),
  exportGPX: (name: string, waypoints: LatLon[], closeLoop: boolean) =>
    request<{ gpx: string }>("/api/gpx/export", {
      method: "POST",
      body: JSON.stringify({ name, waypoints, closeLoop }),
    }),
  importRoute: (filename: string, content: string, applyGCJCorrection: boolean) =>
    request<{ routes: SavedRoute[] }>("/api/gpx/import", {
      method: "POST",
      body: JSON.stringify({ filename, content, applyGCJCorrection }),
    }),
  snapRoute: (waypoints: LatLon[], mode: RoutingMode, chinaAutoCorrect: boolean) =>
    request<{ path: LatLon[]; snapped: boolean }>("/api/routing/snap", {
      method: "POST",
      body: JSON.stringify({ waypoints, mode, chinaAutoCorrect }),
    }),
  searchPlaces: (q: string) => request<{ results: SearchResultItem[] }>(`/api/search?q=${encodeURIComponent(q)}`),
};
