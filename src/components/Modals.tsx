import React, { useEffect, useState } from "react";
import { Bookmark, CheckCircle2, HelpCircle, Radio, RefreshCw, Star, Trash2, Usb, Wifi, X } from "lucide-react";
import { api } from "../lib/api";
import { EnvironmentStatus, IOSDevice, WirelessStatus } from "../lib/types";
import { formatDistance } from "../lib/geo";

const overlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.45)",
  backdropFilter: "blur(6px)",
  zIndex: 300,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 20,
};

export const SaveRouteModal: React.FC<{
  waypointCount: number;
  totalDistance: number;
  onClose: () => void;
  onSave: (name: string, notes: string) => void;
}> = ({ waypointCount, totalDistance, onClose, onSave }) => {
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div
        className="modal-surface"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-route-modal-title"
        style={{ width: 380, borderRadius: 16, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div id="save-route-modal-title" style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <Bookmark size={18} color="var(--accent-text)" /> 保存当前轨迹
          </div>
          <button
            className="btn"
            style={{ padding: 4, minWidth: 28, minHeight: 28, background: "transparent", color: "var(--text-secondary)" }}
            aria-label="关闭"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          {waypointCount} 个途经点 · 总规划里程 {formatDistance(totalDistance)}
        </div>
        <div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 4 }}>路线名称</div>
          <input className="field-input" placeholder="例如：东吴校园夜跑环线" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 4 }}>备注（可选）</div>
          <input className="field-input" placeholder="配速说明或用途" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn btn-subtle" onClick={onClose}>取消</button>
          <button
            className="btn btn-primary"
            disabled={!name.trim()}
            onClick={() => {
              onSave(name.trim(), notes.trim());
              onClose();
            }}
          >
            保存路线
          </button>
        </div>
      </div>
    </div>
  );
};

export const SavePinModal: React.FC<{
  coordText: string;
  onClose: () => void;
  onSave: (name: string, subtitle: string) => void;
}> = ({ coordText, onClose, onSave }) => {
  const [name, setName] = useState("");
  const [subtitle, setSubtitle] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div
        className="modal-surface"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-pin-modal-title"
        style={{ width: 360, borderRadius: 16, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div id="save-pin-modal-title" style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <Star size={18} color="#eab308" fill="#eab308" /> 收藏当前坐标
          </div>
          <button
            className="btn"
            style={{ padding: 4, minWidth: 28, minHeight: 28, background: "transparent", color: "var(--text-secondary)" }}
            aria-label="关闭"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>WGS-84: {coordText}</div>
        <div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 4 }}>地点名称</div>
          <input className="field-input" placeholder="例如：公司打卡点" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 4 }}>备注（可选）</div>
          <input className="field-input" placeholder="城市或备注" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn btn-subtle" onClick={onClose}>取消</button>
          <button
            className="btn btn-primary"
            disabled={!name.trim()}
            onClick={() => {
              onSave(name.trim(), subtitle.trim());
              onClose();
            }}
          >
            添加到收藏
          </button>
        </div>
      </div>
    </div>
  );
};

