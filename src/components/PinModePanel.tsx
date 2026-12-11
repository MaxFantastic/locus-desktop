import React from "react";
import { Copy, LocateFixed, Navigation, Star } from "lucide-react";
import { CoordinateSystem, LatLon } from "../lib/types";
import { convertCoordinate } from "../lib/geo";

interface PinModePanelProps {
  coordSystem: CoordinateSystem;
  onChangeCoordSystem: (sys: CoordinateSystem) => void;
  latInput: string;
  lonInput: string;
  onChangeLatInput: (val: string) => void;
  onChangeLonInput: (val: string) => void;
  onPreviewManualCoord: () => void;
  chinaAutoCorrect: boolean;
  onToggleChinaAutoCorrect: (val: boolean) => void;
  selectedPin: LatLon | null;
  nudgeStepMeters: number;
  onChangeNudgeStep: (step: number) => void;
  onNudge: (bearingDeg: number) => void;
  onTeleport: () => void;
  onOpenFavoriteModal: () => void;
  onCopyCoord: (coord: LatLon, sys: CoordinateSystem) => void;
  isDispatching: boolean;
}

const STEP_OPTIONS = [5, 20, 100, 500];

const DPAD_BUTTONS: { label: string; bearing: number; x: number; y: number; primary: boolean }[] = [
  { label: "↑", bearing: 0, x: 0, y: -46, primary: true },
  { label: "↗", bearing: 45, x: 33, y: -33, primary: false },
  { label: "→", bearing: 90, x: 46, y: 0, primary: true },
  { label: "↘", bearing: 135, x: 33, y: 33, primary: false },
  { label: "↓", bearing: 180, x: 0, y: 46, primary: true },
  { label: "↙", bearing: 225, x: -33, y: 33, primary: false },
  { label: "←", bearing: 270, x: -46, y: 0, primary: true },
  { label: "↖", bearing: 315, x: -33, y: -33, primary: false },
];

