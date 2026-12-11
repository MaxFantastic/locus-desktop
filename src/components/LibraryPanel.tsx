import React, { useState } from "react";
import { Download, FileUp, MapPin, Play, Trash2 } from "lucide-react";
import { SavedPin, SavedRoute } from "../lib/types";
import { formatDistance, singleLapDistanceForRoute, totalPlannedDistance } from "../lib/geo";

interface LibraryPanelProps {
  routes: SavedRoute[];
  pins: SavedPin[];
  applyGCJOnImport: boolean;
  onToggleApplyGCJOnImport: (val: boolean) => void;
  onImportFiles: (files: FileList) => void;
  onExportAllJSON: () => void;
  onLoadRoute: (route: SavedRoute, autoPlay: boolean) => void;
  onExportRouteGPX: (route: SavedRoute) => void;
  onDuplicateRoute: (route: SavedRoute) => void;
  onDeleteRoute: (id: string) => void;
  onTeleportPin: (pin: SavedPin) => void;
  onDeletePin: (id: string) => void;
}

export const LibraryPanel: React.FC<LibraryPanelProps> = ({
  routes,
  pins,
  applyGCJOnImport,
  onToggleApplyGCJOnImport,
  onImportFiles,
  onExportAllJSON,
  onLoadRoute,
  onExportRouteGPX,
  onDuplicateRoute,
  onDeleteRoute,
  onTeleportPin,
  onDeletePin,
}) => {
  const [subTab, setSubTab] = useState<"routes" | "pins">("routes");
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: 10 }}>
      <div className="segmented">
        <button className={`segmented-item ${subTab === "routes" ? "active" : ""}`} onClick={() => setSubTab("routes")}>
          已存路线 ({routes.length})
        </button>
        <button className={`segmented-item ${subTab === "pins" ? "active" : ""}`} onClick={() => setSubTab("pins")}>
          收藏地点 ({pins.length})
        </button>
      </div>

      <div className="sidebar-scroll">
        {subTab === "routes" ? (
          <>
            <div className="inner-card" style={{ padding: 10 }}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".gpx,.xml,.json"
                style={{ display: "none" }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="btn"
                  style={{
                    flex: 1,
                    padding: "7px 10px",
                    borderRadius: 8,
                    fontSize: 11.5,
                    fontWeight: 600,
                    background: "rgba(10, 122, 255, 0.14)",
                    color: "var(--accent-text)",
                  }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp size={13} /> 导入 GPX / JSON
                </button>
                <button className="btn btn-subtle" style={{ fontSize: 11.5 }} disabled={routes.length === 0} onClick={onExportAllJSON}>
                  <Download size={13} /> 备份 JSON
                </button>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, color: "var(--text-secondary)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={applyGCJOnImport}
                  onChange={(e) => onToggleApplyGCJOnImport(e.target.checked)}
                  style={{ accentColor: "var(--accent-primary)" }}
                />
                导入国内 GPX 时自动做 GCJ-02 → WGS-84 纠偏
              </label>
            </div>

            {routes.length === 0 ? (
              <div className="inner-card" style={{ textAlign: "center", padding: "24px 14px", color: "var(--text-secondary)" }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>暂无已保存的路线</div>
                <div style={{ fontSize: 11, marginTop: 4 }}>切换到「轨迹」标签绘制途经点后点击保存，或直接导入 GPX / JSON 文件。</div>
              </div>
            ) : (
              routes.map((route) => {
                const lapDist = singleLapDistanceForRoute(route);
                const hasMultiLoop = route.loopMode !== "once" && route.loopCount > 0;
                const totalDist = totalPlannedDistance(lapDist, route.loopMode, route.loopCount);
                const loopLabel =
                  route.loopMode === "once"
                    ? null
                    : route.loopCount === 0
                      ? `${route.loopMode === "pingPong" ? "往返" : "循环"} · 无限`
                      : `${route.loopMode === "pingPong" ? "往返" : "循环"} ${route.loopCount} 次`;

                return (
                  <div key={route.id} className="inner-card" style={{ gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {route.name}
                        </div>
                        {route.notes && <div style={{ fontSize: 10.5, color: "var(--text-secondary)", marginTop: 2 }}>{route.notes}</div>}
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button className="btn btn-subtle" style={{ fontSize: 10.5, padding: "3px 7px" }} onClick={() => onExportRouteGPX(route)} title="导出 GPX">
                          GPX
                        </button>
                        <button className="btn btn-subtle" style={{ fontSize: 10.5, padding: "3px 7px" }} onClick={() => onDuplicateRoute(route)} title="复制路线">
                          副本
                        </button>
                        <button className="btn btn-subtle" style={{ padding: "4px 6px", color: "var(--accent-red-text)" }} onClick={() => onDeleteRoute(route.id)} title="删除路线" aria-label="删除路线">
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {/* Clean Multi-Row Non-Wrapping Metadata Pills */}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {hasMultiLoop ? (
                        <>
                          <span className="pill-badge mono highlight">总 {formatDistance(totalDist)}</span>
                          <span className="pill-badge mono">单圈 {formatDistance(lapDist)}</span>
                        </>
                      ) : route.loopMode !== "once" ? (
                        <span className="pill-badge mono">
                          {formatDistance(lapDist)}/{route.loopMode === "pingPong" ? "往返" : "圈"}
                        </span>
                      ) : (
                        <span className="pill-badge mono">{formatDistance(lapDist)}</span>
                      )}
                      <span className="pill-badge mono">{route.speedMps.toFixed(1)} m/s</span>
                      <span className="pill-badge mono">{route.waypoints.length} 点</span>
                      {route.closeLoop && <span className="pill-badge">闭环</span>}
                      {loopLabel && <span className="pill-badge">{loopLabel}</span>}
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <button className="btn btn-subtle" style={{ fontSize: 11.5 }} onClick={() => onLoadRoute(route, false)}>
                        载入路线
                      </button>
                      <button className="btn btn-primary" style={{ fontSize: 11.5, padding: "6px 10px" }} onClick={() => onLoadRoute(route, true)}>
                        <Play size={11} fill="#fff" /> 立即执行
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </>
        ) : pins.length === 0 ? (
          <div className="inner-card" style={{ textAlign: "center", padding: "20px", color: "var(--text-secondary)", fontSize: 12 }}>
            暂无收藏地点
          </div>
        ) : (
          pins.map((pin) => (
            <div key={pin.id} className="inner-card" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <MapPin size={18} color="var(--accent-text)" style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pin.name}</div>
                {pin.subtitle && <div style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>{pin.subtitle}</div>}
                <div className="mono" style={{ fontSize: 10, color: "var(--text-secondary)" }}>
                  {pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)}
                </div>
              </div>
              <button className="btn btn-primary" style={{ borderRadius: 999, fontSize: 11, padding: "5px 11px" }} onClick={() => onTeleportPin(pin)}>
                定位
              </button>
              <button className="btn" style={{ padding: 5, background: "transparent", color: "var(--text-secondary)" }} onClick={() => onDeletePin(pin.id)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