export const SetupGuideModal: React.FC<{
  environment: EnvironmentStatus | null;
  amapKey: string;
  onChangeAmapKey: (val: string) => void;
  onClose: () => void;
}> = ({ environment, amapKey, onChangeAmapKey, onClose }) => {
  const steps = [
    {
      num: "1",
      title: "开启 iPhone 开发者模式",
      desc: "打开 iPhone「设置 → 隐私与安全性 → 开发者模式」，开启后重启手机并输入密码确认。",
    },
    {
      num: "2",
      title: "Windows 必须安装 Apple USB 驱动（Mac 可跳过）",
      desc: "在 Windows 微软商店安装「Apple Devices（Apple 设备）」或官网版 iTunes，用 USB 数据线连接 iPhone 后解锁并在手机上点击「信任此电脑」。",
    },
    {
      num: "3",
      title: "iOS 17.4+ 内置用户态隧道免管理员直连",
      desc: "iOS 17.4 及以上系统（含 iOS 18/26/27）已支持内置纯 Python 用户态隧道，普通权限打开即连，不受代理 TUN 模式或防火墙拦截影响。仅 iOS 17.0–17.3 仍需右键「以管理员身份运行」并点击顶部「启动隧道」。",
    },
    {
      num: "4",
      title: "中国地图坐标纠偏",
      desc: "高德地图使用 GCJ-02 坐标系，iPhone 底层 GPS 使用 WGS-84。默认开启纠偏后所点即所得，消除约 500 米偏移。",
    },
  ];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div
        className="modal-surface"
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-guide-modal-title"
        style={{ width: 500, borderRadius: 16, padding: 22, display: "flex", flexDirection: "column", gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div id="setup-guide-modal-title" style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <HelpCircle size={19} color="var(--accent-text)" /> Windows & Mac iPhone 连接指南
          </div>
          <button
            className="btn"
            style={{ padding: 4, minWidth: 28, minHeight: 28, background: "transparent", color: "var(--text-secondary)" }}
            aria-label="关闭"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        {environment && (
          <div className="inner-card mono" style={{ fontSize: 11, padding: 9 }}>
            <div>系统：{environment.platform} · 管理员权限：{environment.isAdmin ? "是" : "否"} · pymobiledevice3：{environment.pymobiledevice3Available ? "就绪" : "缺失"}</div>
            <div>
              内置用户态隧道：{environment.userspaceTunnelAvailable ? "就绪（免管理员）" : "不可用"} · 外部隧道：{environment.tunneldRunning ? `运行中 (${environment.activeTunnelCount} 台)` : "未启动"} {environment.devicectlAvailable ? "· macOS devicectl 可用" : ""}
            </div>
          </div>
        )}

        {steps.map((s) => (
          <div key={s.num} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: "50%",
                background: "var(--accent-primary)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              {s.num}
            </span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{s.title}</div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2, lineHeight: 1.45 }}>{s.desc}</div>
            </div>
          </div>
        ))}

        <div className="inner-card" style={{ padding: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600 }}>高德 Web 服务 Key（可选 · 增强国内搜索）</div>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
            留空时默认并发使用内置 ArcGIS + OSM 双引擎搜索；填入高德 Web 服务 Key 后将优先检索高德 POI 并自动纠偏至 WGS-84。
          </div>
          <input
            className="field-input mono"
            style={{ marginTop: 6, fontSize: 11.5 }}
            placeholder="可选：输入高德 Web 服务 Key（仅本地保存）"
            value={amapKey}
            onChange={(e) => onChangeAmapKey(e.target.value)}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button className="btn btn-primary" onClick={onClose}>我知道了</button>
        </div>
      </div>
    </div>
  );
};

