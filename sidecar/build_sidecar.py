"""Build standalone PyInstaller sidecar executable into src-tauri/binaries/ with Tauri target-triple naming."""
from __future__ import annotations

import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path


def detect_target_triple() -> str:
    env_triple = os.environ.get("TAURI_ENV_TARGET_TRIPLE")
    if env_triple:
        return env_triple
    system = platform.system()
    machine = platform.machine().lower()
    if system == "Windows":
        return "aarch64-pc-windows-msvc" if machine in ("arm64", "aarch64") else "x86_64-pc-windows-msvc"
    if system == "Darwin":
        return "aarch64-apple-darwin" if machine in ("arm64", "aarch64") else "x86_64-apple-darwin"
    return "x86_64-unknown-linux-gnu"


def main() -> None:
    sidecar_dir = Path(__file__).resolve().parent
    root_dir = sidecar_dir.parent
    binaries_dir = root_dir / "src-tauri" / "binaries"
    binaries_dir.mkdir(parents=True, exist_ok=True)

    triple = detect_target_triple()
    ext = ".exe" if "windows" in triple else ""
    out_name = f"locus-backend-{triple}"

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--onefile",
        "--name",
        out_name,
        "--paths",
        str(sidecar_dir),
        "--collect-all",
        "pymobiledevice3",
        "--recursive-copy-metadata",
        "pymobiledevice3",
        "--collect-all",
        "pytun_pmd3",
        "--collect-all",
        "pmd_pytcp",
        "--collect-all",
        "pmd_net_addr",
        "--collect-all",
        "pmd_net_proto",
        "--collect-all",
        "pyimg4",
        "--collect-all",
        "ipsw_parser",
        "--collect-all",
        "developer_disk_image",
        "--collect-all",
        "wsproto",
        "--collect-all",
        "zeroconf",
        "--collect-data",
        "pykdebugparser",
        "--hidden-import",
        "pymobiledevice3.__main__",
        "--hidden-import",
        "apple_compress",
        "--hidden-import",
        "zeroconf._utils.ipaddress",
        "--hidden-import",
        "zeroconf._handlers.answers",
        "--collect-submodules",
        "uvicorn",
        str(sidecar_dir / "locus_backend.py"),
    ]

    print("Running:", " ".join(cmd))
    subprocess.run(cmd, cwd=sidecar_dir, check=True)

    built_bin = sidecar_dir / "dist" / f"{out_name}{ext}"
    target_bin = binaries_dir / f"{out_name}{ext}"
    shutil.copy2(built_bin, target_bin)
    print(f"[OK] Sidecar ready at {target_bin}")


if __name__ == "__main__":
    main()
