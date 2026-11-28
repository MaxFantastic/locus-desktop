import React, { useState } from "react";
import { Bookmark, HelpCircle, Star, X } from "lucide-react";
import { EnvironmentStatus } from "../lib/types";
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

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div className="glass-surface" style={{ width: 380, borderRadius: 16, padding: 20, display: "flex", flexDirection: "column", gap: 14 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <Bookmark size={18} color="var(--accent-primary)" /> 保存当前轨迹
          </div>
          <button className="btn" style={{ padding: 4, background: "transparent", color: "var(--text-secondary)" }} onClick={onClose}><X size={15} /></button>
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

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div className="glass-surface" style={{ width: 360, borderRadius: 16, padding: 20, display: "flex", flexDirection: "column", gap: 14 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <Star size={18} color="#eab308" fill="#eab308" /> 收藏当前坐标
          </div>
          <button className="btn" style={{ padding: 4, background: "transparent", color: "var(--text-secondary)" }} onClick={onClose}><X size={15} /></button>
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
  onClose: () => void;
}> = ({ environment, onClose }) => {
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

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div className="glass-surface" style={{ width: 500, borderRadius: 16, padding: 22, display: "flex", flexDirection: "column", gap: 14 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <HelpCircle size={19} color="var(--accent-primary)" /> Windows & Mac iPhone 连接指南
          </div>
          <button className="btn" style={{ padding: 4, background: "transparent", color: "var(--text-secondary)" }} onClick={onClose}><X size={15} /></button>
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

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button className="btn btn-primary" onClick={onClose}>我知道了</button>
        </div>
      </div>
    </div>
  );
};
