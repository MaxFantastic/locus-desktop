import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, PanelLeftOpen, X } from "lucide-react";
import { api } from "./lib/api";
import {
  completedSubpath,
  convertCoordinate,
  cumulativeDistances,
  interpolateAlongPath,
  offsetCoordinate,
  parseCoordinateString,
  totalDistance,
  totalPlannedDistance,
} from "./lib/geo";
import {
  ControlMode,
  CoordinatePoint,
  CoordinateSystem,
  EnvironmentStatus,
  IOSDevice,
  LatLon,
  LoopMode,
  MapLayerId,
  PlaybackState,
  RoutingMode,
  SavedPin,
  SavedRoute,
  SearchResultItem,
} from "./lib/types";
import { MapCanvas, ViewportAction } from "./components/MapCanvas";
import { TopDeviceBar } from "./components/TopDeviceBar";
import { Sidebar } from "./components/Sidebar";
import { PinModePanel } from "./components/PinModePanel";
import { RouteModePanel } from "./components/RouteModePanel";
import { LibraryPanel } from "./components/LibraryPanel";
import { PlaybackDock } from "./components/PlaybackDock";
import { MapControls } from "./components/MapControls";
import { SavePinModal, SaveRouteModal, SetupGuideModal, WirelessModal } from "./components/Modals";

const PREFS_STORAGE_KEY = "locus_desktop_prefs_v1";

interface PersistedPrefs {
  mapLayer?: MapLayerId;
  chinaAutoCorrect?: boolean;
  coordSystem?: CoordinateSystem;
  nudgeStepMeters?: number;
  routingMode?: RoutingMode;
  closeLoop?: boolean;
  speedMps?: number;
  loopMode?: LoopMode;
  loopCount?: number;
  naturalJitter?: boolean;
  followBeacon?: boolean;
  amapKey?: string;
  savedViewport?: { center: LatLon; zoom: number };
}

