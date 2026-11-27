from __future__ import annotations

import ctypes
import json
import os
import platform
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Optional, Tuple

import httpx


@dataclass
class DeviceInfo:
    id: str
    udid: str
    name: str
    model: str
    osVersion: str
    kind: str  # "physical" | "simulator"
    transport: str  # "usb" | "wifi" | "tunnel" | "simulator" | "unknown"
    connectionState: str  # "connected" | "available" | "unavailable"
    developerModeEnabled: Optional[bool]
    backend: str  # "pymobiledevice3_rsd" | "pymobiledevice3_legacy" | "devicectl" | "simctl"
    rsdAddress: Optional[str] = None
    rsdPort: Optional[int] = None


class DeviceControlError(RuntimeError):
    pass


def is_windows_admin() -> bool:
    if platform.system() != "Windows":
        return os.geteuid() == 0 if hasattr(os, "geteuid") else False
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def _pymobiledevice3_available() -> bool:
    try:
        import pymobiledevice3  # noqa: F401
        return True
    except ImportError:
        return False


def _devicectl_available() -> bool:
    return platform.system() == "Darwin" and shutil.which("xcrun") is not None


class DeviceManager:
    """Unified iPhone virtual location backend across Windows (pymobiledevice3) and macOS (pymobiledevice3 + devicectl)."""

    TUNNELD_URL = "http://127.0.0.1:49151"

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._tunneld_proc: Optional[subprocess.Popen[bytes]] = None
        # Persistent pymobiledevice3 DVT LocationSimulation sessions keyed by device_id
        self._dvt_sessions: Dict[str, Dict[str, Any]] = {}
        self._cached_devices: Dict[str, DeviceInfo] = {}

    def get_environment_status(self) -> Dict[str, Any]:
        system = platform.system()
        pm3 = _pymobiledevice3_available()
        tunneld_ok, tunnel_count = self._probe_tunneld()
        admin = is_windows_admin()
        devicectl_ok = _devicectl_available()

        hints: List[str] = []
        if system == "Windows":
            if not admin:
                hints.append("Windows 上控制 iOS 17+ 需以「管理员身份运行」以建立 CoreDevice 虚拟隧道。")
            if not pm3:
                hints.append("缺少 pymobiledevice3 依赖。")
            if not tunneld_ok:
                hints.append("隧道服务未运行，连接 iPhone 后可点击顶部「启动隧道」。")
        elif system == "Darwin":
            if not devicectl_ok and not tunneld_ok:
                hints.append("请安装 Xcode 或启动 pymobiledevice3 隧道以控制真机。")

        return {
            "platform": system,
            "isAdmin": admin,
            "pymobiledevice3Available": pm3,
            "tunneldRunning": tunneld_ok,
            "activeTunnelCount": tunnel_count,
            "devicectlAvailable": devicectl_ok,
            "hints": hints,
        }

    def _probe_tunneld(self) -> Tuple[bool, int]:
        try:
            with httpx.Client(timeout=0.8) as client:
                resp = client.get(self.TUNNELD_URL)
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict):
                        return True, len(data)
                    return True, 0
        except Exception:
            pass
        return False, 0

    def start_tunneld(self) -> Dict[str, Any]:
        running, count = self._probe_tunneld()
        if running:
            return {"started": True, "alreadyRunning": True, "activeTunnelCount": count}

        if not _pymobiledevice3_available():
            raise DeviceControlError("未检测到 pymobiledevice3，无法启动隧道。")

        system = platform.system()
        if system == "Windows" and not is_windows_admin():
            raise DeviceControlError("请右键「以管理员身份运行」Locus，否则 Windows 无法创建 CoreDevice 虚拟网卡隧道。")

        # Launch tunneld as a child process using current python interpreter or CLI
        cmd = self._pymobiledevice3_cmd(["remote", "tunneld"])
        creationflags = 0
        if system == "Windows":
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)

        with self._lock:
            if self._tunneld_proc is None or self._tunneld_proc.poll() is not None:
                self._tunneld_proc = subprocess.Popen(
                    cmd,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.PIPE,
                    creationflags=creationflags,
                )

        # Wait up to 4s for tunneld HTTP endpoint to start listening
        for _ in range(20):
            time.sleep(0.2)
            ok, cnt = self._probe_tunneld()
            if ok:
                return {"started": True, "alreadyRunning": False, "activeTunnelCount": cnt}
            if self._tunneld_proc and self._tunneld_proc.poll() is not None:
                stderr = ""
                if self._tunneld_proc.stderr:
                    stderr = self._tunneld_proc.stderr.read().decode("utf-8", errors="ignore").strip()
                raise DeviceControlError(f"启动隧道失败：{stderr or '请确认已安装 Apple Devices 驱动并以管理员运行。'}")

        return {"started": True, "alreadyRunning": False, "activeTunnelCount": 0}

    def stop_tunneld(self) -> None:
        with self._lock:
            self._close_all_dvt_sessions()
            if self._tunneld_proc and self._tunneld_proc.poll() is None:
                self._tunneld_proc.terminate()
                try:
                    self._tunneld_proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    self._tunneld_proc.kill()
            self._tunneld_proc = None

    def auto_mount_ddi(self, udid: str) -> Dict[str, Any]:
        if not _pymobiledevice3_available():
            raise DeviceControlError("未检测到 pymobiledevice3。")
        cmd = self._pymobiledevice3_cmd(["mounter", "auto-mount", "--udid", udid])
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()
            raise DeviceControlError(err or "自动挂载开发者镜像失败，请检查网络与设备信任状态。")
        return {"ok": True, "message": "开发者镜像挂载成功"}

    def list_devices(self) -> List[Dict[str, Any]]:
        devices_by_udid: Dict[str, DeviceInfo] = {}

        # 1. Active pymobiledevice3 RSD tunnels (iOS 17+ on Windows & macOS)
        tunnel_map = self._fetch_tunneld_entries()

        # 2. USB usbmux devices via pymobiledevice3 (works on Windows with Apple Devices/iTunes & macOS)
        for usb_dev in self._list_usbmux_devices():
            udid = usb_dev["udid"]
            tunnel_entry = tunnel_map.get(udid)
            if tunnel_entry:
                devices_by_udid[udid] = DeviceInfo(
                    id=udid,
                    udid=udid,
                    name=usb_dev["name"],
                    model=usb_dev["model"],
                    osVersion=usb_dev["osVersion"],
                    kind="physical",
                    transport="usb",
                    connectionState="connected",
                    developerModeEnabled=usb_dev.get("developerModeEnabled"),
                    backend="pymobiledevice3_rsd",
                    rsdAddress=tunnel_entry[0],
                    rsdPort=tunnel_entry[1],
                )
            else:
                # On Windows without tunneld yet for iOS 17+, still show device so user sees it & can start tunnel
                ios_major = _parse_ios_major(usb_dev["osVersion"])
                backend = "pymobiledevice3_rsd" if ios_major >= 17 else "pymobiledevice3_legacy"
                state = "available" if ios_major >= 17 else "connected"
                devices_by_udid[udid] = DeviceInfo(
                    id=udid,
                    udid=udid,
                    name=usb_dev["name"],
                    model=usb_dev["model"],
                    osVersion=usb_dev["osVersion"],
                    kind="physical",
                    transport="usb",
                    connectionState=state,
                    developerModeEnabled=usb_dev.get("developerModeEnabled"),
                    backend=backend,
                )

        # Include any Wi-Fi / RSD tunnel entries not returned by USB usbmux
        for udid, (addr, port) in tunnel_map.items():
            if udid not in devices_by_udid:
                devices_by_udid[udid] = DeviceInfo(
                    id=udid,
                    udid=udid,
                    name=f"iPhone ({udid[:8]})",
                    model="iOS 设备",
                    osVersion="17+",
                    kind="physical",
                    transport="tunnel",
                    connectionState="connected",
                    developerModeEnabled=True,
                    backend="pymobiledevice3_rsd",
                    rsdAddress=addr,
                    rsdPort=port,
                )

        # 3. On macOS, merge native xcrun devicectl / simctl (prefer active RSD if already matched, otherwise devicectl)
        if _devicectl_available():
            for dc_dev in self._list_devicectl_devices():
                udid = dc_dev.udid
                existing = devices_by_udid.get(udid)
                if existing and existing.rsdAddress and existing.rsdPort:
                    # Enrich model/name/osVersion from devicectl while keeping RSD
                    existing.name = dc_dev.name
                    existing.model = dc_dev.model
                    existing.osVersion = dc_dev.osVersion
                    existing.developerModeEnabled = dc_dev.developerModeEnabled
                else:
                    devices_by_udid[dc_dev.id] = dc_dev

            for sim in self._list_simctl_booted():
                devices_by_udid[sim.id] = sim

        state_order = {"connected": 0, "available": 1, "unavailable": 2}
        sorted_list = sorted(
            devices_by_udid.values(),
            key=lambda d: (state_order.get(d.connectionState, 9), 0 if d.kind == "physical" else 1, d.name.lower()),
        )

        with self._lock:
            self._cached_devices = {d.id: d for d in sorted_list}
            # Also allow lookup by UDID
            for d in sorted_list:
                self._cached_devices[d.udid] = d

        return [asdict(d) for d in sorted_list]

    def set_location(self, device_id: str, latitude: float, longitude: float) -> None:
        dev = self._resolve_device(device_id)
        if dev is None:
            raise DeviceControlError("未找到指定设备，请刷新设备列表后重试。")

        if dev.backend == "devicectl":
            self._devicectl_set_location(dev.id, latitude, longitude, dev.name)
            return
        if dev.backend == "simctl":
            self._simctl_set_location(dev.udid, latitude, longitude)
            return
        if dev.backend == "pymobiledevice3_legacy":
            self._pm3_legacy_set_location(dev.udid, latitude, longitude)
            return

        # Primary cross-platform iOS 17+ path: pymobiledevice3 RSD DVT LocationSimulation
        self._pm3_rsd_set_location(dev, latitude, longitude)

    def clear_location(self, device_id: str) -> None:
        dev = self._resolve_device(device_id)
        if dev is None:
            self._close_dvt_session(device_id)
            return

        if dev.backend == "devicectl":
            self._devicectl_clear_location(dev.id, dev.name)
            return
        if dev.backend == "simctl":
            self._simctl_clear_location(dev.udid)
            return
        if dev.backend == "pymobiledevice3_legacy":
            self._pm3_legacy_clear_location(dev.udid)
            return

        self._pm3_rsd_clear_location(dev)

    # ------------------------------------------------------------------
    # pymobiledevice3 Helpers (Windows & macOS)
    # ------------------------------------------------------------------
    def _pymobiledevice3_cmd(self, subargs: List[str]) -> List[str]:
        if getattr(sys, "frozen", False):
            return [sys.executable, "--pm3", *subargs]
        return [sys.executable, "-m", "pymobiledevice3", *subargs]

    def _fetch_tunneld_entries(self) -> Dict[str, Tuple[str, int]]:
        result: Dict[str, Tuple[str, int]] = {}
        try:
            with httpx.Client(timeout=1.0) as client:
                resp = client.get(self.TUNNELD_URL)
                if resp.status_code != 200:
                    return result
                payload = resp.json()
                if not isinstance(payload, dict):
                    return result
                for udid, info in payload.items():
                    entry = info[0] if isinstance(info, list) and info else info
                    if isinstance(entry, dict):
                        addr = entry.get("tunnel-address") or entry.get("address")
                        port = entry.get("tunnel-port") or entry.get("port")
                        if addr and port:
                            result[str(udid)] = (str(addr), int(port))
        except Exception:
            pass
        return result

    def _list_usbmux_devices(self) -> List[Dict[str, Any]]:
        if not _pymobiledevice3_available():
            return []
        out: List[Dict[str, Any]] = []
        try:
            from pymobiledevice3 import usbmux
            from pymobiledevice3.lockdown import create_using_usbmux

            for mux_dev in usbmux.list_devices():
                udid = getattr(mux_dev, "serial", None)
                if not udid:
                    continue
                name = f"iPhone ({udid[:6]})"
                model = "iPhone"
                os_ver = "17+"
                dev_mode: Optional[bool] = None
                try:
                    lockdown = create_using_usbmux(serial=udid, autopair=False)
                    vals = lockdown.all_values or {}
                    name = vals.get("DeviceName") or name
                    model = vals.get("ProductType") or model
                    os_ver = vals.get("ProductVersion") or os_ver
                    if "DeveloperModeStatus" in vals:
                        dev_mode = bool(vals.get("DeveloperModeStatus"))
                except Exception:
                    pass
                out.append(
                    {
                        "udid": udid,
                        "name": name,
                        "model": model,
                        "osVersion": os_ver,
                        "developerModeEnabled": dev_mode,
                    }
                )
        except Exception:
            pass
        return out

    def _pm3_rsd_set_location(self, dev: DeviceInfo, lat: float, lon: float) -> None:
        if not _pymobiledevice3_available():
            raise DeviceControlError("缺少 pymobiledevice3 组件。")

        # Refresh tunnel address if missing
        addr, port = dev.rsdAddress, dev.rsdPort
        if not addr or not port:
            tunnels = self._fetch_tunneld_entries()
            if dev.udid in tunnels:
                addr, port = tunnels[dev.udid]
                dev.rsdAddress, dev.rsdPort = addr, port
            else:
                raise DeviceControlError(
                    f"未检测到「{dev.name}」的 iOS 17+ 隧道。请点击顶部「启动隧道」（Windows 需以管理员权限运行软件）。"
                )

        with self._lock:
            session = self._dvt_sessions.get(dev.udid)
            if session is None:
                try:
                    from pymobiledevice3.remote.remote_service_discovery import RemoteServiceDiscoveryService
                    from pymobiledevice3.services.dvt.dvt_secure_socket_proxy import DvtSecureSocketProxyService
                    from pymobiledevice3.services.dvt.instruments.location_simulation import LocationSimulation

                    rsd = RemoteServiceDiscoveryService((addr, int(port)))
                    rsd.connect()
                    dvt = DvtSecureSocketProxyService(rsd)
                    dvt.__enter__()
                    loc_sim = LocationSimulation(dvt)
                    session = {"rsd": rsd, "dvt": dvt, "loc_sim": loc_sim}
                    self._dvt_sessions[dev.udid] = session
                except Exception as exc:
                    self._close_dvt_session(dev.udid)
                    raise DeviceControlError(self._translate_pm3_error(str(exc), dev.name)) from exc

            try:
                session["loc_sim"].set(lat, lon)
            except Exception as exc:
                self._close_dvt_session(dev.udid)
                raise DeviceControlError(self._translate_pm3_error(str(exc), dev.name)) from exc

    def _pm3_rsd_clear_location(self, dev: DeviceInfo) -> None:
        with self._lock:
            session = self._dvt_sessions.get(dev.udid)
            if session is not None:
                try:
                    session["loc_sim"].clear()
                except Exception:
                    pass
                self._close_dvt_session(dev.udid)
                return

        if dev.rsdAddress and dev.rsdPort and _pymobiledevice3_available():
            try:
                from pymobiledevice3.remote.remote_service_discovery import RemoteServiceDiscoveryService
                from pymobiledevice3.services.dvt.dvt_secure_socket_proxy import DvtSecureSocketProxyService
                from pymobiledevice3.services.dvt.instruments.location_simulation import LocationSimulation

                with RemoteServiceDiscoveryService((dev.rsdAddress, int(dev.rsdPort))) as rsd:
                    with DvtSecureSocketProxyService(rsd) as dvt:
                        LocationSimulation(dvt).clear()
            except Exception:
                pass

    def _pm3_legacy_set_location(self, udid: str, lat: float, lon: float) -> None:
        try:
            from pymobiledevice3.lockdown import create_using_usbmux
            from pymobiledevice3.services.simulate_location import DtSimulateLocation

            lockdown = create_using_usbmux(serial=udid)
            DtSimulateLocation(lockdown).set(lat, lon)
        except Exception as exc:
            raise DeviceControlError(self._translate_pm3_error(str(exc), udid)) from exc

    def _pm3_legacy_clear_location(self, udid: str) -> None:
        try:
            from pymobiledevice3.lockdown import create_using_usbmux
            from pymobiledevice3.services.simulate_location import DtSimulateLocation

            lockdown = create_using_usbmux(serial=udid)
            DtSimulateLocation(lockdown).clear()
        except Exception:
            pass

    def _close_dvt_session(self, udid: str) -> None:
        session = self._dvt_sessions.pop(udid, None)
        if not session:
            return
        try:
            session["dvt"].__exit__(None, None, None)
        except Exception:
            pass
        try:
            session["rsd"].close()
        except Exception:
            pass

    def _close_all_dvt_sessions(self) -> None:
        for udid in list(self._dvt_sessions.keys()):
            self._close_dvt_session(udid)

    @staticmethod
    def _translate_pm3_error(raw: str, device_name: str) -> str:
        lower = raw.lower()
        if "developer" in lower or "invalidservice" in lower:
            return f"无法连接到「{device_name}」定位服务，请开启 iPhone 开发者模式并确保开发者镜像已挂载。"
        if "pair" in lower or "trust" in lower or "passcode" in lower or "locked" in lower:
            return f"请解锁「{device_name}」屏幕并在手机弹窗中点击“信任此电脑”。"
        if "tunnel" in lower or "connection refused" in lower or "timed out" in lower:
            return f"与「{device_name}」的隧道连接已断开，请重新插拔数据线并重启隧道。"
        return raw or f"控制「{device_name}」失败，请检查连接状态。"

    # ------------------------------------------------------------------
    # macOS Native Fallback (xcrun devicectl & simctl)
    # ------------------------------------------------------------------
    def _list_devicectl_devices(self) -> List[DeviceInfo]:
        out: List[DeviceInfo] = []
        try:
            proc = subprocess.run(
                ["xcrun", "devicectl", "list", "devices", "--json-output", "-"],
                capture_output=True,
                timeout=10,
            )
            if proc.returncode != 0 or not proc.stdout:
                return out
            root = json.loads(proc.stdout.decode("utf-8"))
            for entry in root.get("result", {}).get("devices", []):
                props = entry.get("properties") or {}
                hw = props.get("hardware") or entry.get("hardwareProperties") or {}
                dev_legacy = entry.get("deviceProperties") or {}
                conn = props.get("connection") or entry.get("connectionProperties") or {}
                conn_legacy = entry.get("connectionProperties") or {}
                state_obj = props.get("state") or {}
                sw = props.get("software") or {}

                if hw.get("reality") != "physical":
                    continue
                if hw.get("platform") != "iOS" and hw.get("deviceType") not in ("iPhone", "iPad"):
                    continue

                identifier = entry.get("identifier") or hw.get("udid") or ""
                udid = hw.get("udid") or identifier
                name = state_obj.get("name") or dev_legacy.get("name") or "iOS 设备"
                model = hw.get("marketingName") or hw.get("productType") or "iPhone"
                os_ver = (sw.get("osVersionNumber") or {}).get("stringValue") or dev_legacy.get("osVersionNumber") or "?"

                transport_raw = conn.get("transportType") or conn_legacy.get("transportType") or ""
                transport = "usb" if transport_raw == "wired" else ("wifi" if transport_raw == "localNetwork" else "unknown")

                tunnel_state = conn_legacy.get("tunnelState") or conn.get("state") or "unavailable"
                pairing_state = conn.get("pairingState") or conn_legacy.get("pairingState") or ""
                if tunnel_state == "connected":
                    conn_state = "connected"
                elif tunnel_state == "disconnected" and pairing_state == "paired":
                    conn_state = "available"
                else:
                    conn_state = "unavailable"

                dev_mode: Optional[bool] = None
                if isinstance(state_obj.get("developerModeStatus"), dict):
                    if "enabled" in state_obj["developerModeStatus"]:
                        dev_mode = True
                    elif "disabled" in state_obj["developerModeStatus"]:
                        dev_mode = False
                elif isinstance(dev_legacy.get("developerModeStatus"), str):
                    dev_mode = dev_legacy["developerModeStatus"] == "enabled"

                out.append(
                    DeviceInfo(
                        id=str(identifier),
                        udid=str(udid),
                        name=str(name),
                        model=str(model),
                        osVersion=str(os_ver),
                        kind="physical",
                        transport=transport,
                        connectionState=conn_state,
                        developerModeEnabled=dev_mode,
                        backend="devicectl",
                    )
                )
        except Exception:
            pass
        return out

    def _list_simctl_booted(self) -> List[DeviceInfo]:
        out: List[DeviceInfo] = []
        try:
            proc = subprocess.run(
                ["xcrun", "simctl", "list", "devices", "booted", "--json"],
                capture_output=True,
                timeout=6,
            )
            if proc.returncode != 0 or not proc.stdout:
                return out
            root = json.loads(proc.stdout.decode("utf-8"))
            for runtime, items in (root.get("devices") or {}).items():
                os_ver = runtime.split("iOS-")[-1].replace("-", ".") if "iOS-" in runtime else "Sim"
                for item in items:
                    if item.get("state") != "Booted" or not item.get("isAvailable", True):
                        continue
                    name = item.get("name", "")
                    if "iphone" not in name.lower() and "ipad" not in name.lower():
                        continue
                    udid = item["udid"]
                    out.append(
                        DeviceInfo(
                            id=udid,
                            udid=udid,
                            name=f"{name} (模拟器)",
                            model=name,
                            osVersion=os_ver,
                            kind="simulator",
                            transport="simulator",
                            connectionState="connected",
                            developerModeEnabled=True,
                            backend="simctl",
                        )
                    )
        except Exception:
            pass
        return out

    def _devicectl_set_location(self, identifier: str, lat: float, lon: float, name: str) -> None:
        proc = subprocess.run(
            [
                "xcrun", "devicectl", "device", "simulate", "location", "coordinate",
                "--device", identifier,
                "--latitude", f"{lat:.7f}",
                "--longitude", f"{lon:.7f}",
                "--quiet",
            ],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode != 0:
            raise DeviceControlError(self._translate_pm3_error(proc.stderr.strip(), name))

    def _devicectl_clear_location(self, identifier: str, name: str) -> None:
        proc = subprocess.run(
            ["xcrun", "devicectl", "device", "simulate", "location", "clear", "--device", identifier, "--quiet"],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode != 0:
            raise DeviceControlError(self._translate_pm3_error(proc.stderr.strip(), name))

    def _simctl_set_location(self, udid: str, lat: float, lon: float) -> None:
        proc = subprocess.run(
            ["xcrun", "simctl", "location", udid, "set", f"{lat:.7f},{lon:.7f}"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if proc.returncode != 0:
            raise DeviceControlError(proc.stderr.strip() or "模拟器定位失败")

    def _simctl_clear_location(self, udid: str) -> None:
        subprocess.run(["xcrun", "simctl", "location", udid, "clear"], capture_output=True, timeout=10)

    def _resolve_device(self, device_id: str) -> Optional[DeviceInfo]:
        with self._lock:
            if device_id in self._cached_devices:
                return self._cached_devices[device_id]
        self.list_devices()
        with self._lock:
            return self._cached_devices.get(device_id)


def _parse_ios_major(os_version: str) -> int:
    try:
        return int(os_version.split(".")[0])
    except Exception:
        return 17
