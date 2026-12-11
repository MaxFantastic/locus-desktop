import React from "react";
import { HelpCircle, MapPinOff, RefreshCw, ShieldAlert, Usb, Wifi } from "lucide-react";
import { EnvironmentStatus, IOSDevice, LatLon } from "../lib/types";

interface TopDeviceBarProps {
  devices: IOSDevice[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  environment: EnvironmentStatus | null;
  onStartTunnel: () => void;
  isSimulating: boolean;
  activeSimulated: LatLon | null;
  onClearLocation: () => void;
  onOpenWireless: () => void;
  onOpenGuide: () => void;
}

export const TopDeviceBar: React.FC<TopDeviceBarProps> = ({
  devices,
  selectedDeviceId,
  onSelectDevice,
  onRefresh,
  isRefreshing,
  environment,
  onStartTunnel,
  isSimulating,
  activeSimulated,
  onClearLocation,
  onOpenWireless,
  onOpenGuide,
}) => {
  const selected = devices.find((d) => d.id === selectedDeviceId);

  const dotColor = !selected
    ? "#94a3b8"
    : selected.connectionState === "connected"
      ? selected.developerModeEnabled === false
        ? "#f59e0b"
        : "#29b870"
      : selected.connectionState === "available"
        ? "#eab308"
        : "#94a3b8";

  const showTunnelPrompt =
    environment &&
    environment.platform === "Windows" &&
    !environment.tunneldRunning &&
    (!environment.userspaceTunnelAvailable || devices.some((d) => d.connectionState === "available"));

  return (
    <div
      className="glass-surface"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "7px 12px",
        borderRadius: 999,
        maxWidth: "calc(100vw - 410px)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: dotColor,
            flexShrink: 0,
          }}
        />
        {selected?.transport === "wifi" ? (
          <Wifi size={13} color="var(--text-secondary)" />
        ) : (
          <Usb size={13} color="var(--text-secondary)" />
        )}
        <select
          value={selectedDeviceId}
          onChange={(e) => onSelectDevice(e.target.value)}
          style={{
            border: "none",
            background: "transparent",
            color: "var(--text-primary)",
            fontSize: 12.5,
            fontWeight: 600,
            outline: "none",
            cursor: "pointer",
            maxWidth: 230,
          }}
        >
          {devices.length === 0 ? (
            <option value="">未检测到已配对的 iOS 设备</option>
          ) : (
            devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.transport.toUpperCase()} · iOS {d.osVersion} ({d.connectionState === "connected" ? "已连接" : d.connectionState === "available" ? "待唤醒/隧道" : "离线"})
              </option>
            ))
          )}
        </select>
      </div>

      <button className="btn btn-subtle" style={{ borderRadius: "50%", width: 28, height: 28, padding: 0 }} onClick={onRefresh} title="刷新设备列表（含无线扫描）" aria-label="刷新设备列表（含无线扫描）">
        <RefreshCw size={13} className={isRefreshing ? "spin" : ""} />
      </button>

      <button
        className="btn btn-subtle"
        style={{ borderRadius: 999, padding: "4px 9px", fontSize: 11.5 }}
        onClick={onOpenWireless}
        title="配置或配对 Wi-Fi 无线连接"
      >
        <Wifi size={12} />
        无线
      </button>

      {showTunnelPrompt && (
        <button
          className="btn btn-subtle"
          style={{ borderRadius: 999, padding: "4px 10px", fontSize: 11.5, color: "#d97706" }}
          onClick={onStartTunnel}
          title="Windows 控制 iOS 17+ 需要以管理员运行并启动 CoreDevice 隧道"
        >
          <ShieldAlert size={13} />
          {environment?.isAdmin ? "启动隧道" : "需管理员权限"}
        </button>
      )}

      {isSimulating && activeSimulated && (
        <>
          <div style={{ width: 1, height: 18, background: "var(--inner-card-border)" }} />
          <div
            className="mono"
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: "4px 9px",
              borderRadius: 999,
              background: "rgba(10, 122, 255, 0.14)",
              color: "var(--accent-text)",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--accent-primary)" }} />
            {activeSimulated.latitude.toFixed(5)}, {activeSimulated.longitude.toFixed(5)}
          </div>
          <button className="btn btn-danger" onClick={onClearLocation} title="恢复 iPhone 真实 GPS">
            <MapPinOff size={12} />
            还原定位
          </button>
        </>
      )}

      <button className="btn btn-subtle" style={{ borderRadius: "50%", width: 28, height: 28, padding: 0 }} onClick={onOpenGuide} title="Windows & iPhone 连接指南" aria-label="Windows & iPhone 连接指南">
        <HelpCircle size={14} />
      </button>
    </div>
  );
};
