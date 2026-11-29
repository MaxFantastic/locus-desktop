from __future__ import annotations

import asyncio
import ctypes
import inspect
import json
import logging
import os
import platform
import shutil
import subprocess
import sys
import threading
import time
from collections import deque
from dataclasses import asdict, dataclass
from typing import Any, Coroutine, Deque, Dict, List, Optional, Tuple, TypeVar

import httpx

logger = logging.getLogger(__name__)
T = TypeVar("T")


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


def _userspace_tunnel_available() -> bool:
    try:
        import pymobiledevice3.remote.userspace_tunnel  # noqa: F401
        return True
    except Exception:
        return False


def _devicectl_available() -> bool:
    return platform.system() == "Darwin" and shutil.which("xcrun") is not None


async def _maybe_await(value: Any) -> Any:
    if inspect.isawaitable(value):
        return await value
    return value


def _normalize_udid(udid: str) -> str:
    return udid.replace("-", "").strip().lower()


def _parse_ios_version(os_version: str) -> Tuple[int, int]:
    cleaned = (os_version or "").strip()
    if not cleaned or cleaned.endswith("+"):
        head = cleaned.rstrip("+")
        try:
            return (int(head.split(".")[0]), 0)
        except Exception:
            return (17, 0)
    parts = cleaned.split(".")
    try:
        major = int(parts[0])
        minor = int(parts[1]) if len(parts) > 1 else 0
        return (major, minor)
    except Exception:
        return (17, 0)


def _supports_userspace_tunnel(dev: DeviceInfo) -> bool:
    return (
        _userspace_tunnel_available()
        and dev.transport != "tunnel"
        and _parse_ios_version(dev.osVersion) >= (17, 4)
    )


def _terminate_process_tree(proc: subprocess.Popen[bytes]) -> None:
    if proc.poll() is not None:
        return
    if platform.system() == "Windows":
        try:
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=creationflags,
                timeout=5,
                check=False,
            )
            proc.wait(timeout=2)
            return
        except Exception:
            pass
    proc.terminate()
    try:
        proc.wait(timeout=3)
    except subprocess.TimeoutExpired:
        proc.kill()


