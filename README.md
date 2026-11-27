# Locus Desktop（Windows 10/11 + macOS 跨平台版）

基于 **Tauri 2 + React/Leaflet + Python `pymobiledevice3` Sidecar** 的跨平台 iPhone 虚拟定位桌面软件。

## 核心功能
- **定点传送 + 8 向微调摇杆**：支持点击/右键高德或 OSM 地图选点、地点搜索、WGS-84 / GCJ-02 / BD-09 互转及中国地图自动纠偏。
- **轨迹模拟**：支持直线 / 步行贴路 / 驾车贴路、**自动闭合路线**、5 档速度预设与连续调速（0.5–50.0 m/s）、**循环/往返次数设置**（无限或指定次数）、总规划里程（单圈 × 次数）显示、拟真步频起伏与微漂移。
- **路线保存与 GPX/JSON 互通**：与 macOS SwiftUI 版 `Locus` 完全互通的路线和收藏地点持久化及 GPX 1.1 导入导出。

## 在 Mac 上本地开发与运行

### 1. 启动 Python 定位后端（开发模式）
```bash
cd sidecar
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python locus_backend.py --port 18923
```

### 2. 启动前端或完整 Tauri 桌面窗口
```bash
# 方式 A：浏览器预览前端（配合上方后端）
npm install
npm run dev

# 方式 B：打包 Sidecar 并运行完整 Tauri 桌面端
python scripts/generate_icons.py
sidecar/.venv/bin/python sidecar/build_sidecar.py
npx tauri dev
```

## 云端自动构建 Windows `.exe` / `.msi` 安装包

项目已内置 [`.github/workflows/build-windows.yml`](.github/workflows/build-windows.yml)：
1. 将 `/Users/zjy/.gemini/antigravity/scratch/locus-desktop` 推送到 GitHub 仓库的 `main` 分支（或在 GitHub Actions 页面点击 **Run workflow**）。
2. GitHub `windows-latest` Runner 会自动用 PyInstaller 打包 `pymobiledevice3` Sidecar `.exe`，编译前端与 Tauri，最终产出 `Locus_1.0.0_x64-setup.exe` 与 `.msi` 安装包供直接下载。

## Windows 电脑使用前提
1. 从微软商店安装 **Apple Devices（Apple 设备）** 或官网版 iTunes（提供 iPhone USB 驱动）。
2. iPhone 开启「设置 → 隐私与安全性 → 开发者模式」并用 USB 连接信任电脑。
3. 右键 **Locus.exe → 以管理员身份运行**，连接手机后在软件顶部点击「启动隧道」。
