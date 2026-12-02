# Locus Desktop（Windows 10/11 + macOS 跨平台版）

基于 **Tauri 2 + React/Leaflet + Python `pymobiledevice3` Sidecar** 的跨平台 iPhone 虚拟定位桌面软件，完全本地独立运行，无需部署外部服务器。

## 下载安装（Windows 10/11 64 位）

> **[⬇️ 点击直接下载 Locus_Setup_1.0.0_x64.exe（v1.0.0 全能安装包，142.68 MB）](https://github.com/MaxFantastic/locus-desktop/releases/download/v1.0.0/Locus_Setup_1.0.0_x64.exe)**
>
> 更多版本与更新说明请访问：[GitHub Releases](https://github.com/MaxFantastic/locus-desktop/releases)
>
> **SHA-256 校验**：`4549A439C0E071B4DEC43A540687333D2A3B4DD324F3BD8263FBC66D16D18149`

### 安装包特性（开箱即用）
下载上方全能安装包并运行即可完成全部环境准备（目标电脑无需预先安装 iTunes、Apple 设备或运行库）：
- 自动检测并按需静默安装 **Apple Mobile Device USB 驱动与支持服务**、**Apple Bonjour 无线发现服务**
- 自动检测并按需补齐 **Microsoft Visual C++ 2015–2022 (x64)** 与 **WebView2** 运行时
- 自动配置 Windows 防火墙放行规则（支持局域网 Wi-Fi 配对）
- 标准中文安装向导：支持自定义安装位置、选择是否创建开始菜单文件夹及桌面快捷方式，支持完整卸载

### 首次使用（仅需 2 步）
1. 在 iPhone 上开启 **「设置 → 隐私与安全性 → 开发者模式」**；
2. 使用支持数据传输的数据线连接电脑与 iPhone，在手机弹窗中点击 **「信任此电脑」** 并输入锁屏密码，即可在软件内开始虚拟定位或开启免数据线 **Wi-Fi 无线配对**。

---

## 核心功能
- **USB + Wi-Fi RemotePairing 无线双模式**：支持 iOS 17.4+ 免管理员用户态隧道（无需 WinTun 虚拟网卡），支持 USB 一键开启无线配对及局域网 6 位配对码直连，并支持 USB 热插拔自动刷新与开发者镜像（DDI）自动重试挂载。
- **定点传送 + 8 向微调摇杆**：支持点击/右键高德标准图、高德卫星图（含路网注记叠加）、OSM 地图选点（高倍放大自动原生插值，不白屏），支持 WGS-84 / GCJ-02 / BD-09 互转与中国地图自动纠偏。
- **多源国内地点搜索**：支持配置高德 Web 服务 Key（并内置 ArcGIS + OSM Nominatim 兜底），自动去重并展示坐标来源。
- **轨迹模拟与快捷键控制**：支持直线 / 步行贴路 / 驾车贴路、自动闭合路线、5 档速度预设与连续调速（0.5–50.0 m/s）、循环/往返次数设置、视野自动跟随信标、20Hz 流畅渲染，以及空格播放/暂停、方向键微调等快捷键和本地偏好持久化。
- **代理环境免疫通信**：桌面端通过 Tauri 原生 `127.0.0.1` 回环直连 Python Sidecar，不受系统全局代理或 TUN 模式影响。
- **路线保存与 GPX/JSON 互通**：内置路线库与收藏坐标持久化存储，支持 GPX 1.1 导入导出。

---

## 本地开发与自行打包

### 1. 启动 Python 定位后端（开发模式）
```bash
cd sidecar
python3 -m venv .venv
# macOS / Linux: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python locus_backend.py --port 18923
```

### 2. 启动前端或构建桌面应用
```bash
# 浏览器开发预览（配合上方后端）
npm install
npm run dev

# 打包 Sidecar 与正式桌面端可执行文件（Windows / macOS）
python scripts/generate_icons.py
python sidecar/build_sidecar.py
npx tauri build --no-bundle
```

### 3. 生成 Windows 安装包（可选）
安装 Inno Setup 6 后，将 `AppleMobileDeviceSupport64.msi`、`Bonjour64.msi`、`VC_redist.x64.exe` 与 `MicrosoftEdgeWebview2Setup.exe` 放入 `scripts/redist/`，使用 `ISCC.exe` 编译 [scripts/locus-installer.iss](scripts/locus-installer.iss) 即可输出至 `release-windows/` 目录。