class DeviceManager:
    """Unified iPhone virtual location backend across Windows (pymobiledevice3) and macOS (pymobiledevice3 + devicectl)."""

    TUNNELD_URL = "http://127.0.0.1:49151"

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._loop_lock = threading.Lock()
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._loop_thread: Optional[threading.Thread] = None
        self._tunneld_proc: Optional[subprocess.Popen[bytes]] = None
        self._tunneld_stderr_lines: Deque[str] = deque(maxlen=40)
        self._last_discovery_error: Optional[str] = None
        self._last_pair_prompt_ts: Dict[str, float] = {}
        self._active_userspace_tunnel: Any = None
        self._wireless_cache_ts: float = 0.0
        self._wireless_cache_devices: List[Dict[str, Any]] = []
        self._pair_host_task: Optional[Any] = None
        self._pair_host_state: Dict[str, Any] = {
            "status": "idle",
            "hostName": platform.node() or "Locus-PC",
            "pin": None,
            "pairedDevice": None,
            "error": None,
        }
        # Persistent pymobiledevice3 DVT LocationSimulation sessions keyed by device UDID
        self._dvt_sessions: Dict[str, Dict[str, Any]] = {}
        self._cached_devices: Dict[str, DeviceInfo] = {}

    def _ensure_loop(self) -> asyncio.AbstractEventLoop:
        with self._loop_lock:
            if self._loop is not None and self._loop.is_running():
                return self._loop
            loop = asyncio.new_event_loop()
            ready = threading.Event()

            def _runner() -> None:
                asyncio.set_event_loop(loop)
                ready.set()
                loop.run_forever()

            thread = threading.Thread(target=_runner, name="locus-pm3-asyncio", daemon=True)
            thread.start()
            ready.wait(timeout=5.0)
            self._loop = loop
            self._loop_thread = thread
            return loop

    def _run_async(self, coro: Coroutine[Any, Any, T], timeout: float = 30.0) -> T:
        loop = self._ensure_loop()
        future = asyncio.run_coroutine_threadsafe(coro, loop)
        return future.result(timeout=timeout)

    def _shutdown_loop(self) -> None:
        with self._loop_lock:
            loop = self._loop
            thread = self._loop_thread
            self._loop = None
            self._loop_thread = None
        if loop is not None and loop.is_running():
            loop.call_soon_threadsafe(loop.stop)
            if thread is not None and thread.is_alive():
                thread.join(timeout=2.0)

    def get_environment_status(self) -> Dict[str, Any]:
        system = platform.system()
        pm3 = _pymobiledevice3_available()
        userspace_ok = _userspace_tunnel_available()
        tunneld_ok, tunnel_count = self._probe_tunneld()
        admin = is_windows_admin()
        devicectl_ok = _devicectl_available()

        hints: List[str] = []
        if system == "Windows":
            if not pm3:
                hints.append("缺少 pymobiledevice3 依赖。")
            if not userspace_ok:
                if not admin:
                    hints.append("Windows 上控制 iOS 17+ 需以「管理员身份运行」以建立 CoreDevice 虚拟隧道。")
                if not tunneld_ok:
                    hints.append("隧道服务未运行，连接 iPhone 后可点击顶部「启动隧道」。")
        elif system == "Darwin":
            if not devicectl_ok and not tunneld_ok and not userspace_ok:
                hints.append("请安装 Xcode 或启动 pymobiledevice3 隧道以控制真机。")
        if self._last_discovery_error:
            hints.append(f"设备检测异常：{self._last_discovery_error}")

        return {
            "platform": system,
            "isAdmin": admin,
            "pymobiledevice3Available": pm3,
            "userspaceTunnelAvailable": userspace_ok,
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

    def _start_stderr_drain(self, proc: subprocess.Popen[bytes]) -> None:
        self._tunneld_stderr_lines.clear()
        stream = proc.stderr
        if stream is None:
            return

        def _drain() -> None:
            try:
                for raw_line in iter(stream.readline, b""):
                    line = raw_line.decode("utf-8", errors="ignore").strip()
                    if line:
                        self._tunneld_stderr_lines.append(line)
            except Exception:
                pass
            finally:
                try:
                    stream.close()
                except Exception:
                    pass

        threading.Thread(target=_drain, name="locus-tunneld-stderr", daemon=True).start()

    def _recent_tunneld_stderr(self) -> str:
        lines = [line for line in self._tunneld_stderr_lines if line]
        if not lines:
            return ""
        return " | ".join(lines[-4:])

    def start_tunneld(self) -> Dict[str, Any]:
        running, count = self._probe_tunneld()
        if running:
            return {"started": True, "alreadyRunning": True, "activeTunnelCount": count}

        if not _pymobiledevice3_available():
            raise DeviceControlError("未检测到 pymobiledevice3，无法启动隧道。")

        system = platform.system()
        if system == "Windows" and not is_windows_admin():
            raise DeviceControlError("请右键「以管理员身份运行」Locus，否则 Windows 无法创建 CoreDevice 虚拟网卡隧道。")

        # Launch tunneld as a child process using current python interpreter or bundled sidecar CLI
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
                self._start_stderr_drain(self._tunneld_proc)

        # Wait up to 12s for PyInstaller unpack + tunneld HTTP endpoint startup
        for _ in range(60):
            time.sleep(0.2)
            ok, cnt = self._probe_tunneld()
            if ok:
                # Give tunneld a brief window (up to ~3s) to auto-establish the tunnel for plugged-in USB devices
                if cnt == 0:
                    for _ in range(8):
                        time.sleep(0.4)
                        _, cnt = self._probe_tunneld()
                        if cnt > 0:
                            break
                return {"started": True, "alreadyRunning": False, "activeTunnelCount": cnt}
            if self._tunneld_proc and self._tunneld_proc.poll() is not None:
                # Give stderr drain thread a moment to capture final lines
                time.sleep(0.15)
                stderr = self._recent_tunneld_stderr()
                raise DeviceControlError(f"启动隧道失败：{stderr or '请确认已安装 Apple Devices 驱动并以管理员运行。'}")

        stderr = self._recent_tunneld_stderr()
        raise DeviceControlError(
            f"隧道服务启动超时，未在 49151 端口就绪。{f'日志：{stderr}' if stderr else '请确认已以管理员身份运行且未被防火墙拦截。'}"
        )

    def stop_tunneld(self) -> None:
        with self._lock:
            if self._pair_host_task is not None and not self._pair_host_task.done():
                self._pair_host_task.cancel()
            self._pair_host_task = None
            self._close_all_dvt_sessions()
            if self._tunneld_proc and self._tunneld_proc.poll() is None:
                _terminate_process_tree(self._tunneld_proc)
            self._tunneld_proc = None
        self._shutdown_loop()

    # ------------------------------------------------------------------
    # Wireless RemotePairing & Bonjour Discovery
    # ------------------------------------------------------------------
    def list_wireless_paired_records(self) -> List[Dict[str, Any]]:
        if not _pymobiledevice3_available():
            return []
        try:
            from pymobiledevice3.common import get_home_folder
            from pymobiledevice3.pair_records import (
                get_local_pairing_record,
                get_remote_pairing_record_filename,
                iter_remote_paired_identifiers,
            )
            from pymobiledevice3.remote import tunnel_service

            home = get_home_folder()
            alt_irk_key = getattr(tunnel_service, "PEER_ALT_IRK_KEY", "altIRK")
            records: List[Dict[str, Any]] = []
            for ident in sorted(set(iter_remote_paired_identifiers())):
                rec = get_local_pairing_record(get_remote_pairing_record_filename(ident), home)
                if not isinstance(rec, dict):
                    continue
                peer_info = rec.get("peerDeviceInfo") if isinstance(rec.get("peerDeviceInfo"), dict) else {}
                name = peer_info.get("name") or rec.get("name") or None
                model = peer_info.get("model") or rec.get("model") or None
                records.append(
                    {
                        "identifier": str(ident),
                        "name": str(name) if name else None,
                        "model": str(model) if model else None,
                        "hasAltIrk": alt_irk_key in rec,
                    }
                )
            return records
        except Exception as exc:
            logger.debug("Failed to list wireless pairing records: %s", exc)
            return []

    def delete_wireless_record(self, identifier: str) -> Dict[str, Any]:
        safe_id = os.path.basename(identifier.strip())
        if not safe_id:
            return self.get_wireless_status()
        try:
            from pymobiledevice3.common import get_home_folder
            from pymobiledevice3.pair_records import get_remote_pairing_record_filename

            path = get_home_folder() / get_remote_pairing_record_filename(safe_id)
            if path.exists():
                path.unlink()
        except Exception as exc:
            logger.warning("Failed to delete wireless record %s: %s", safe_id, exc)
        self._wireless_cache_ts = 0.0
        self._wireless_cache_devices = []
        return self.get_wireless_status()

    def get_wireless_status(self) -> Dict[str, Any]:
        return {
            "pairedRecords": self.list_wireless_paired_records(),
            "pairHost": dict(self._pair_host_state),
            "userspaceTunnelAvailable": _userspace_tunnel_available(),
        }

    def bootstrap_wireless_usb(self, device_id: str) -> Dict[str, Any]:
        if not _pymobiledevice3_available():
            raise DeviceControlError("缺少 pymobiledevice3 组件。")
        dev = self._resolve_device(device_id)
        udid = dev.udid if dev else device_id
        try:
            self._run_async(self._bootstrap_wireless_usb_async(udid), timeout=30.0)
            self._wireless_cache_ts = 0.0
            return {
                "ok": True,
                "udid": udid,
                "message": "无线配对已完成！现在可以拔掉数据线，确保手机和电脑在同一 Wi-Fi 后刷新设备列表。",
            }
        except DeviceControlError:
            raise
        except Exception as exc:
            raise DeviceControlError(self._translate_pm3_error(str(exc), dev.name if dev else udid)) from exc

    async def _bootstrap_wireless_usb_async(self, udid: str) -> None:
        from pymobiledevice3.exceptions import RemotePairingCompletedError
        from pymobiledevice3.lockdown import create_using_usbmux
        from pymobiledevice3.remote.tunnel_service import RemotePairingLockdownService

        lockdown = await _maybe_await(create_using_usbmux(serial=udid, connection_type="USB"))
        try:
            if hasattr(lockdown, "set_enable_wifi_connections"):
                try:
                    await _maybe_await(lockdown.set_enable_wifi_connections(True))
                except Exception as wifi_exc:
                    logger.warning("set_enable_wifi_connections failed for %s: %s", udid, wifi_exc)

            rp_service = await RemotePairingLockdownService.create(lockdown)
            try:
                try:
                    await rp_service.connect(autopair=True)
                except RemotePairingCompletedError:
                    # Device closes the channel as soon as RemotePairing pair-setup succeeds
                    pass
            finally:
                if hasattr(rp_service, "close"):
                    try:
                        await _maybe_await(rp_service.close())
                    except Exception:
                        pass
        finally:
            if hasattr(lockdown, "close"):
                try:
                    await _maybe_await(lockdown.close())
                except Exception:
                    pass

    def start_wireless_pair_host(self, host_name: Optional[str] = None) -> Dict[str, Any]:
        if not _pymobiledevice3_available():
            raise DeviceControlError("缺少 pymobiledevice3 组件。")
        name = (host_name or platform.node() or "Locus-PC").strip() or "Locus-PC"
        with self._lock:
            if self._pair_host_task is not None and not self._pair_host_task.done():
                self._pair_host_task.cancel()
            self._pair_host_state = {
                "status": "advertising",
                "hostName": name,
                "pin": None,
                "pairedDevice": None,
                "error": None,
            }
            loop = self._ensure_loop()
            self._pair_host_task = asyncio.run_coroutine_threadsafe(self._run_pair_host_async(name), loop)
        return self.get_wireless_status()

    def cancel_wireless_pair_host(self) -> Dict[str, Any]:
        with self._lock:
            if self._pair_host_task is not None and not self._pair_host_task.done():
                self._pair_host_task.cancel()
            self._pair_host_task = None
            self._pair_host_state = {
                "status": "idle",
                "hostName": self._pair_host_state.get("hostName") or platform.node() or "Locus-PC",
                "pin": None,
                "pairedDevice": None,
                "error": None,
            }
        return self.get_wireless_status()

    async def _run_pair_host_async(self, host_name: str) -> None:
        from pymobiledevice3.remote.tunnel_service import PairableHostInfo, serve_pairable_host

        def _on_pin(pin: str) -> None:
            self._pair_host_state["pin"] = str(pin)
            self._pair_host_state["status"] = "pin_ready"

        try:
            host_info = PairableHostInfo(name=host_name, model="Mac17,7")
            result = await serve_pairable_host(host_info, pin_callback=_on_pin, timeout=180.0)
            peer = getattr(result, "peer_device", None)
            self._pair_host_state["pairedDevice"] = {
                "name": getattr(peer, "name", "iPhone"),
                "model": getattr(peer, "model", "iPhone"),
                "udid": getattr(peer, "udid", ""),
            }
            self._pair_host_state["status"] = "paired"
            self._wireless_cache_ts = 0.0
        except asyncio.CancelledError:
            if self._pair_host_state.get("status") in ("advertising", "pin_ready"):
                self._pair_host_state["status"] = "cancelled"
        except asyncio.TimeoutError:
            self._pair_host_state["status"] = "error"
            self._pair_host_state["error"] = "等待超时（180秒内未收到手机配对请求），请确保手机已打开「设置 → 开发者 → 已配对的 Mac」并处于同一 Wi-Fi。"
        except Exception as exc:
            self._pair_host_state["status"] = "error"
            self._pair_host_state["error"] = str(exc) or "无线配对广播启动失败"

    def _list_remotepairing_devices(self, force: bool = False) -> List[Dict[str, Any]]:
        records = self.list_wireless_paired_records()
        valid_records = [r for r in records if r.get("hasAltIrk")]
        if not valid_records:
            self._wireless_cache_devices = []
            self._wireless_cache_ts = 0.0
            return []
        now = time.monotonic()
        if not force and (now - self._wireless_cache_ts) < 8.0:
            return list(self._wireless_cache_devices)
        try:
            found = self._run_async(self._discover_remotepairing_async(valid_records), timeout=6.0)
            self._wireless_cache_devices = found
            self._wireless_cache_ts = time.monotonic()
            return list(found)
        except Exception as exc:
            logger.debug("RemotePairing Bonjour browse failed: %s", exc)
            return list(self._wireless_cache_devices)

    async def _discover_remotepairing_async(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        from pymobiledevice3.remote.tunnel_service import get_remote_pairing_tunnel_services

        by_norm = {_normalize_udid(r["identifier"]): r for r in records}
        services = await get_remote_pairing_tunnel_services(bonjour_timeout=1.5, first_address_only=True)
        out: List[Dict[str, Any]] = []
        seen_norms = set()
        for svc in services or []:
            try:
                ident = str(getattr(svc, "remote_identifier", "") or "")
                norm = _normalize_udid(ident)
                if not ident or norm in seen_norms:
                    continue
                seen_norms.add(norm)
                rec = by_norm.get(norm) or {}
                out.append(
                    {
                        "udid": ident,
                        "name": rec.get("name") or f"iPhone ({ident[:8]})",
                        "model": rec.get("model") or "iPhone (Wi-Fi)",
                        "osVersion": "17.4+",
                        "transport": "wifi",
                        "developerModeEnabled": True,
                    }
                )
            finally:
                if hasattr(svc, "close"):
                    try:
                        await _maybe_await(svc.close())
                    except Exception:
                        pass
        return out

    def auto_mount_ddi(self, udid: str) -> Dict[str, Any]:
        if not _pymobiledevice3_available():
            raise DeviceControlError("未检测到 pymobiledevice3。")
        try:
            self._run_async(self._auto_mount_ddi_async(udid), timeout=45.0)
            return {"ok": True, "message": "开发者镜像挂载成功"}
        except DeviceControlError:
            raise
        except Exception as exc:
            raise DeviceControlError(self._translate_pm3_error(str(exc), udid)) from exc

    async def _auto_mount_ddi_async(self, udid: str) -> None:
        from pymobiledevice3.exceptions import AlreadyMountedError
        from pymobiledevice3.lockdown import create_using_usbmux
        from pymobiledevice3.services.mobile_image_mounter import auto_mount

        lockdown = await _maybe_await(create_using_usbmux(serial=udid))
        try:
            try:
                await _maybe_await(auto_mount(lockdown))
            except AlreadyMountedError:
                return
        finally:
            if hasattr(lockdown, "close"):
                await _maybe_await(lockdown.close())

    def list_devices(self, force_wireless: bool = False) -> List[Dict[str, Any]]:
        devices_by_udid: Dict[str, DeviceInfo] = {}
        userspace_ok = _userspace_tunnel_available()
        rp_records_by_norm = {
            _normalize_udid(r["identifier"]): r
            for r in self.list_wireless_paired_records()
            if r.get("hasAltIrk")
        }

        # 1. Active pymobiledevice3 RSD tunnels (iOS 17+ on Windows & macOS)
        tunnel_map = self._fetch_tunneld_entries()
        tunnel_by_norm = {_normalize_udid(u): (u, addr, port) for u, (addr, port) in tunnel_map.items()}
        matched_tunnel_norms = set()

        # 2. USB/Network usbmux devices via pymobiledevice3 (works on Windows with Apple Devices/iTunes & macOS)
        for usb_dev in self._list_usbmux_devices():
            udid = usb_dev["udid"]
            norm = _normalize_udid(udid)
            tunnel_hit = tunnel_by_norm.get(norm)
            transport = usb_dev.get("transport") or "usb"
            if tunnel_hit:
                matched_tunnel_norms.add(norm)
                _, addr, port = tunnel_hit
                devices_by_udid[udid] = DeviceInfo(
                    id=udid,
                    udid=udid,
                    name=usb_dev["name"],
                    model=usb_dev["model"],
                    osVersion=usb_dev["osVersion"],
                    kind="physical",
                    transport=transport,
                    connectionState="connected",
                    developerModeEnabled=usb_dev.get("developerModeEnabled"),
                    backend="pymobiledevice3_rsd",
                    rsdAddress=addr,
                    rsdPort=port,
                )
            else:
                is_paired = usb_dev.get("paired", True)
                ios_ver = _parse_ios_version(usb_dev["osVersion"])
                if not is_paired:
                    backend = "pymobiledevice3_rsd" if ios_ver[0] >= 17 else "pymobiledevice3_legacy"
                    state = "available"
                elif transport == "wifi" and norm in rp_records_by_norm and userspace_ok:
                    backend = "pymobiledevice3_remotepairing"
                    state = "connected"
                elif ios_ver >= (17, 4) and userspace_ok:
                    # iOS 17.4+ uses in-process pure-Python userspace tunnel directly over usbmuxd
                    backend = "pymobiledevice3_rsd"
                    state = "connected"
                elif ios_ver[0] >= 17:
                    # iOS 17.0-17.3 requires tunneld
                    backend = "pymobiledevice3_rsd"
                    state = "available"
                else:
                    backend = "pymobiledevice3_legacy"
                    state = "connected"
                devices_by_udid[udid] = DeviceInfo(
                    id=udid,
                    udid=udid,
                    name=usb_dev["name"],
                    model=usb_dev["model"],
                    osVersion=usb_dev["osVersion"],
                    kind="physical",
                    transport=transport,
                    connectionState=state,
                    developerModeEnabled=usb_dev.get("developerModeEnabled"),
                    backend=backend,
                )

        # 2b. Wireless RemotePairing devices discovered over Bonjour (no USB / no usbmuxd needed)
        existing_norms = {_normalize_udid(d.udid) for d in devices_by_udid.values()}
        for rp_dev in self._list_remotepairing_devices(force=force_wireless):
            udid = rp_dev["udid"]
            norm = _normalize_udid(udid)
            if norm in existing_norms:
                continue
            existing_norms.add(norm)
            devices_by_udid[udid] = DeviceInfo(
                id=udid,
                udid=udid,
                name=rp_dev["name"],
                model=rp_dev["model"],
                osVersion=rp_dev["osVersion"],
                kind="physical",
                transport="wifi",
                connectionState="connected",
                developerModeEnabled=True,
                backend="pymobiledevice3_remotepairing",
            )

        # Include any Wi-Fi / RSD tunnel entries not returned by USB usbmux
        for norm, (udid, addr, port) in tunnel_by_norm.items():
            if norm not in matched_tunnel_norms and norm not in existing_norms and udid not in devices_by_udid:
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

    def _lookup_tunnel_for_udid(self, udid: str) -> Optional[Tuple[str, int]]:
        tunnels = self._fetch_tunneld_entries()
        if udid in tunnels:
            return tunnels[udid]
        norm = _normalize_udid(udid)
        for key, pair in tunnels.items():
            if _normalize_udid(key) == norm:
                return pair
        return None

    def _list_usbmux_devices(self) -> List[Dict[str, Any]]:
        if not _pymobiledevice3_available():
            return []
        try:
            devices = self._run_async(self._list_usbmux_devices_async(), timeout=10.0)
            if any((d.get("transport") == "usb" and d.get("paired") is False) for d in devices):
                self._last_discovery_error = (
                    "已检测到 USB 连接的 iPhone，请解锁手机并在屏幕上点击「信任此电脑」后输入锁屏密码，信任后会自动连接。"
                )
            else:
                self._last_discovery_error = None
            return devices
        except Exception as exc:
            self._last_discovery_error = str(exc)
            logger.exception("Failed to list usbmux devices: %s", exc)
            return []

    async def _list_usbmux_devices_async(self) -> List[Dict[str, Any]]:
        from pymobiledevice3 import usbmux
        from pymobiledevice3.lockdown import create_using_usbmux

        raw_devices = await _maybe_await(usbmux.list_devices())
        by_udid: Dict[str, Tuple[Any, bool]] = {}
        for mux_dev in raw_devices or []:
            udid = getattr(mux_dev, "serial", None)
            if not udid:
                continue
            conn_type = str(getattr(mux_dev, "connection_type", "") or "")
            is_usb = conn_type.upper() == "USB" or bool(getattr(mux_dev, "is_usb", False))
            existing = by_udid.get(udid)
            if existing is None or (is_usb and not existing[1]):
                by_udid[udid] = (mux_dev, is_usb)

        out: List[Dict[str, Any]] = []
        for udid, (mux_dev, is_usb) in by_udid.items():
            name = f"iPhone ({udid[:6]})"
            model = "iPhone"
            os_ver = "17+"
            dev_mode: Optional[bool] = None
            is_paired = False
            conn_type = getattr(mux_dev, "connection_type", None)
            lockdown = None
            try:
                kwargs: Dict[str, Any] = {"serial": udid, "autopair": False}
                if conn_type:
                    kwargs["connection_type"] = conn_type
                lockdown = await _maybe_await(create_using_usbmux(**kwargs))
                if hasattr(lockdown, "validate_pairing"):
                    try:
                        is_paired = bool(await _maybe_await(lockdown.validate_pairing()))
                    except Exception:
                        is_paired = False
                else:
                    is_paired = True

                if is_usb and not is_paired and hasattr(lockdown, "pair"):
                    now_mono = time.monotonic()
                    last_prompt = self._last_pair_prompt_ts.get(udid, 0.0)
                    if (now_mono - last_prompt) >= 10.0:
                        self._last_pair_prompt_ts[udid] = now_mono
                        try:
                            await _maybe_await(lockdown.pair(timeout=0))
                            is_paired = bool(await _maybe_await(lockdown.validate_pairing()))
                        except Exception:
                            pass

                vals = getattr(lockdown, "all_values", None) or {}
                name = vals.get("DeviceName") or name
                model = vals.get("ProductType") or model
                os_ver = vals.get("ProductVersion") or os_ver
                if "DeveloperModeStatus" in vals:
                    dev_mode = bool(vals.get("DeveloperModeStatus"))
                elif hasattr(lockdown, "get_developer_mode_status"):
                    try:
                        dev_mode = bool(await _maybe_await(lockdown.get_developer_mode_status()))
                    except Exception:
                        pass
            except Exception as exc:
                logger.warning("Failed to query lockdown info for %s: %s", udid, exc)
            finally:
                if lockdown is not None and hasattr(lockdown, "close"):
                    try:
                        await _maybe_await(lockdown.close())
                    except Exception:
                        pass
            out.append(
                {
                    "udid": udid,
                    "name": name,
                    "model": model,
                    "osVersion": os_ver,
                    "transport": "usb" if is_usb else "wifi",
                    "developerModeEnabled": dev_mode,
                    "paired": is_paired,
                }
            )
        return out

    async def _connect_rsd_for_device_async(
        self, dev: DeviceInfo, addr: Optional[str], port: Optional[int]
    ) -> Tuple[Any, str, Any]:
        from pymobiledevice3.remote.remote_service_discovery import RemoteServiceDiscoveryService

        has_tunneld = bool(addr and port)
        is_remotepairing = dev.backend == "pymobiledevice3_remotepairing"
        prefer_userspace = is_remotepairing or _supports_userspace_tunnel(dev)

        async def _connect_userspace(remotepairing: bool = False) -> Tuple[Any, str, Any]:
            from pymobiledevice3.remote import userspace_tunnel

            tunnel_cls = getattr(userspace_tunnel, "UserspaceRsdTunnel", None)
            if tunnel_cls is not None:
                if self._active_userspace_tunnel is not None:
                    try:
                        await self._active_userspace_tunnel.aclose()
                    except Exception:
                        pass
                    self._active_userspace_tunnel = None
                tunnel = tunnel_cls(
                    serial=dev.udid,
                    autopair=not remotepairing,
                    remotepairing_fallback=False,
                    remotepairing=remotepairing,
                )
                try:
                    rsd = await tunnel.aopen()
                except Exception:
                    try:
                        await tunnel.aclose()
                    except Exception:
                        pass
                    raise
                self._active_userspace_tunnel = tunnel
                return rsd, ("userspace_wifi" if remotepairing else "userspace"), tunnel

            rsd = await userspace_tunnel.establish_userspace_rsd(
                serial=dev.udid,
                remotepairing_fallback=False,
                remotepairing=remotepairing,
            )
            return rsd, ("userspace_wifi" if remotepairing else "userspace"), None

        async def _connect_tunneld() -> Tuple[Any, str, Any]:
            assert addr is not None and port is not None
            rsd = RemoteServiceDiscoveryService((addr, int(port)))
            try:
                await _maybe_await(rsd.connect())
            except Exception:
                if hasattr(rsd, "close"):
                    try:
                        await _maybe_await(rsd.close())
                    except Exception:
                        pass
                raise
            return rsd, "tunneld", None

        if is_remotepairing:
            return await _connect_userspace(remotepairing=True)

        if prefer_userspace:
            try:
                return await _connect_userspace(remotepairing=False)
            except Exception as userspace_exc:
                if has_tunneld:
                    logger.warning(
                        "Userspace tunnel failed for %s (%s), falling back to tunneld",
                        dev.udid,
                        userspace_exc,
                    )
                    return await _connect_tunneld()
                raise

        if has_tunneld:
            try:
                return await _connect_tunneld()
            except OSError as tunneld_exc:
                if _userspace_tunnel_available() and dev.transport != "tunnel":
                    logger.warning(
                        "Tunneld socket failed for %s (%s), falling back to userspace tunnel",
                        dev.udid,
                        tunneld_exc,
                    )
                    return await _connect_userspace(remotepairing=False)
                raise

        if _userspace_tunnel_available() and dev.transport != "tunnel":
            return await _connect_userspace(remotepairing=False)

        raise DeviceControlError(
            f"未检测到「{dev.name}」的 iOS 17+ 隧道。请点击顶部「启动隧道」（Windows 需以管理员权限运行软件）。"
        )

    async def _open_dvt_session_async(
        self, dev: DeviceInfo, addr: Optional[str], port: Optional[int]
    ) -> Dict[str, Any]:
        from pymobiledevice3.services.dvt.instruments.location_simulation import LocationSimulation

        rsd, mode, userspace_tunnel_obj = await self._connect_rsd_for_device_async(dev, addr, port)
        dvt: Any = None
        loc_sim: Any = None
        async_dvt = False
        try:
            try:
                from pymobiledevice3.services.dvt.instruments.dvt_provider import DvtProvider

                async_dvt = True
                dvt = DvtProvider(rsd)
                await dvt.__aenter__()
                loc_sim = LocationSimulation(dvt)
                if hasattr(loc_sim, "__aenter__"):
                    await loc_sim.__aenter__()
            except ImportError:
                from pymobiledevice3.services.dvt.dvt_secure_socket_proxy import DvtSecureSocketProxyService

                dvt = DvtSecureSocketProxyService(rsd)
                dvt.__enter__()
                loc_sim = LocationSimulation(dvt)
            return {
                "rsd": rsd,
                "dvt": dvt,
                "loc_sim": loc_sim,
                "async_dvt": async_dvt,
                "userspace_tunnel": userspace_tunnel_obj,
                "mode": mode,
                "addr": addr,
                "port": int(port) if port is not None else None,
            }
        except Exception:
            await self._close_session_objects_async(
                {
                    "rsd": rsd,
                    "dvt": dvt,
                    "loc_sim": loc_sim,
                    "async_dvt": async_dvt,
                    "userspace_tunnel": userspace_tunnel_obj,
                }
            )
            raise

    async def _close_session_objects_async(self, session: Dict[str, Any]) -> None:
        loc_sim = session.get("loc_sim")
        dvt = session.get("dvt")
        rsd = session.get("rsd")
        async_dvt = bool(session.get("async_dvt"))
        userspace_tunnel_obj = session.get("userspace_tunnel")

        if loc_sim is not None and hasattr(loc_sim, "__aexit__"):
            try:
                await loc_sim.__aexit__(None, None, None)
            except Exception:
                pass
        if dvt is not None:
            try:
                if async_dvt and hasattr(dvt, "__aexit__"):
                    await dvt.__aexit__(None, None, None)
                elif hasattr(dvt, "__exit__"):
                    dvt.__exit__(None, None, None)
            except Exception:
                pass
        if userspace_tunnel_obj is not None:
            try:
                await userspace_tunnel_obj.aclose()
            except Exception:
                pass
            if self._active_userspace_tunnel is userspace_tunnel_obj:
                self._active_userspace_tunnel = None
        elif rsd is not None and hasattr(rsd, "close"):
            try:
                await _maybe_await(rsd.close())
            except Exception:
                pass

    def _pm3_rsd_set_location(self, dev: DeviceInfo, lat: float, lon: float) -> None:
        if not _pymobiledevice3_available():
            raise DeviceControlError("缺少 pymobiledevice3 组件。")

        # Refresh tunnel address if missing
        addr, port = dev.rsdAddress, dev.rsdPort
        is_userspace_capable = dev.backend == "pymobiledevice3_remotepairing" or _supports_userspace_tunnel(dev)
        if not addr or not port:
            hit = self._lookup_tunnel_for_udid(dev.udid)
            if hit:
                addr, port = hit
                dev.rsdAddress, dev.rsdPort = addr, port
            elif not is_userspace_capable:
                raise DeviceControlError(
                    f"未检测到「{dev.name}」的 iOS 17+ 隧道。请点击顶部「启动隧道」（Windows 需以管理员权限运行软件）。"
                )

        with self._lock:
            had_cached_session = dev.udid in self._dvt_sessions
            try:
                self._run_async(
                    self._pm3_rsd_set_location_async(dev, addr, int(port) if port is not None else None, lat, lon),
                    timeout=30.0,
                )
                return
            except Exception as first_exc:
                self._close_dvt_session(dev.udid)
                if self._is_ddi_missing_error(first_exc) and dev.transport == "usb":
                    logger.warning("DVT service unavailable for %s (%s), attempting auto-mount DDI", dev.udid, first_exc)
                    try:
                        self._run_async(self._auto_mount_ddi_async(dev.udid), timeout=45.0)
                        self._run_async(
                            self._pm3_rsd_set_location_async(
                                dev, addr, int(port) if port is not None else None, lat, lon
                            ),
                            timeout=30.0,
                        )
                        return
                    except Exception as ddi_exc:
                        self._close_dvt_session(dev.udid)
                        raise DeviceControlError(
                            self._translate_pm3_error(str(ddi_exc), dev.name)
                        ) from ddi_exc
                if had_cached_session:
                    # Stale session or rotated tunnel port: refresh tunnel and retry once
                    hit = self._lookup_tunnel_for_udid(dev.udid)
                    if hit:
                        dev.rsdAddress, dev.rsdPort = hit
                        addr, port = hit
                    try:
                        self._run_async(
                            self._pm3_rsd_set_location_async(
                                dev, addr, int(port) if port is not None else None, lat, lon
                            ),
                            timeout=30.0,
                        )
                        return
                    except Exception as retry_exc:
                        self._close_dvt_session(dev.udid)
                        raise DeviceControlError(
                            self._translate_pm3_error(str(retry_exc), dev.name)
                        ) from retry_exc
                raise DeviceControlError(self._translate_pm3_error(str(first_exc), dev.name)) from first_exc

    async def _pm3_rsd_set_location_async(
        self, dev: DeviceInfo, addr: Optional[str], port: Optional[int], lat: float, lon: float
    ) -> None:
        session = self._dvt_sessions.get(dev.udid)
        if session is not None:
            is_userspace = session.get("mode") in ("userspace", "userspace_wifi")
            same_tunnel = session.get("addr") == addr and session.get("port") == port
            if not is_userspace and not same_tunnel:
                self._dvt_sessions.pop(dev.udid, None)
                await self._close_session_objects_async(session)
                session = None

        if session is None:
            session = await self._open_dvt_session_async(dev, addr, port)
            self._dvt_sessions[dev.udid] = session

        await _maybe_await(session["loc_sim"].set(lat, lon))

    def _pm3_rsd_clear_location(self, dev: DeviceInfo) -> None:
        with self._lock:
            try:
                self._run_async(self._pm3_rsd_clear_location_async(dev), timeout=20.0)
            except Exception:
                pass

    async def _pm3_rsd_clear_location_async(self, dev: DeviceInfo) -> None:
        session = self._dvt_sessions.pop(dev.udid, None)
        if session is not None:
            try:
                await _maybe_await(session["loc_sim"].clear())
            except Exception:
                pass
            await self._close_session_objects_async(session)
            return

        addr, port = dev.rsdAddress, dev.rsdPort
        if (not addr or not port) and _pymobiledevice3_available():
            hit = self._lookup_tunnel_for_udid(dev.udid)
            if hit:
                addr, port = hit

        is_userspace_capable = dev.backend == "pymobiledevice3_remotepairing" or _supports_userspace_tunnel(dev)
        if _pymobiledevice3_available() and ((addr and port) or is_userspace_capable):
            temp_session = None
            try:
                temp_session = await self._open_dvt_session_async(
                    dev, addr, int(port) if port is not None else None
                )
                await _maybe_await(temp_session["loc_sim"].clear())
            except Exception:
                pass
            finally:
                if temp_session is not None:
                    await self._close_session_objects_async(temp_session)

    def _pm3_legacy_set_location(self, udid: str, lat: float, lon: float) -> None:
        try:
            self._run_async(self._pm3_legacy_set_location_async(udid, lat, lon), timeout=15.0)
        except Exception as exc:
            raise DeviceControlError(self._translate_pm3_error(str(exc), udid)) from exc

    async def _pm3_legacy_set_location_async(self, udid: str, lat: float, lon: float) -> None:
        from pymobiledevice3.lockdown import create_using_usbmux
        from pymobiledevice3.services.simulate_location import DtSimulateLocation

        lockdown = await _maybe_await(create_using_usbmux(serial=udid))
        try:
            await _maybe_await(DtSimulateLocation(lockdown).set(lat, lon))
        finally:
            if hasattr(lockdown, "close"):
                await _maybe_await(lockdown.close())

    def _pm3_legacy_clear_location(self, udid: str) -> None:
        try:
            self._run_async(self._pm3_legacy_clear_location_async(udid), timeout=15.0)
        except Exception:
            pass

    async def _pm3_legacy_clear_location_async(self, udid: str) -> None:
        from pymobiledevice3.lockdown import create_using_usbmux
        from pymobiledevice3.services.simulate_location import DtSimulateLocation

        lockdown = await _maybe_await(create_using_usbmux(serial=udid))
        try:
            await _maybe_await(DtSimulateLocation(lockdown).clear())
        finally:
            if hasattr(lockdown, "close"):
                await _maybe_await(lockdown.close())

    def _close_dvt_session(self, udid: str) -> None:
        session = self._dvt_sessions.pop(udid, None)
        if not session:
            return
        if self._loop is not None and self._loop.is_running():
            try:
                self._run_async(self._close_session_objects_async(session), timeout=5.0)
                return
            except Exception:
                pass
        try:
            if not session.get("async_dvt") and session.get("dvt") is not None:
                session["dvt"].__exit__(None, None, None)
        except Exception:
            pass

    def _close_all_dvt_sessions(self) -> None:
        for udid in list(self._dvt_sessions.keys()):
            self._close_dvt_session(udid)

    @staticmethod
    def _is_ddi_missing_error(exc: Exception) -> bool:
        cls_name = type(exc).__name__.lower()
        msg = str(exc).lower()
        return (
            "invalidservice" in cls_name
            or "developerdiskimage" in cls_name
            or "invalidservice" in msg
            or "developerdiskimage" in msg
            or "com.apple.instruments" in msg
        )

    @staticmethod
    def _translate_pm3_error(raw: str, device_name: str) -> str:
        lower = raw.lower()
        if "winerror 5" in lower or "10013" in lower or "拒绝访问" in raw or "access is denied" in lower:
            return f"无法访问「{device_name}」虚拟隧道（被系统防火墙、VPN/代理 TUN 模式或安全软件拦截）。请关闭代理 TUN 模式或升级使用内置用户态隧道后重试。"
        if "developer" in lower or "invalidservice" in lower or "developerdiskimage" in lower:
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
    return _parse_ios_version(os_version)[0]