export const WirelessModal: React.FC<{
  devices: IOSDevice[];
  onDevicesUpdated: () => Promise<void>;
  onClose: () => void;
}> = ({ devices, onDevicesUpdated, onClose }) => {
  const [status, setStatus] = useState<WirelessStatus | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const usbDevice = devices.find((d) => d.kind === "physical" && d.transport === "usb");
  const pairState = status?.pairHost;
  const isHosting = pairState?.status === "advertising" || pairState?.status === "pin_ready";

  const loadStatus = async () => {
    try {
      const s = await api.getWirelessStatus();
      setStatus(s);
    } catch (err) {
      setErrMsg((err as Error).message);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  useEffect(() => {
    if (!isHosting) return;
    const timer = window.setInterval(async () => {
      try {
        const s = await api.getWirelessStatus();
        setStatus(s);
        if (s.pairHost.status === "paired") {
          setOkMsg(`已完成无线配对：${s.pairHost.pairedDevice?.name || "iPhone"}，正在扫描局域网设备...`);
          await api.scanWireless();
          await onDevicesUpdated();
        } else if (s.pairHost.status === "error") {
          setErrMsg(s.pairHost.error || "无线配对失败");
        }
      } catch {
        // ignore transient poll error
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isHosting, onDevicesUpdated]);

  const handleClose = async () => {
    if (isHosting) {
      try {
        await api.cancelWirelessPairHost();
      } catch {
        // ignore
      }
    }
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div style={overlayStyle} onClick={() => void handleClose()}>
      <div
        className="modal-surface"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wireless-modal-title"
        style={{ width: 520, maxHeight: "86vh", overflowY: "auto", borderRadius: 16, padding: 20, display: "flex", flexDirection: "column", gap: 13 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div id="wireless-modal-title" style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <Wifi size={18} color="var(--accent-text)" /> Wi-Fi 无线连接与 RemotePairing 配对
          </div>
          <button
            className="btn"
            style={{ padding: 4, minWidth: 28, minHeight: 28, background: "transparent", color: "var(--text-secondary)" }}
            aria-label="关闭"
            onClick={() => void handleClose()}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
          配对一次后，确保电脑与 iPhone 在同一 Wi-Fi 局域网，无需数据线即可直接无线发现并建立免管理员用户态定位隧道。
        </div>

        {okMsg && (
          <div className="inner-card" style={{ borderColor: "rgba(41, 184, 112, 0.45)", background: "rgba(41, 184, 112, 0.1)", color: "var(--accent-green-text)", fontSize: 12, flexDirection: "row", alignItems: "center", gap: 7 }}>
            <CheckCircle2 size={15} />
            <span>{okMsg}</span>
          </div>
        )}
        {errMsg && (
          <div className="inner-card" style={{ borderColor: "rgba(230, 71, 77, 0.5)", background: "rgba(230, 71, 77, 0.1)", color: "var(--accent-red-text)", fontSize: 12 }}>
            {errMsg}
          </div>
        )}

        {/* Option 1: Promptless USB Bootstrap */}
        <div className="inner-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
              <Usb size={14} color="var(--accent-text)" /> 方式一（推荐）：通过 USB 一键开启无线配对
            </div>
            <span style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 999, background: "rgba(10, 122, 255, 0.12)", color: "var(--accent-text)", fontWeight: 600 }}>
              免输配对码
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.45 }}>
            先用数据线临时连接一次，自动开启 iPhone 无线调试并写入 RemotePairing 凭证，之后即可直接拔线使用。
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: 11.5, color: usbDevice ? "var(--text-primary)" : "var(--text-secondary)" }}>
              {usbDevice ? `已检测到 USB 设备：${usbDevice.name} (iOS ${usbDevice.osVersion})` : "当前未检测到 USB 连接的 iPhone"}
            </span>
            <button
              className="btn btn-primary"
              disabled={!usbDevice || Boolean(busyMsg)}
              onClick={async () => {
                if (!usbDevice) return;
                setErrMsg(null);
                setOkMsg(null);
                setBusyMsg("bootstrap");
                try {
                  const res = await api.bootstrapWirelessUsb(usbDevice.id);
                  setOkMsg(res.message);
                  await loadStatus();
                  await onDevicesUpdated();
                } catch (err) {
                  setErrMsg((err as Error).message);
                } finally {
                  setBusyMsg(null);
                }
              }}
            >
              {busyMsg === "bootstrap" ? "配置中..." : "一键配置无线"}
            </button>
          </div>
        </div>

        {/* Option 2: Pure Wireless Pair-Host (iOS 27+) */}
        <div className="inner-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
              <Radio size={14} color="var(--accent-text)" /> 方式二：纯无线 6 位配对码配对（iOS 27+）
            </div>
            {isHosting && (
              <span style={{ fontSize: 10.5, color: "var(--accent-text)", fontWeight: 600 }}>广播中...</span>
            )}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
            1. 确保手机与电脑处于同一 Wi-Fi 并已开启「开发者模式」；<br />
            2. 点击右侧「开始广播」后，在 iPhone 打开「设置 → 开发者 → 已配对的 Mac」；<br />
            3. 在“其他设备”中点选 <span className="mono">{pairState?.hostName || "本电脑"}</span> 并输入下方 6 位配对码。
          </div>

          {pairState?.pin && isHosting && (
            <div
              className="mono"
              style={{
                textAlign: "center",
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: 6,
                padding: "10px 12px",
                borderRadius: 10,
                background: "rgba(10, 122, 255, 0.1)",
                color: "var(--accent-text)",
                border: "1px dashed rgba(10, 122, 255, 0.45)",
              }}
            >
              {pairState.pin}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            {isHosting ? (
              <button
                className="btn btn-subtle"
                onClick={async () => {
                  const s = await api.cancelWirelessPairHost();
                  setStatus(s);
                }}
              >
                停止广播
              </button>
            ) : (
              <button
                className="btn btn-subtle"
                disabled={Boolean(busyMsg)}
                onClick={async () => {
                  setErrMsg(null);
                  setOkMsg(null);
                  try {
                    const s = await api.startWirelessPairHost();
                    setStatus(s);
                  } catch (err) {
                    setErrMsg((err as Error).message);
                  }
                }}
              >
                <Radio size={13} /> 开始局域网配对广播
              </button>
            )}
          </div>
        </div>

        {/* Saved Wireless Pairing Records */}
        <div className="inner-card">
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
            已保存的无线配对凭证 ({status?.pairedRecords.length ?? 0})
          </div>
          {!status || status.pairedRecords.length === 0 ? (
            <div style={{ fontSize: 11.5, color: "var(--text-secondary)", padding: "4px 0" }}>
              暂无无线配对记录，请先通过上方任一方式完成一次配对。
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {status.pairedRecords.map((rec) => (
                <div
                  key={rec.identifier}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "6px 8px",
                    borderRadius: 8,
                    background: "var(--inner-card-bg)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>
                      {rec.name || "iPhone"} {rec.model ? `· ${rec.model}` : ""}
                    </div>
                    <div className="mono" style={{ fontSize: 10.5, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {rec.identifier} {rec.hasAltIrk ? "· altIRK 就绪" : "· 需重新配对"}
                    </div>
                  </div>
                  <button
                    className="btn"
                    style={{ padding: 5, minWidth: 28, minHeight: 28, background: "transparent", color: "var(--accent-red-text)" }}
                    title="移除该无线配对凭证"
                    aria-label="移除该无线配对凭证"
                    onClick={async () => {
                      const s = await api.deleteWirelessRecord(rec.identifier);
                      setStatus(s);
                      await onDevicesUpdated();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <button
            className="btn btn-subtle"
            disabled={Boolean(busyMsg)}
            onClick={async () => {
              setErrMsg(null);
              setBusyMsg("scan");
              try {
                const res = await api.scanWireless();
                setStatus(res.wireless);
                await onDevicesUpdated();
                const wifiCnt = res.devices.filter((d) => d.transport === "wifi").length;
                setOkMsg(wifiCnt > 0 ? `扫描完成，发现 ${wifiCnt} 台无线设备` : "未扫描到在线无线设备，请确认手机与电脑在同一 Wi-Fi 且屏幕已唤醒");
              } catch (err) {
                setErrMsg((err as Error).message);
              } finally {
                setBusyMsg(null);
              }
            }}
          >
            <RefreshCw size={13} className={busyMsg === "scan" ? "spin" : ""} />
            {busyMsg === "scan" ? "扫描中..." : "立即扫描局域网设备"}
          </button>
          <button className="btn btn-primary" onClick={() => void handleClose()}>完成</button>
        </div>
      </div>
    </div>
  );
};
