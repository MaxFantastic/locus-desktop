<div align="center">

<img src="./docs/assets/banner.svg" alt="Locus Desktop Banner" width="100%" />

# Locus Desktop

**基于 Tauri 2 + React/Leaflet + Python `pymobiledevice3` Sidecar 的跨平台 iPhone 虚拟定位桌面控制台**  
Windows 10/11 & macOS · 完全本地独立运行 · 支持 USB 与 Wi-Fi RemotePairing 无线模式

<p>
  <a href="https://github.com/MaxFantastic/locus-desktop/releases/tag/v1.0.0">
    <img src="https://img.shields.io/badge/Release-v1.0.0%20Windows%20安装包-10b981?style=for-the-badge&logo=windows" alt="Locus v1.0.0" />
  </a>
  <img src="https://img.shields.io/badge/Stack-Tauri%202%20%2B%20React%20%2B%20Leaflet-38bdf8?style=for-the-badge" alt="Tauri 2 + React + Leaflet" />
  <img src="https://img.shields.io/badge/iOS-17.4%2B%20RemotePairing-6366f1?style=for-the-badge&logo=apple&logoColor=white" alt="iOS 17.4+ RemotePairing" />
</p>

[下载全能安装包](#-下载安装windows-1011-64-位) · [首次使用两步走](#-首次使用仅需-2-步) · [核心功能](#-核心功能矩阵) · [架构链路](#-本地通信架构) · [本地开发与打包](#-本地开发与自行打包)

</div>

---

## ⬇️ 下载安装（Windows 10/11 64 位）

> **[⬇ 点击直接下载 `Locus_Setup_1.0.0_x64.exe`（v1.0.0 全能安装包，142.68 MB）](https://github.com/MaxFantastic/locus-desktop/releases/download/v1.0.0/Locus_Setup_1.0.0_x64.exe)**
>
> 更多版本与更新说明请访问：[GitHub Releases](https://github.com/MaxFantastic/locus-desktop/releases)  
> **SHA-256 校验**：`4549A439C0E071B4DEC43A540687333D2A3B4DD324F3BD8263FBC66D16D18149`

### 全能安装包特性（开箱即用）

无需预先在目标电脑安装 iTunes、Apple 设备客户端或 Python/C++ 运行库，安装向导自动完成全部环境准备：

- 自动检测并按需静默安装 **Apple Mobile Device USB 驱动与支持服务**、**Apple Bonjour 无线发现服务**
- 自动检测并按需补齐 **Microsoft Visual C++ 2015–2022 (x64)** 与 **WebView2** 运行时
- 自动配置 **Windows 防火墙放行规则**（保障局域网 Wi-Fi RemotePairing 配对畅通）
- 标准中文安装向导：支持自定义安装路径、开始菜单/桌面快捷方式及完整卸载

---

## 📱 首次使用（仅需 2 步）

1. 在 iPhone 上开启 **「设置 → 隐私与安全性 → 开发者模式」**；
2. 使用支持数据传输的数据线连接电脑与 iPhone，在手机弹窗中点击 **「信任此电脑」** 并输入锁屏密码，即可直接修改定位或一键开启免数据线 **Wi-Fi 无线配对**。

---

## ✨ 核心功能矩阵

| 能力模块 | 功能详情 |
| :--- | :--- |
| **USB + Wi-Fi 无线双模式** | 支持 iOS 17.4+ 免管理员用户态隧道（无需 WinTun 虚拟网卡），支持 USB 一键激活无线配对与局域网 6 位配对码直连，支持 USB 热插拔自动刷新与开发者镜像（DDI）自动重试挂载。 |
| **定点传送与 8 向摇杆** | 支持点击/右键高德标准图、高德卫星图（含路网注记叠加）与 OSM 地图选点（高倍放大自动原生插值不白屏）；支持 **WGS-84 / GCJ-02 / BD-09** 坐标系互转及中国区自动纠偏。 |
| **多源国内地点搜索** | 支持配置高德 Web 服务 Key，并内置 ArcGIS 与 OSM Nominatim 兜底检索，自动去重并标明坐标来源。 |
| **20Hz 轨迹模拟与快捷键** | 支持直线 / 步行贴路 / 驾车贴路、自动闭合路线、5 档速度预设与连续调速（`0.5–50.0 m/s`）、循环/往返次数设定、视野自动跟随信标、空格播放/暂停与方向键微调。 |
| **代理环境免疫通信** | 桌面客户端通过 Tauri 原生 `127.0.0.1` 回环接口直连 Python Sidecar，不受系统全局代理或 TUN 虚拟网卡流量劫持影响。 |
| **路线库与 GPX 互通** | 本地持久化存储常用路线与收藏坐标，支持标准 **GPX 1.1** 与 JSON 格式导入导出。 |

---

## 🧭 本地通信架构

```mermaid
flowchart LR
    UI["Tauri 2 桌面端<br/>(React + Leaflet 20Hz UI)"] <-->|"127.0.0.1 回环直连<br/>免疫全局代理 / TUN"| SC["Python Sidecar<br/>(pymobiledevice3)"]
    SC <-->|"USB 数据线 / 热插拔<br/>自动 DDI 挂载"| IOS["iPhone (iOS 17.4+)"]
    SC <-->|"Wi-Fi RemotePairing<br/>用户态无线隧道"| IOS
```

---

## 🛠️ 本地开发与自行打包

<details>
<summary>点击展开：Python Sidecar 调试、Tauri 构建与 Inno Setup 打包命令</summary>

### 1. 启动 Python 定位后端（开发模式）

```bash
cd sidecar
python3 -m venv .venv
# macOS / Linux: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python locus_backend.py --port 18923
```

### 2. 启动前端预览或构建桌面应用

```bash
# 浏览器开发预览（需配合上方后端）
npm install
npm run dev

# 打包 Sidecar 与正式桌面端可执行文件（Windows / macOS）
python scripts/generate_icons.py
python sidecar/build_sidecar.py
npx tauri build --no-bundle
```

### 3. 生成 Windows 全能安装包（可选）

安装 Inno Setup 6 后，将 `AppleMobileDeviceSupport64.msi`、`Bonjour64.msi`、`VC_redist.x64.exe` 与 `MicrosoftEdgeWebview2Setup.exe` 放入 `scripts/redist/` 目录，使用 `ISCC.exe` 编译 [`scripts/locus-installer.iss`](./scripts/locus-installer.iss) 即可在 `release-windows/` 生成安装包。

</details>