function loadPersistedPrefs(): PersistedPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: PersistedPrefs = {};
    if (parsed.mapLayer === "amap_standard" || parsed.mapLayer === "amap_satellite" || parsed.mapLayer === "osm_standard") {
      out.mapLayer = parsed.mapLayer;
    }
    if (typeof parsed.chinaAutoCorrect === "boolean") out.chinaAutoCorrect = parsed.chinaAutoCorrect;
    if (parsed.coordSystem === "wgs84" || parsed.coordSystem === "gcj02" || parsed.coordSystem === "bd09") {
      out.coordSystem = parsed.coordSystem;
    }
    if (typeof parsed.nudgeStepMeters === "number" && [5, 20, 100, 500].includes(parsed.nudgeStepMeters)) {
      out.nudgeStepMeters = parsed.nudgeStepMeters;
    }
    if (parsed.routingMode === "direct" || parsed.routingMode === "walking" || parsed.routingMode === "automobile") {
      out.routingMode = parsed.routingMode;
    }
    if (typeof parsed.closeLoop === "boolean") out.closeLoop = parsed.closeLoop;
    if (typeof parsed.speedMps === "number" && Number.isFinite(parsed.speedMps) && parsed.speedMps >= 0.5 && parsed.speedMps <= 50) {
      out.speedMps = parsed.speedMps;
    }
    if (parsed.loopMode === "once" || parsed.loopMode === "loop" || parsed.loopMode === "pingPong") {
      out.loopMode = parsed.loopMode;
    }
    if (typeof parsed.loopCount === "number" && Number.isFinite(parsed.loopCount) && parsed.loopCount >= 0 && parsed.loopCount <= 999) {
      out.loopCount = Math.round(parsed.loopCount);
    }
    if (typeof parsed.naturalJitter === "boolean") out.naturalJitter = parsed.naturalJitter;
    if (typeof parsed.followBeacon === "boolean") out.followBeacon = parsed.followBeacon;
    if (typeof parsed.amapKey === "string") out.amapKey = parsed.amapKey;
    if (
      parsed.savedViewport &&
      typeof parsed.savedViewport === "object" &&
      parsed.savedViewport.center &&
      typeof parsed.savedViewport.center.latitude === "number" &&
      typeof parsed.savedViewport.center.longitude === "number" &&
      Number.isFinite(parsed.savedViewport.center.latitude) &&
      Number.isFinite(parsed.savedViewport.center.longitude) &&
      typeof parsed.savedViewport.zoom === "number" &&
      Number.isFinite(parsed.savedViewport.zoom)
    ) {
      out.savedViewport = {
        center: { latitude: parsed.savedViewport.center.latitude, longitude: parsed.savedViewport.center.longitude },
        zoom: Math.min(21, Math.max(3, Math.round(parsed.savedViewport.zoom))),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export const App: React.FC = () => {
  const initialPrefs = useMemo(() => loadPersistedPrefs(), []);

  // Devices & Environment
  const [devices, setDevices] = useState<IOSDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [environment, setEnvironment] = useState<EnvironmentStatus | null>(null);
  const [isRefreshingDevices, setIsRefreshingDevices] = useState(false);
  const [isDispatching, setIsDispatching] = useState(false);

  // UI & Notifications
  const [activeMode, setActiveMode] = useState<ControlMode>("pin");
  const [mapLayer, setMapLayer] = useState<MapLayerId>(initialPrefs.mapLayer ?? "amap_standard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [showSaveRouteModal, setShowSaveRouteModal] = useState(false);
  const [showSavePinModal, setShowSavePinModal] = useState(false);
  const [showWirelessModal, setShowWirelessModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [viewportAction, setViewportAction] = useState<ViewportAction | null>(null);
  const [followBeacon, setFollowBeacon] = useState<boolean>(initialPrefs.followBeacon ?? true);
  const [amapKey, setAmapKey] = useState<string>(initialPrefs.amapKey ?? "");
  const [savedViewport, setSavedViewport] = useState<{ center: LatLon; zoom: number } | null>(
    initialPrefs.savedViewport ?? null
  );

  // Coordinate & Pin state (stored internally in WGS-84)
  const [chinaAutoCorrect, setChinaAutoCorrect] = useState(initialPrefs.chinaAutoCorrect ?? true);
  const [coordSystem, setCoordSystem] = useState<CoordinateSystem>(initialPrefs.coordSystem ?? "wgs84");
  const initialPin = useMemo<LatLon>(() => initialPrefs.savedViewport?.center ?? { latitude: 31.30412, longitude: 120.63132 }, [initialPrefs]);
  const [selectedPin, setSelectedPin] = useState<LatLon | null>(initialPin);
  const [latInput, setLatInput] = useState(() => convertCoordinate(initialPin, "wgs84", initialPrefs.coordSystem ?? "wgs84").latitude.toFixed(6));
  const [lonInput, setLonInput] = useState(() => convertCoordinate(initialPin, "wgs84", initialPrefs.coordSystem ?? "wgs84").longitude.toFixed(6));
  const [nudgeStepMeters, setNudgeStepMeters] = useState(initialPrefs.nudgeStepMeters ?? 20);
  const [activeSimulated, setActiveSimulated] = useState<LatLon | null>(null);
  const [activeHeading, setActiveHeading] = useState(0);
  const [isSimulating, setIsSimulating] = useState(false);

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Route & Playback
  const [waypoints, setWaypoints] = useState<CoordinatePoint[]>([]);
  const [undoStack, setUndoStack] = useState<CoordinatePoint[][]>([]);
  const [resolvedPath, setResolvedPath] = useState<LatLon[]>([]);
  const [routingMode, setRoutingMode] = useState<RoutingMode>(initialPrefs.routingMode ?? "walking");
  const [isResolvingRoute, setIsResolvingRoute] = useState(false);
  const [closeLoop, setCloseLoop] = useState(initialPrefs.closeLoop ?? false);
  const [speedMps, setSpeedMps] = useState(initialPrefs.speedMps ?? 1.4);
  const [loopMode, setLoopMode] = useState<LoopMode>(initialPrefs.loopMode ?? "once");
  const [loopCount, setLoopCount] = useState(initialPrefs.loopCount ?? 0);
  const [naturalJitter, setNaturalJitter] = useState(initialPrefs.naturalJitter ?? true);

  const [playbackState, setPlaybackState] = useState<PlaybackState>("idle");
  const [traveledDistance, setTraveledDistance] = useState(0);
  const [progress, setProgress] = useState(0);
  const [completedTrail, setCompletedTrail] = useState<LatLon[]>([]);
  const [completedLoops, setCompletedLoops] = useState(0);
  const [effectiveSpeedMps, setEffectiveSpeedMps] = useState(1.4);
  const [isMovingForward, setIsMovingForward] = useState(true);

  // Library
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
  const [savedPins, setSavedPins] = useState<SavedPin[]>([]);
  const [applyGCJOnImport, setApplyGCJOnImport] = useState(false);

  // Refs for 20Hz playback loop & coalescing device dispatch
  const toastTimerRef = useRef<number | null>(null);
  const refreshInFlightRef = useRef(false);
  const suppressNextSearchRef = useRef(false);
  const searchNonceRef = useRef(0);
  const playbackRef = useRef({
    traveled: 0,
    forward: true,
    completedLoops: 0,
    elapsed: 0,
    lastDispatchTime: 0,
    inFlight: false,
    pendingCoord: null as LatLon | null,
  });

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const syncInputsFromPin = useCallback((pin: LatLon | null, sys: CoordinateSystem) => {
    if (!pin) return;
    const converted = convertCoordinate(pin, "wgs84", sys);
    setLatInput(converted.latitude.toFixed(6));
    setLonInput(converted.longitude.toFixed(6));
  }, []);

  const refreshDevices = useCallback(async (silent = false, forceWireless = false) => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    if (!silent) setIsRefreshingDevices(true);
    try {
      const data = await api.listDevices(forceWireless);
      setDevices(data.devices);
      setEnvironment(data.environment);
      setSelectedDeviceId((prev) => {
        if (prev && data.devices.some((d) => d.id === prev)) return prev;
        const preferred = data.devices.find((d) => d.connectionState !== "unavailable") || data.devices[0];
        return preferred?.id || "";
      });
      if (!silent) {
        const ready = data.devices.filter((d) => d.connectionState !== "unavailable").length;
        showToast(data.devices.length ? `已刷新设备：${ready} 台可用` : "未检测到已配对 iPhone");
      }
    } catch (err) {
      if (!silent) setErrorMsg((err as Error).message);
    } finally {
      refreshInFlightRef.current = false;
      if (!silent) setIsRefreshingDevices(false);
    }
  }, [showToast]);

  // Persist user preferences to localStorage
  useEffect(() => {
    try {
      const payload: PersistedPrefs = {
        mapLayer,
        chinaAutoCorrect,
        coordSystem,
        nudgeStepMeters,
        routingMode,
        closeLoop,
        speedMps,
        loopMode,
        loopCount,
        naturalJitter,
        followBeacon,
        amapKey: amapKey || undefined,
        savedViewport: savedViewport ?? undefined,
      };
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota/storage errors
    }
  }, [
    mapLayer,
    chinaAutoCorrect,
    coordSystem,
    nudgeStepMeters,
    routingMode,
    closeLoop,
    speedMps,
    loopMode,
    loopCount,
    naturalJitter,
    followBeacon,
    amapKey,
    savedViewport,
  ]);

  // Initial load of devices + routes + pins (retry once if sidecar is still warming up)
  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      for (let attempt = 0; attempt < 10; attempt++) {
        if (cancelled) return;
        try {
          const [devRes, routesRes, pinsRes] = await Promise.all([
            api.listDevices(),
            api.getRoutes(),
            api.getPins(),
          ]);
          if (cancelled) return;
          setDevices(devRes.devices);
          setEnvironment(devRes.environment);
          const preferred = devRes.devices.find((d) => d.connectionState !== "unavailable") || devRes.devices[0];
          if (preferred) setSelectedDeviceId(preferred.id);
          setSavedRoutes(routesRes.routes);
          setSavedPins(pinsRes.pins);
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    };
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // USB hot-plug & window focus silent device refresh
  useEffect(() => {
    if (playbackState === "playing") return;
    const timer = window.setInterval(() => {
      void refreshDevices(true);
    }, 4500);
    const onFocus = () => {
      void refreshDevices(true);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [playbackState, refreshDevices]);

  // Recompute resolved path when waypoints / routingMode / closeLoop change
  useEffect(() => {
    let cancelled = false;
    if (waypoints.length < 2) {
      setResolvedPath(waypoints.map((w) => ({ latitude: w.latitude, longitude: w.longitude })));
      setIsResolvingRoute(false);
      return;
    }

    const sequence = closeLoop ? [...waypoints, waypoints[0]] : waypoints;
    const baseCoords = sequence.map((w) => ({ latitude: w.latitude, longitude: w.longitude }));
    setResolvedPath(baseCoords);

    if (routingMode === "direct") {
      setIsResolvingRoute(false);
      return;
    }

    setIsResolvingRoute(true);
    api
      .snapRoute(baseCoords, routingMode, chinaAutoCorrect)
      .then((res) => {
        if (!cancelled && res.path.length >= 2) {
          setResolvedPath(res.path);
        }
      })
      .catch(() => {
        // Keep straight preview
      })
      .finally(() => {
        if (!cancelled) setIsResolvingRoute(false);
      });

    return () => {
      cancelled = true;
    };
  }, [waypoints, routingMode, closeLoop, chinaAutoCorrect]);

  const resolvedCumDistances = useMemo(() => cumulativeDistances(resolvedPath), [resolvedPath]);
  const singleLapDistance = useMemo(
    () => (resolvedCumDistances.length > 0 ? resolvedCumDistances[resolvedCumDistances.length - 1] : totalDistance(resolvedPath)),
    [resolvedCumDistances, resolvedPath]
  );
  const hasFiniteMultiLoop = loopMode !== "once" && loopCount > 0;
  const plannedTotalDistance = useMemo(
    () => totalPlannedDistance(singleLapDistance, loopMode, loopCount),
    [singleLapDistance, loopMode, loopCount]
  );

  const totalTraveledOverall = useMemo(() => {
    if (loopMode === "once") return traveledDistance;
    if (loopMode === "loop") return completedLoops * singleLapDistance + traveledDistance;
    const lapPart = isMovingForward ? traveledDistance : singleLapDistance + Math.max(0, singleLapDistance - traveledDistance);
    return completedLoops * singleLapDistance * 2 + lapPart;
  }, [loopMode, completedLoops, singleLapDistance, traveledDistance, isMovingForward]);

  const estimatedTotalDuration = speedMps > 0.05 ? plannedTotalDistance / speedMps : 0;
  const remainingDuration = useMemo(() => {
    if (speedMps <= 0.05) return 0;
    if (loopMode === "once" || loopCount > 0) {
      return Math.max(0, plannedTotalDistance - totalTraveledOverall) / speedMps;
    }
    const lapRem = isMovingForward ? Math.max(0, singleLapDistance - traveledDistance) : traveledDistance;
    return lapRem / speedMps;
  }, [speedMps, loopMode, loopCount, plannedTotalDistance, totalTraveledOverall, isMovingForward, singleLapDistance, traveledDistance]);

  const requireReadyDevice = useCallback((): IOSDevice | null => {
    const dev = devices.find((d) => d.id === selectedDeviceId);
    if (!dev) {
      setErrorMsg("请先在顶部连接并选择一台 iPhone 或模拟器。");
      return null;
    }
    if (dev.connectionState === "unavailable") {
      setErrorMsg(`「${dev.name}」处于离线状态，请连接 USB 数据线并解锁屏幕。`);
      return null;
    }
    if (dev.developerModeEnabled === false) {
      setErrorMsg(`「${dev.name}」尚未开启开发者模式，请点击右上角 ? 查看指引。`);
      setShowGuideModal(true);
      return null;
    }
    return dev;
  }, [devices, selectedDeviceId]);

  const teleportTo = useCallback(
    async (coord: LatLon, label?: string) => {
      const dev = requireReadyDevice();
      if (!dev) return;
      if (playbackState !== "idle") setPlaybackState("idle");

      setIsDispatching(true);
      try {
        await api.setLocation(dev.id, coord.latitude, coord.longitude);
        setSelectedPin(coord);
        setActiveSimulated(coord);
        setIsSimulating(true);
        syncInputsFromPin(coord, coordSystem);
        setErrorMsg(null);
        if (label) showToast(label);
      } catch (err) {
        setErrorMsg((err as Error).message);
      } finally {
        setIsDispatching(false);
      }
    },
    [requireReadyDevice, playbackState, syncInputsFromPin, coordSystem, showToast]
  );

  const handleClearLocation = useCallback(async () => {
    setPlaybackState("idle");
    const dev = devices.find((d) => d.id === selectedDeviceId);
    if (!dev) {
      setActiveSimulated(null);
      setIsSimulating(false);
      return;
    }
    try {
      await api.clearLocation(dev.id);
      setActiveSimulated(null);
      setIsSimulating(false);
      setCompletedTrail([]);
      showToast("已恢复真实 GPS 定位");
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }, [devices, selectedDeviceId, showToast]);

  const dispatchDeviceCoordCoalesced = useCallback(
    (deviceId: string, coord: LatLon, forceImmediate: boolean) => {
      const state = playbackRef.current;
      state.pendingCoord = coord;
      const now = performance.now();
      if (state.inFlight || (!forceImmediate && now - state.lastDispatchTime < 850)) return;

      const sendNext = async () => {
        const next = state.pendingCoord;
        if (!next) return;
        state.pendingCoord = null;
        state.inFlight = true;
        state.lastDispatchTime = performance.now();
        try {
          await api.setLocation(deviceId, next.latitude, next.longitude);
        } catch (err) {
          setErrorMsg((err as Error).message);
          setPlaybackState("paused");
        } finally {
          state.inFlight = false;
          if (state.pendingCoord && performance.now() - state.lastDispatchTime >= 850) {
            sendNext();
          }
        }
      };
      void sendNext();
    },
    []
  );

  // 20Hz Interactive Playback Loop
  useEffect(() => {
    if (playbackState !== "playing") return;
    const dev = devices.find((d) => d.id === selectedDeviceId);
    if (!dev || resolvedPath.length < 2 || singleLapDistance <= 0.1) {
      setPlaybackState("idle");
      return;
    }

    let lastTick = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, Math.max(0.01, (now - lastTick) / 1000));
      lastTick = now;

      const pb = playbackRef.current;
      pb.elapsed += dt;

      const factor = naturalJitter ? 1.0 + 0.10 * Math.sin(pb.elapsed * 0.85) + 0.04 * Math.cos(pb.elapsed * 2.1) : 1.0;
      const currSpeed = Math.max(0.2, speedMps * factor);
      setEffectiveSpeedMps(currSpeed);

      const step = currSpeed * dt;
      pb.traveled = pb.forward ? pb.traveled + step : pb.traveled - step;

      let finished = false;
      let finishToast = "轨迹模拟已到达终点";

      if (pb.traveled >= singleLapDistance) {
        if (loopMode === "once") {
          pb.traveled = singleLapDistance;
          finished = true;
        } else if (loopMode === "loop") {
          pb.completedLoops += 1;
          setCompletedLoops(pb.completedLoops);
          if (loopCount > 0 && pb.completedLoops >= loopCount) {
            pb.traveled = singleLapDistance;
            finished = true;
            finishToast = `已完成 ${loopCount} 次循环模拟`;
          } else {
            pb.traveled = pb.traveled % singleLapDistance;
          }
        } else {
          pb.traveled = Math.max(0, singleLapDistance - (pb.traveled - singleLapDistance));
          pb.forward = false;
          setIsMovingForward(false);
        }
      } else if (pb.traveled <= 0) {
        if (loopMode === "pingPong") {
          pb.completedLoops += 1;
          setCompletedLoops(pb.completedLoops);
          if (loopCount > 0 && pb.completedLoops >= loopCount) {
            pb.traveled = 0;
            finished = true;
            finishToast = `已完成 ${loopCount} 次往返模拟`;
          } else {
            pb.traveled = Math.abs(pb.traveled);
            pb.forward = true;
            setIsMovingForward(true);
          }
        } else {
          pb.traveled = 0;
        }
      }

      const sample = interpolateAlongPath(resolvedPath, pb.traveled, resolvedCumDistances);
      let coord = sample.coordinate;
      if (naturalJitter && !finished) {
        const drift = 1.2 * Math.sin(pb.elapsed * 1.7);
        coord = offsetCoordinate(coord, drift, (sample.heading + 90) % 360);
      }

      setTraveledDistance(pb.traveled);
      setProgress(sample.progress);
      setActiveSimulated(coord);
      setActiveHeading(pb.forward ? sample.heading : (sample.heading + 180) % 360);
      setCompletedTrail(completedSubpath(resolvedPath, pb.traveled, resolvedCumDistances));
      setIsSimulating(true);

      dispatchDeviceCoordCoalesced(dev.id, coord, finished);

      if (finished) {
        setPlaybackState("idle");
        showToast(finishToast);
      }
    }, 50);

    return () => window.clearInterval(timer);
  }, [playbackState, devices, selectedDeviceId, resolvedPath, resolvedCumDistances, singleLapDistance, speedMps, loopMode, loopCount, naturalJitter, dispatchDeviceCoordCoalesced, showToast]);

  const startPlayback = useCallback(() => {
    if (resolvedPath.length < 2) {
      setErrorMsg("请至少添加 2 个轨迹点后再开始模拟。");
      return;
    }
    if (!requireReadyDevice()) return;
    if (progress >= 0.999 || (!isMovingForward && progress <= 0.001)) {
      playbackRef.current.traveled = 0;
      playbackRef.current.forward = true;
      playbackRef.current.completedLoops = 0;
      setTraveledDistance(0);
      setProgress(0);
      setIsMovingForward(true);
      setCompletedLoops(0);
      setCompletedTrail([]);
    }
    setPlaybackState("playing");
    setIsSimulating(true);
  }, [resolvedPath, requireReadyDevice, progress, isMovingForward]);

  const stopPlayback = useCallback(() => {
    playbackRef.current.traveled = 0;
    playbackRef.current.forward = true;
    playbackRef.current.completedLoops = 0;
    setPlaybackState("idle");
    setTraveledDistance(0);
    setProgress(0);
    setIsMovingForward(true);
    setCompletedLoops(0);
    setCompletedTrail([]);
  }, []);

  const pushUndo = useCallback((curr: CoordinatePoint[]) => {
    setUndoStack((prev) => [...prev.slice(-24), curr]);
  }, []);

  const appendWaypoint = useCallback(
    (wgs: LatLon, name?: string) => {
      stopPlayback();
      setWaypoints((prev) => {
        pushUndo(prev);
        return [...prev, { id: crypto.randomUUID(), latitude: wgs.latitude, longitude: wgs.longitude, name }];
      });
    },
    [pushUndo, stopPlayback]
  );

  const handleUndoWaypoints = useCallback(() => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    stopPlayback();
    setUndoStack((prev) => prev.slice(0, -1));
    setWaypoints(last);
  }, [undoStack, stopPlayback]);

  const handleNudge = useCallback(
    (bearing: number) => {
      const anchor = activeSimulated || selectedPin || { latitude: 31.30412, longitude: 120.63132 };
      const moved = offsetCoordinate(anchor, nudgeStepMeters, bearing);
      setSelectedPin(moved);
      setActiveHeading(bearing);
      syncInputsFromPin(moved, coordSystem);
      if (isSimulating) {
        void teleportTo(moved);
      } else {
        setViewportAction({ type: "center", center: moved, zoom: 17, nonce: Date.now() });
      }
    },
    [activeSimulated, selectedPin, nudgeStepMeters, syncInputsFromPin, coordSystem, isSimulating, teleportTo]
  );

  // Global keyboard shortcuts: Space (play/pause), Arrow/WASD (nudge in pin mode), Ctrl+Z (undo waypoint)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showSaveRouteModal || showSavePinModal || showGuideModal || showWirelessModal) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;

      if (e.code === "Space" && waypoints.length >= 2 && (activeMode === "route" || playbackState !== "idle")) {
        if (tag === "BUTTON" || target?.closest("button")) return;
        e.preventDefault();
        if (playbackState === "playing") setPlaybackState("paused");
        else startPlayback();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        if (activeMode === "route" && undoStack.length > 0) {
          e.preventDefault();
          handleUndoWaypoints();
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && activeMode === "pin") {
        const keyMap: Record<string, number> = {
          ArrowUp: 0,
          w: 0,
          W: 0,
          ArrowRight: 90,
          d: 90,
          D: 90,
          ArrowDown: 180,
          s: 180,
          S: 180,
          ArrowLeft: 270,
          a: 270,
          A: 270,
        };
        const bearing = keyMap[e.key];
        if (bearing !== undefined) {
          if (e.repeat && isDispatching) return;
          e.preventDefault();
          handleNudge(bearing);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showSaveRouteModal,
    showSavePinModal,
    showGuideModal,
    showWirelessModal,
    waypoints.length,
    activeMode,
    playbackState,
    startPlayback,
    undoStack.length,
    handleUndoWaypoints,
    isDispatching,
    handleNudge,
  ]);

  // Debounced live POI search (450ms)
  useEffect(() => {
    if (suppressNextSearchRef.current) {
      suppressNextSearchRef.current = false;
      return;
    }
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2 || parseCoordinateString(trimmed)) {
      if (!trimmed) setSearchResults([]);
      return;
    }
    const nonce = ++searchNonceRef.current;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await api.searchPlaces(trimmed, chinaAutoCorrect, amapKey);
        if (searchNonceRef.current === nonce) {
          setSearchResults(res.results);
        }
      } catch {
        // silent on debounce
      } finally {
        if (searchNonceRef.current === nonce) setIsSearching(false);
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [searchQuery, chinaAutoCorrect, amapKey]);

  const handleSearchSubmit = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    const parsed = parseCoordinateString(trimmed);
    if (parsed) {
      const wgs = convertCoordinate(parsed, coordSystem, "wgs84");
      if (activeMode === "route") appendWaypoint(wgs, "输入坐标");
      else {
        setSelectedPin(wgs);
        syncInputsFromPin(wgs, coordSystem);
      }
      setViewportAction({ type: "center", center: wgs, zoom: 16, nonce: Date.now() });
      setSearchResults([]);
      return;
    }

    const nonce = ++searchNonceRef.current;
    setIsSearching(true);
    try {
      const res = await api.searchPlaces(trimmed, chinaAutoCorrect, amapKey);
      if (searchNonceRef.current === nonce) {
        setSearchResults(res.results);
        if (res.results.length === 0) showToast("未找到匹配地点");
      }
    } catch {
      if (searchNonceRef.current === nonce) showToast("搜索服务暂不可用");
    } finally {
      if (searchNonceRef.current === nonce) setIsSearching(false);
    }
  };

  return (
    <div className="app-shell">
      {!sidebarCollapsed ? (
        <Sidebar
          activeMode={activeMode}
          onChangeMode={setActiveMode}
          isSimulating={isSimulating}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          onSubmitSearch={handleSearchSubmit}
          searchResults={searchResults}
          isSearching={isSearching}
          onSelectSearchResult={(item) => {
            const wgs = { latitude: item.latitude, longitude: item.longitude };
            suppressNextSearchRef.current = true;
            setSearchResults([]);
            setSearchQuery(item.title);
            if (activeMode === "route") appendWaypoint(wgs, item.title);
            else {
              setSelectedPin(wgs);
              syncInputsFromPin(wgs, coordSystem);
            }
            setViewportAction({ type: "center", center: wgs, zoom: 16, nonce: Date.now() });
          }}
          onClearSearch={() => {
            setSearchQuery("");
            setSearchResults([]);
          }}
          onCollapse={() => setSidebarCollapsed(true)}
        >
          {activeMode === "pin" && (
            <PinModePanel
              coordSystem={coordSystem}
              onChangeCoordSystem={(sys) => {
                setCoordSystem(sys);
                syncInputsFromPin(selectedPin, sys);
              }}
              latInput={latInput}
              lonInput={lonInput}
              onChangeLatInput={setLatInput}
              onChangeLonInput={setLonInput}
              onPreviewManualCoord={() => {
                const lat = Number(latInput);
                const lon = Number(lonInput);
                if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
                  setErrorMsg("请输入有效的纬度 (-90 ~ 90) 与经度 (-180 ~ 180)");
                  return;
                }
                const wgs = convertCoordinate({ latitude: lat, longitude: lon }, coordSystem, "wgs84");
                setSelectedPin(wgs);
                setViewportAction({ type: "center", center: wgs, zoom: 16, nonce: Date.now() });
              }}
              chinaAutoCorrect={chinaAutoCorrect}
              onToggleChinaAutoCorrect={setChinaAutoCorrect}
              selectedPin={selectedPin}
              nudgeStepMeters={nudgeStepMeters}
              onChangeNudgeStep={setNudgeStepMeters}
              onNudge={handleNudge}
              onTeleport={() => selectedPin && void teleportTo(selectedPin, "已定位至目标坐标")}
              onOpenFavoriteModal={() => setShowSavePinModal(true)}
              onCopyCoord={(coord, sys) => {
                const conv = convertCoordinate(coord, "wgs84", sys);
                const txt = `${conv.latitude.toFixed(6)}, ${conv.longitude.toFixed(6)}`;
                navigator.clipboard.writeText(txt);
                showToast(`已复制 ${sys.toUpperCase()} 坐标：${txt}`);
              }}
              isDispatching={isDispatching}
            />
          )}

          {activeMode === "route" && (
            <RouteModePanel
              routingMode={routingMode}
              onChangeRoutingMode={setRoutingMode}
              isResolvingRoute={isResolvingRoute}
              closeLoop={closeLoop}
              onToggleCloseLoop={(val) => {
                stopPlayback();
                setCloseLoop(val);
              }}
              speedMps={speedMps}
              onChangeSpeedMps={setSpeedMps}
              loopMode={loopMode}
              onChangeLoopMode={setLoopMode}
              loopCount={loopCount}
              onChangeLoopCount={setLoopCount}
              naturalJitter={naturalJitter}
              onToggleNaturalJitter={setNaturalJitter}
              waypoints={waypoints}
              singleLapDistance={singleLapDistance}
              totalPlannedDistance={plannedTotalDistance}
              hasFiniteMultiLoop={hasFiniteMultiLoop}
              estimatedTotalDuration={estimatedTotalDuration}
              canUndo={undoStack.length > 0}
              playbackState={playbackState}
              onCenterWaypoint={(pt) => setViewportAction({ type: "center", center: pt, zoom: 17, nonce: Date.now() })}
              onRemoveWaypoint={(id) => {
                stopPlayback();
                setWaypoints((prev) => {
                  pushUndo(prev);
                  return prev.filter((w) => w.id !== id);
                });
              }}
              onReverseWaypoints={() => {
                stopPlayback();
                setWaypoints((prev) => {
                  pushUndo(prev);
                  return [...prev].reverse();
                });
              }}
              onUndoWaypoints={handleUndoWaypoints}
              onClearWaypoints={() => {
                stopPlayback();
                setWaypoints((prev) => {
                  pushUndo(prev);
                  return [];
                });
                setResolvedPath([]);
              }}
              onStartPlayback={startPlayback}
              onTogglePlayPause={() => (playbackState === "playing" ? setPlaybackState("paused") : startPlayback())}
              onStopPlayback={stopPlayback}
              onOpenSaveRouteModal={() => setShowSaveRouteModal(true)}
            />
          )}

          {activeMode === "library" && (
            <LibraryPanel
              routes={savedRoutes}
              pins={savedPins}
              applyGCJOnImport={applyGCJOnImport}
              onToggleApplyGCJOnImport={setApplyGCJOnImport}
              onImportFiles={async (files) => {
                const file = files[0];
                if (!file) return;
                try {
                  const content = await file.text();
                  const res = await api.importRoute(file.name, content, applyGCJOnImport);
                  const all = await api.getRoutes();
                  setSavedRoutes(all.routes);
                  if (res.routes[0]) {
                    const first = res.routes[0];
                    setWaypoints(first.waypoints);
                    setSpeedMps(first.speedMps);
                    setRoutingMode(first.routingMode);
                    setLoopMode(first.loopMode);
                    setLoopCount(first.loopCount);
                    setCloseLoop(first.closeLoop);
                    setActiveMode("route");
                    setViewportAction({ type: "fitRoute", nonce: Date.now() });
                  }
                  showToast(`已导入 ${res.routes.length} 条路线`);
                } catch (err) {
                  setErrorMsg((err as Error).message);
                }
              }}
              onExportAllJSON={() => {
                const blob = new Blob([JSON.stringify(savedRoutes, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "locus-routes.json";
                a.click();
                URL.revokeObjectURL(url);
                showToast(`已导出 ${savedRoutes.length} 条路线`);
              }}
              onLoadRoute={(route, autoPlay) => {
                stopPlayback();
                setWaypoints(route.waypoints);
                setSpeedMps(route.speedMps);
                setRoutingMode(route.routingMode);
                setLoopMode(route.loopMode);
                setLoopCount(route.loopCount);
                setCloseLoop(route.closeLoop);
                setActiveMode("route");
                setViewportAction({ type: "fitRoute", nonce: Date.now() });
                if (autoPlay) {
                  window.setTimeout(() => startPlayback(), 450);
                } else {
                  showToast(`已载入路线「${route.name}」`);
                }
              }}
              onExportRouteGPX={async (route) => {
                try {
                  const res = await api.exportGPX(route.name, route.waypoints, route.closeLoop);
                  const blob = new Blob([res.gpx], { type: "application/gpx+xml" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${route.name}.gpx`;
                  a.click();
                  URL.revokeObjectURL(url);
                  showToast("已导出 GPX 文件");
                } catch (err) {
                  setErrorMsg((err as Error).message);
                }
              }}
              onDuplicateRoute={async (route) => {
                const res = await api.saveRoute({
                  ...route,
                  id: undefined,
                  name: `${route.name} 副本`,
                });
                setSavedRoutes(res.routes);
                showToast("已创建路线副本");
              }}
              onDeleteRoute={async (id) => {
                const res = await api.deleteRoute(id);
                setSavedRoutes(res.routes);
              }}
              onTeleportPin={(pin) => {
                setViewportAction({ type: "center", center: pin, zoom: 16, nonce: Date.now() });
                void teleportTo(pin, `已定位至「${pin.name}」`);
              }}
              onDeletePin={async (id) => {
                const res = await api.deletePin(id);
                setSavedPins(res.pins);
              }}
            />
          )}
        </Sidebar>
      ) : (
        <button
          className="btn glass-surface"
          onClick={() => setSidebarCollapsed(false)}
          style={{
            position: "fixed",
            top: 14,
            left: 14,
            zIndex: 50,
            padding: "8px 13px",
            borderRadius: 999,
            fontSize: 12.5,
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          <PanelLeftOpen size={14} /> 控制台
        </button>
      )}

      {/* Map Stage */}
      <main className="map-stage">
        <MapCanvas
          mapLayer={mapLayer}
          chinaAutoCorrect={chinaAutoCorrect}
          activeMode={activeMode}
          selectedPin={selectedPin}
          activeSimulated={activeSimulated}
          activeHeading={activeHeading}
          isPlaying={playbackState === "playing"}
          waypoints={waypoints}
          resolvedPath={resolvedPath}
          completedTrail={completedTrail}
          routingMode={routingMode}
          viewportAction={viewportAction}
          followBeacon={followBeacon}
          onDisableFollow={() => setFollowBeacon(false)}
          initialView={initialPrefs.savedViewport}
          onViewportChange={(center, zoom) => setSavedViewport({ center, zoom })}
          onMapClickPin={(wgs) => {
            setSelectedPin(wgs);
            syncInputsFromPin(wgs, coordSystem);
          }}
          onMapClickAddWaypoint={(wgs) => appendWaypoint(wgs)}
          onDragWaypoint={(id, wgs) => {
            stopPlayback();
            setWaypoints((prev) => {
              pushUndo(prev);
              return prev.map((w) => (w.id === id ? { ...w, latitude: wgs.latitude, longitude: wgs.longitude } : w));
            });
          }}
          onContextTeleport={(wgs) => void teleportTo(wgs, "已虚拟定位到选中位置")}
          onContextFavorite={(wgs) => {
            setSelectedPin(wgs);
            syncInputsFromPin(wgs, coordSystem);
            setShowSavePinModal(true);
          }}
          onCopyWGS84={(wgs) => {
            const txt = `${wgs.latitude.toFixed(6)}, ${wgs.longitude.toFixed(6)}`;
            navigator.clipboard.writeText(txt);
            showToast(`已复制 WGS-84 坐标：${txt}`);
          }}
        />

        {/* Floating Top HUD Stack */}
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 14,
            right: 14,
            zIndex: 30,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            pointerEvents: "none",
          }}
        >
          <div style={{ pointerEvents: "auto" }}>
            <TopDeviceBar
              devices={devices}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={setSelectedDeviceId}
              onRefresh={() => void refreshDevices(false, true)}
              isRefreshing={isRefreshingDevices}
              environment={environment}
              onStartTunnel={async () => {
                try {
                  await api.startTunnel();
                  await refreshDevices(true);
                  showToast("CoreDevice 隧道已启动");
                } catch (err) {
                  setErrorMsg((err as Error).message);
                }
              }}
              isSimulating={isSimulating}
              activeSimulated={activeSimulated}
              onClearLocation={() => void handleClearLocation()}
              onOpenWireless={() => setShowWirelessModal(true)}
              onOpenGuide={() => setShowGuideModal(true)}
            />
          </div>

          {errorMsg && (
            <div
              className="glass-surface"
              style={{
                pointerEvents: "auto",
                maxWidth: 480,
                padding: "9px 14px",
                borderRadius: 12,
                borderColor: "rgba(230, 71, 77, 0.55)",
                display: "flex",
                alignItems: "center",
                gap: 9,
                fontSize: 12,
              }}
            >
              <AlertTriangle size={15} color="var(--accent-red-text)" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{errorMsg}</span>
              <button className="btn" style={{ padding: 4, minWidth: 26, minHeight: 26, background: "transparent", color: "var(--text-secondary)" }} aria-label="关闭错误提示" onClick={() => setErrorMsg(null)}>
                <X size={13} />
              </button>
            </div>
          )}

          {toastMsg && (
            <div
              className="glass-surface"
              style={{
                padding: "7px 14px",
                borderRadius: 999,
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                fontSize: 12,
                fontWeight: 500,
              }}
            >
              <CheckCircle2 size={14} color="var(--accent-green-text)" />
              {toastMsg}
            </div>
          )}
        </div>

        {/* Floating Bottom Row */}
        <div
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: 20,
            zIndex: 30,
            display: "flex",
            alignItems: "flex-end",
            gap: 12,
            pointerEvents: "none",
          }}
        >
          <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
            {waypoints.length >= 2 && (
              <div style={{ pointerEvents: "auto", maxWidth: 560, width: "100%", display: "flex", justifyContent: "center" }}>
                <PlaybackDock
                  playbackState={playbackState}
                  waypointCount={waypoints.length}
                  progress={progress}
                  traveledDistance={traveledDistance}
                  singleLapDistance={singleLapDistance}
                  totalTraveledOverall={totalTraveledOverall}
                  totalPlannedDistance={plannedTotalDistance}
                  hasFiniteMultiLoop={hasFiniteMultiLoop}
                  remainingDuration={remainingDuration}
                  effectiveSpeedMps={effectiveSpeedMps}
                  speedMps={speedMps}
                  loopMode={loopMode}
                  loopCount={loopCount}
                  completedLoops={completedLoops}
                  onTogglePlayPause={() => (playbackState === "playing" ? setPlaybackState("paused") : startPlayback())}
                  onStop={stopPlayback}
                  onSeek={(p) => {
                    if (singleLapDistance <= 0) return;
                    const dist = p * singleLapDistance;
                    playbackRef.current.traveled = dist;
                    const sample = interpolateAlongPath(resolvedPath, dist, resolvedCumDistances);
                    setTraveledDistance(dist);
                    setProgress(p);
                    setActiveSimulated(sample.coordinate);
                    setActiveHeading(sample.heading);
                    setCompletedTrail(completedSubpath(resolvedPath, dist, resolvedCumDistances));
                    if (playbackState === "playing" && selectedDeviceId) {
                      dispatchDeviceCoordCoalesced(selectedDeviceId, sample.coordinate, true);
                    }
                  }}
                  onCycleLoopMode={() => {
                    const order: LoopMode[] = ["once", "loop", "pingPong"];
                    setLoopMode(order[(order.indexOf(loopMode) + 1) % order.length]);
                  }}
                />
              </div>
            )}
          </div>

          <div style={{ pointerEvents: "auto" }}>
            <MapControls
              mapLayer={mapLayer}
              onChangeLayer={setMapLayer}
              onZoomIn={() => setViewportAction({ type: "zoomIn", nonce: Date.now() })}
              onZoomOut={() => setViewportAction({ type: "zoomOut", nonce: Date.now() })}
              onFitRouteOrPin={() => setViewportAction({ type: "fitRoute", nonce: Date.now() })}
              followBeacon={followBeacon}
              onToggleFollowBeacon={() => {
                const next = !followBeacon;
                setFollowBeacon(next);
                if (next && (activeSimulated || selectedPin)) {
                  setViewportAction({ type: "center", center: activeSimulated || selectedPin!, nonce: Date.now() });
                }
                showToast(next ? "已开启视角自动跟随" : "已关闭视角自动跟随");
              }}
            />
          </div>
        </div>
      </main>

      {showSaveRouteModal && (
        <SaveRouteModal
          waypointCount={waypoints.length}
          totalDistance={plannedTotalDistance}
          onClose={() => setShowSaveRouteModal(false)}
          onSave={async (name, notes) => {
            const res = await api.saveRoute({
              name,
              notes,
              waypoints,
              speedMps,
              routingMode,
              loopMode,
              loopCount,
              closeLoop,
            });
            setSavedRoutes(res.routes);
            showToast(`已保存路线「${name}」`);
          }}
        />
      )}

      {showSavePinModal && selectedPin && (
        <SavePinModal
          coordText={`${selectedPin.latitude.toFixed(6)}, ${selectedPin.longitude.toFixed(6)}`}
          onClose={() => setShowSavePinModal(false)}
          onSave={async (name, subtitle) => {
            const res = await api.savePin({
              name,
              subtitle,
              latitude: selectedPin.latitude,
              longitude: selectedPin.longitude,
            });
            setSavedPins(res.pins);
            showToast(`已收藏地点「${name}」`);
          }}
        />
      )}

      {showWirelessModal && (
        <WirelessModal
          devices={devices}
          onDevicesUpdated={() => refreshDevices(true, true)}
          onClose={() => setShowWirelessModal(false)}
        />
      )}

      {showGuideModal && (
        <SetupGuideModal
          environment={environment}
          amapKey={amapKey}
          onChangeAmapKey={setAmapKey}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </div>
  );
};