export const PinModePanel: React.FC<PinModePanelProps> = ({
  coordSystem,
  onChangeCoordSystem,
  latInput,
  lonInput,
  onChangeLatInput,
  onChangeLonInput,
  onPreviewManualCoord,
  chinaAutoCorrect,
  onToggleChinaAutoCorrect,
  selectedPin,
  nudgeStepMeters,
  onChangeNudgeStep,
  onNudge,
  onTeleport,
  onOpenFavoriteModal,
  onCopyCoord,
  isDispatching,
}) => {
  const gcjPin = selectedPin ? convertCoordinate(selectedPin, "wgs84", "gcj02") : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: 10 }}>
      <div className="sidebar-scroll">
        <div className="inner-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 5 }}>
              <LocateFixed size={13} /> 目标坐标
            </span>
          </div>

          <div className="segmented">
            {(["wgs84", "gcj02", "bd09"] as CoordinateSystem[]).map((sys) => (
              <button
                key={sys}
                className={`segmented-item ${coordSystem === sys ? "active" : ""}`}
                onClick={() => onChangeCoordSystem(sys)}
              >
                {sys.toUpperCase()}
              </button>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--text-secondary)", marginBottom: 3 }}>纬度 Latitude</div>
              <input
                className="field-input mono"
                value={latInput}
                onChange={(e) => onChangeLatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onPreviewManualCoord()}
              />
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--text-secondary)", marginBottom: 3 }}>经度 Longitude</div>
              <input
                className="field-input mono"
                value={lonInput}
                onChange={(e) => onChangeLonInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onPreviewManualCoord()}
              />
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <button className="btn btn-subtle" style={{ fontSize: 11.5 }} onClick={onPreviewManualCoord}>
              跳至地图预览
            </button>
            {selectedPin && (
              <button
                className="btn btn-subtle"
                style={{ fontSize: 11, padding: "4px 8px" }}
                onClick={() => onCopyCoord(selectedPin, coordSystem)}
              >
                <Copy size={11} /> 复制
              </button>
            )}
          </div>

          <div style={{ height: 1, background: "var(--inner-card-border)" }} />

          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 8 }}>
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 500 }}>中国地图自动纠偏 (GCJ-02 ⇄ WGS-84)</div>
              <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>点击高德地图所见即所得，消除 500m 偏移</div>
            </div>
            <input
              type="checkbox"
              checked={chinaAutoCorrect}
              onChange={(e) => onToggleChinaAutoCorrect(e.target.checked)}
              style={{ accentColor: "var(--accent-primary)", width: 15, height: 15 }}
            />
          </label>

          {selectedPin && gcjPin && (
            <div
              className="mono"
              style={{
                fontSize: 10.5,
                background: "var(--inner-card-bg)",
                borderRadius: 8,
                padding: "7px 9px",
                display: "flex",
                flexDirection: "column",
                gap: 3,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-secondary)" }}>GPS (WGS-84)</span>
                <span>{selectedPin.latitude.toFixed(6)}, {selectedPin.longitude.toFixed(6)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-secondary)" }}>国内 (GCJ-02)</span>
                <span>{gcjPin.latitude.toFixed(6)}, {gcjPin.longitude.toFixed(6)}</span>
              </div>
            </div>
          )}
        </div>

        {/* 8-Way D-Pad Nudge Joystick */}
        <div className="inner-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>微调摇杆</span>
            <div style={{ display: "flex", gap: 4 }}>
              {STEP_OPTIONS.map((step) => (
                <button
                  key={step}
                  className="btn mono"
                  onClick={() => onChangeNudgeStep(step)}
                  style={{
                    fontSize: 10,
                    padding: "3px 7px",
                    borderRadius: 999,
                    background: nudgeStepMeters === step ? "rgba(10, 122, 255, 0.18)" : "var(--inner-card-bg)",
                    color: nudgeStepMeters === step ? "var(--accent-text)" : "var(--text-secondary)",
                    fontWeight: 600,
                  }}
                >
                  {step}m
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "center", padding: "6px 0" }}>
            <div
              style={{
                position: "relative",
                width: 136,
                height: 136,
                borderRadius: "50%",
                background: "var(--inner-card-bg)",
                border: "1px solid var(--inner-card-border)",
              }}
            >
              {DPAD_BUTTONS.map((b) => {
                const sz = b.primary ? 28 : 22;
                return (
                  <button
                    key={b.bearing}
                    className="btn"
                    onClick={() => onNudge(b.bearing)}
                    title={`向 ${b.bearing}° 移动 ${nudgeStepMeters} 米`}
                    style={{
                      position: "absolute",
                      left: `calc(50% + ${b.x}px - ${sz / 2}px)`,
                      top: `calc(50% + ${b.y}px - ${sz / 2}px)`,
                      width: sz,
                      height: sz,
                      borderRadius: "50%",
                      fontSize: b.primary ? 13 : 10,
                      fontWeight: 600,
                      background: b.primary ? "rgba(128,138,155,0.16)" : "rgba(128,138,155,0.08)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {b.label}
                  </button>
                );
              })}
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: 34,
                  height: 34,
                  transform: "translate(-50%, -50%)",
                  borderRadius: "50%",
                  background: "rgba(10, 122, 255, 0.14)",
                  border: "1px solid rgba(10, 122, 255, 0.4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: "var(--accent-text)",
                }}
              >
                N
              </div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 10.5, color: "var(--text-secondary)", padding: "0 4px" }}>
          提示：左键选点、右键快速传送 / 加途经点，定点模式支持方向键或 WASD 微调。
        </div>
      </div>

      {/* Pinned Bottom Primary CTA */}
      <div style={{ borderTop: "1px solid var(--inner-card-border)", paddingTop: 10, display: "flex", gap: 8 }}>
        <button
          className="btn btn-primary"
          style={{ flex: 1 }}
          disabled={!selectedPin || isDispatching}
          onClick={onTeleport}
        >
          <Navigation size={14} />
          {isDispatching ? "正在定位..." : "立即虚拟定位"}
        </button>
        <button
          className="btn btn-subtle"
          style={{ width: 40, padding: 0 }}
          disabled={!selectedPin}
          onClick={onOpenFavoriteModal}
          title="收藏此坐标"
          aria-label="收藏此坐标"
        >
          <Star size={15} color="#eab308" fill="#eab308" />
        </button>
      </div>
    </div>
  );
};
