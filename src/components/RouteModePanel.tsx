import React from "react";
import {
  ArrowUpDown,
  Bookmark,
  Car,
  Footprints,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  Route,
  Square,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { CoordinatePoint, LoopMode, PlaybackState, RoutingMode, SPEED_PRESETS } from "../lib/types";
import { formatDistance, formatDuration } from "../lib/geo";

interface RouteModePanelProps {
  routingMode: RoutingMode;
  onChangeRoutingMode: (mode: RoutingMode) => void;
  isResolvingRoute: boolean;
  closeLoop: boolean;
  onToggleCloseLoop: (val: boolean) => void;
  speedMps: number;
  onChangeSpeedMps: (val: number) => void;
  loopMode: LoopMode;
  onChangeLoopMode: (mode: LoopMode) => void;
  loopCount: number;
  onChangeLoopCount: (count: number) => void;
  naturalJitter: boolean;
  onToggleNaturalJitter: (val: boolean) => void;
  waypoints: CoordinatePoint[];
  singleLapDistance: number;
  totalPlannedDistance: number;
  hasFiniteMultiLoop: boolean;
  estimatedTotalDuration: number;
  canUndo: boolean;
  playbackState: PlaybackState;
  onCenterWaypoint: (pt: CoordinatePoint) => void;
  onRemoveWaypoint: (id: string) => void;
  onReverseWaypoints: () => void;
  onUndoWaypoints: () => void;
  onClearWaypoints: () => void;
  onStartPlayback: () => void;
  onTogglePlayPause: () => void;
  onStopPlayback: () => void;
  onOpenSaveRouteModal: () => void;
}

export const RouteModePanel: React.FC<RouteModePanelProps> = ({
  routingMode,
  onChangeRoutingMode,
  isResolvingRoute,
  closeLoop,
  onToggleCloseLoop,
  speedMps,
  onChangeSpeedMps,
  loopMode,
  onChangeLoopMode,
  loopCount,
  onChangeLoopCount,
  naturalJitter,
  onToggleNaturalJitter,
  waypoints,
  singleLapDistance,
  totalPlannedDistance,
  hasFiniteMultiLoop,
  estimatedTotalDuration,
  canUndo,
  playbackState,
  onCenterWaypoint,
  onRemoveWaypoint,
  onReverseWaypoints,
  onUndoWaypoints,
  onClearWaypoints,
  onStartPlayback,
  onTogglePlayPause,
  onStopPlayback,
  onOpenSaveRouteModal,
}) => {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: 10 }}>
      <div className="sidebar-scroll">
        {/* Routing & Auto-Close */}
        <div className="inner-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>路径规划</span>
            {isResolvingRoute && <span style={{ fontSize: 10.5, color: "var(--accent-text)" }}>贴路规划中...</span>}
          </div>

          <div className="segmented">
            <button className={`segmented-item ${routingMode === "direct" ? "active" : ""}`} onClick={() => onChangeRoutingMode("direct")}>
              <Route size={12} /> 直线
            </button>
            <button className={`segmented-item ${routingMode === "walking" ? "active" : ""}`} onClick={() => onChangeRoutingMode("walking")}>
              <Footprints size={12} /> 步行贴路
            </button>
            <button className={`segmented-item ${routingMode === "automobile" ? "active" : ""}`} onClick={() => onChangeRoutingMode("automobile")}>
              <Car size={12} /> 驾车贴路
            </button>
          </div>

          <div style={{ height: 1, background: "var(--inner-card-border)" }} />

          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 8 }}>
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 500 }}>自动闭合路线</div>
              <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>末点自动连回起点形成闭环轨迹</div>
            </div>
            <input
              type="checkbox"
              checked={closeLoop}
              onChange={(e) => onToggleCloseLoop(e.target.checked)}
              style={{ accentColor: "var(--accent-primary)", width: 15, height: 15 }}
            />
          </label>
        </div>

        {/* Speed & Loop Controls */}
        <div className="inner-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>移动速度</span>
            <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: "var(--accent-text)" }}>
              {speedMps.toFixed(1)} m/s · {(speedMps * 3.6).toFixed(1)} km/h
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5 }}>
            {SPEED_PRESETS.map((preset) => {
              const selected = Math.abs(speedMps - preset.speedMps) < 0.15;
              return (
                <button
                  key={preset.id}
                  className="btn"
                  onClick={() => onChangeSpeedMps(preset.speedMps)}
                  style={{
                    padding: "6px 4px",
                    borderRadius: 8,
                    fontSize: 10.5,
                    fontWeight: selected ? 600 : 500,
                    background: selected ? "rgba(10, 122, 255, 0.16)" : "var(--inner-card-bg)",
                    border: selected ? "1px solid rgba(10, 122, 255, 0.5)" : "1px solid transparent",
                    color: selected ? "var(--accent-text)" : "var(--text-primary)",
                  }}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          <input
            type="range"
            min={0.5}
            max={50}
            step={0.1}
            value={speedMps}
            onChange={(e) => onChangeSpeedMps(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent-primary)" }}
          />

          <div style={{ height: 1, background: "var(--inner-card-border)" }} />

          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--text-secondary)" }}>循环模式</span>
            <div className="segmented">
              <button className={`segmented-item ${loopMode === "once" ? "active" : ""}`} onClick={() => onChangeLoopMode("once")}>
                单次
              </button>
              <button className={`segmented-item ${loopMode === "loop" ? "active" : ""}`} onClick={() => onChangeLoopMode("loop")}>
                循环
              </button>
              <button className={`segmented-item ${loopMode === "pingPong" ? "active" : ""}`} onClick={() => onChangeLoopMode("pingPong")}>
                往返
              </button>
            </div>

            {loopMode !== "once" && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  background: "var(--inner-card-bg)",
                  borderRadius: 9,
                  padding: "6px 8px",
                }}
              >
                <span style={{ fontSize: 11.5, color: "var(--text-secondary)", fontWeight: 500 }}>
                  {loopMode === "pingPong" ? "往返次数" : "循环次数"}
                </span>
                <div style={{ flex: 1 }} />
                <button
                  className="btn"
                  onClick={() => onChangeLoopCount(loopCount === 0 ? 3 : 0)}
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    padding: "4px 8px",
                    borderRadius: 999,
                    background: loopCount === 0 ? "rgba(10, 122, 255, 0.16)" : "var(--inner-card-bg)",
                    color: loopCount === 0 ? "var(--accent-text)" : "var(--text-secondary)",
                  }}
                >
                  无限
                </button>
                <button
                  className="btn btn-subtle"
                  style={{ width: 24, height: 24, padding: 0 }}
                  aria-label="减少循环次数"
                  onClick={() => onChangeLoopCount(Math.max(0, loopCount - 1))}
                >
                  <Minus size={11} />
                </button>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={loopCount}
                  aria-label="循环次数"
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    onChangeLoopCount(Number.isFinite(n) ? Math.min(999, Math.max(0, Math.round(n))) : 0);
                  }}
                  className="field-input mono"
                  style={{ width: 48, textAlign: "center", padding: "3px 4px" }}
                />
                <button
                  className="btn btn-subtle"
                  style={{ width: 24, height: 24, padding: 0 }}
                  aria-label="增加循环次数"
                  onClick={() => onChangeLoopCount(Math.min(999, loopCount + 1))}
                >
                  <Plus size={11} />
                </button>
                <span style={{ fontSize: 11, color: "var(--text-secondary)", width: 14 }}>{loopCount === 0 ? "∞" : "次"}</span>
              </div>
            )}
          </div>

          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 8 }}>
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 500 }}>拟真步频与微漂移</div>
              <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>±10% 速度起伏与 ±1.2m GPS 自然波动</div>
            </div>
            <input
              type="checkbox"
              checked={naturalJitter}
              onChange={(e) => onToggleNaturalJitter(e.target.checked)}
              style={{ accentColor: "var(--accent-primary)", width: 15, height: 15 }}
            />
          </label>
        </div>

        {/* Waypoints List */}
        <div className="inner-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>途经点 ({waypoints.length})</span>
            {waypoints.length >= 2 && (
              <span
                className="mono"
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  color: hasFiniteMultiLoop ? "var(--accent-text)" : "var(--text-secondary)",
                }}
              >
                {hasFiniteMultiLoop
                  ? `总 ${formatDistance(totalPlannedDistance)} · ${formatDuration(estimatedTotalDuration)}`
                  : `${formatDistance(singleLapDistance)} · ${formatDuration(estimatedTotalDuration)}`}
              </span>
            )}
          </div>

          {waypoints.length >= 2 && hasFiniteMultiLoop && (
            <div className="mono" style={{ textAlign: "right", fontSize: 10, color: "var(--text-secondary)" }}>
              {loopMode === "pingPong"
                ? `单程 ${formatDistance(singleLapDistance)} × 2 × ${loopCount} 次往返`
                : `单圈 ${formatDistance(singleLapDistance)} × ${loopCount} 圈`}
            </div>
          )}

          {waypoints.length === 0 ? (
            <div style={{ textAlign: "center", padding: "14px 6px", color: "var(--text-secondary)" }}>
              <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-primary)" }}>在地图上依次点击即可绘制轨迹</div>
              <div style={{ fontSize: 10.5, marginTop: 3 }}>支持直接拖拽地图上的编号点微调位置</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {waypoints.map((pt, idx) => {
                const badgeColor = idx === 0 ? "#29b870" : idx === waypoints.length - 1 ? "#e6474d" : "#0a7aff";
                return (
                  <div
                    key={pt.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "5px 8px",
                      borderRadius: 8,
                      background: "var(--inner-card-bg)",
                    }}
                  >
                    <span
                      className="mono"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        background: badgeColor,
                        color: "#fff",
                        fontSize: 10,
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div
                      style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                      onClick={() => onCenterWaypoint(pt)}
                      title="点击居中显示该点"
                    >
                      {pt.name && <div style={{ fontSize: 11, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pt.name}</div>}
                      <div className="mono" style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                        {pt.latitude.toFixed(5)}, {pt.longitude.toFixed(5)}
                      </div>
                    </div>
                    <button
                      className="btn"
                      style={{ padding: 4, background: "transparent", color: "var(--text-secondary)" }}
                      onClick={() => onRemoveWaypoint(pt.id)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}

              {closeLoop && waypoints.length >= 2 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "5px 8px",
                    borderRadius: 8,
                    background: "rgba(41, 184, 112, 0.12)",
                    color: "var(--accent-green-text)",
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  <Repeat size={12} /> 已自动闭合回到起点 #1
                </div>
              )}
            </div>
          )}

          <div style={{ height: 1, background: "var(--inner-card-border)" }} />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            <button
              className="btn btn-subtle"
              onClick={() => onToggleCloseLoop(!closeLoop)}
              style={{
                fontSize: 11,
                padding: "6px 4px",
                background: closeLoop ? "rgba(41, 184, 112, 0.16)" : undefined,
                color: closeLoop ? "var(--accent-green-text)" : undefined,
                borderColor: closeLoop ? "rgba(41, 184, 112, 0.45)" : undefined,
              }}
            >
              <Repeat size={11} /> 闭合
            </button>
            <button className="btn btn-subtle" style={{ fontSize: 11, padding: "6px 4px" }} disabled={waypoints.length < 2} onClick={onReverseWaypoints}>
              <ArrowUpDown size={11} /> 反转
            </button>
            <button className="btn btn-subtle" style={{ fontSize: 11, padding: "6px 4px" }} disabled={!canUndo} onClick={onUndoWaypoints}>
              <Undo2 size={11} /> 撤销
            </button>
            <button
              className="btn btn-subtle"
              style={{ fontSize: 11, padding: "6px 4px", color: waypoints.length ? "var(--accent-red-text)" : undefined }}
              disabled={waypoints.length === 0}
              onClick={onClearWaypoints}
            >
              <Trash2 size={11} /> 清空
            </button>
          </div>
        </div>
      </div>

      {/* Pinned Bottom Primary CTA */}
      <div style={{ borderTop: "1px solid var(--inner-card-border)", paddingTop: 10, display: "flex", gap: 8 }}>
        {playbackState === "idle" ? (
          <button className="btn btn-primary" style={{ flex: 1 }} disabled={waypoints.length < 2} onClick={onStartPlayback}>
            <Play size={14} fill="#ffffff" />
            {waypoints.length < 2 ? "请先添加至少 2 个点" : "开始轨迹模拟"}
          </button>
        ) : (
          <>
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={onTogglePlayPause}>
              {playbackState === "playing" ? <Pause size={14} fill="#ffffff" /> : <Play size={14} fill="#ffffff" />}
              {playbackState === "playing" ? "暂停模拟" : "继续模拟"}
            </button>
            <button
              className="btn btn-danger"
              style={{ width: 40, borderRadius: 10, padding: 0 }}
              onClick={onStopPlayback}
              title="停止模拟并重置进度"
              aria-label="停止模拟并重置进度"
            >
              <Square size={13} fill="#ffffff" />
            </button>
          </>
        )}
        <button
          className="btn btn-subtle"
          style={{ width: 40, padding: 0, color: waypoints.length >= 2 ? "var(--accent-text)" : undefined }}
          disabled={waypoints.length < 2}
          onClick={onOpenSaveRouteModal}
          title="保存当前路线"
          aria-label="保存当前路线"
        >
          <Bookmark size={15} />
        </button>
      </div>
    </div>
  );
};
