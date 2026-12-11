import React from "react";
import { Pause, Play, Repeat, Square } from "lucide-react";
import { LoopMode, PlaybackState } from "../lib/types";
import { formatDistance, formatDuration } from "../lib/geo";

interface PlaybackDockProps {
  playbackState: PlaybackState;
  waypointCount: number;
  progress: number;
  traveledDistance: number;
  singleLapDistance: number;
  totalTraveledOverall: number;
  totalPlannedDistance: number;
  hasFiniteMultiLoop: boolean;
  remainingDuration: number;
  effectiveSpeedMps: number;
  speedMps: number;
  loopMode: LoopMode;
  loopCount: number;
  completedLoops: number;
  onTogglePlayPause: () => void;
  onStop: () => void;
  onSeek: (progress: number) => void;
  onCycleLoopMode: () => void;
}

export const PlaybackDock: React.FC<PlaybackDockProps> = ({
  playbackState,
  waypointCount,
  progress,
  traveledDistance,
  singleLapDistance,
  totalTraveledOverall,
  totalPlannedDistance,
  hasFiniteMultiLoop,
  remainingDuration,
  effectiveSpeedMps,
  speedMps,
  loopMode,
  loopCount,
  completedLoops,
  onTogglePlayPause,
  onStop,
  onSeek,
  onCycleLoopMode,
}) => {
  const statusLabel = (() => {
    if (playbackState === "idle") return `就绪 · ${waypointCount} 个途经点`;
    if (playbackState === "paused") return "已暂停";
    if (loopMode !== "once") {
      const lap = completedLoops + 1;
      return loopCount > 0 ? `模拟中 · 第 ${lap}/${loopCount} 圈` : `模拟中 · 第 ${lap} 圈`;
    }
    return "轨迹模拟中";
  })();

  const loopBadge =
    loopMode === "once"
      ? "单次"
      : `${loopMode === "pingPong" ? "往返" : "循环"}·${loopCount === 0 ? "∞" : `${loopCount}次`}`;

  return (
    <div
      className="glass-surface"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "10px 14px",
        borderRadius: 999,
        minWidth: 360,
        maxWidth: 560,
        width: "100%",
      }}
    >
      <button
        className="btn"
        onClick={onTogglePlayPause}
        style={{
          width: 36,
          height: 36,
          borderRadius: "50%",
          background: "var(--accent-primary)",
          color: "#fff",
          flexShrink: 0,
        }}
        title={playbackState === "playing" ? "暂停模拟 (空格)" : "开始/继续轨迹模拟 (空格)"}
        aria-label={playbackState === "playing" ? "暂停模拟 (空格)" : "开始/继续轨迹模拟 (空格)"}
      >
        {playbackState === "playing" ? <Pause size={15} fill="#fff" /> : <Play size={15} fill="#fff" />}
      </button>

      <button
        className="btn btn-subtle"
        style={{ width: 28, height: 28, borderRadius: "50%", padding: 0, flexShrink: 0 }}
        disabled={playbackState === "idle"}
        onClick={onStop}
        title="停止模拟并重置进度"
        aria-label="停止模拟并重置进度"
      >
        <Square size={11} fill="currentColor" />
      </button>

      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 10.5, gap: 8 }}>
          <span style={{ fontWeight: 600, color: playbackState === "playing" ? "var(--accent-text)" : "var(--text-secondary)", whiteSpace: "nowrap" }}>
            {statusLabel}
          </span>
          <span className="mono" style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
            {hasFiniteMultiLoop
              ? `${formatDistance(totalTraveledOverall)} / ${formatDistance(totalPlannedDistance)}`
              : `${formatDistance(traveledDistance)} / ${formatDistance(singleLapDistance)}`}
            {` · 剩余 ${formatDuration(remainingDuration)}`}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.002}
          value={progress}
          onChange={(e) => onSeek(Number(e.target.value))}
          style={{ width: "100%", accentColor: "var(--accent-primary)" }}
        />
      </div>

      <div style={{ width: 1, height: 28, background: "var(--inner-card-border)" }} />

      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flexShrink: 0 }}>
        <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--accent-text)" }}>
          {(playbackState === "playing" ? effectiveSpeedMps : speedMps).toFixed(1)} m/s
        </span>
        <button
          className="btn btn-subtle"
          style={{ borderRadius: 999, padding: "2px 7px", fontSize: 10 }}
          onClick={onCycleLoopMode}
        >
          <Repeat size={10} /> {loopBadge}
        </button>
      </div>
    </div>
  );
};
