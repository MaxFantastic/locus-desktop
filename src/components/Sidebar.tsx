import React from "react";
import { Bookmark, MapPin, PanelLeftClose, Route, Search, X } from "lucide-react";
import { ControlMode, SearchResultItem } from "../lib/types";

interface SidebarProps {
  activeMode: ControlMode;
  onChangeMode: (mode: ControlMode) => void;
  isSimulating: boolean;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  onSubmitSearch: () => void;
  searchResults: SearchResultItem[];
  isSearching: boolean;
  onSelectSearchResult: (item: SearchResultItem) => void;
  onClearSearch: () => void;
  onCollapse: () => void;
  children: React.ReactNode;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeMode,
  onChangeMode,
  isSimulating,
  searchQuery,
  onChangeSearchQuery,
  onSubmitSearch,
  searchResults,
  isSearching,
  onSelectSearchResult,
  onClearSearch,
  onCollapse,
  children,
}) => {
  return (
    <aside className="sidebar-shell">
      {/* Brand Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: 7,
            background: "var(--accent-primary)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#fff",
            flexShrink: 0,
          }}
        >
          <MapPin size={14} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.1 }}>Locus</div>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>跨平台 iPhone 虚拟定位控制台</div>
        </div>
        {isSimulating && (
          <span
            style={{
              fontSize: 10,
              fontWeight: 600,
              padding: "3px 8px",
              borderRadius: 999,
              background: "rgba(41, 184, 112, 0.14)",
              color: "var(--accent-green-text)",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--accent-green)" }} />
            定位中
          </span>
        )}
        <button
          className="btn btn-subtle"
          style={{ width: 28, height: 28, borderRadius: "50%", padding: 0 }}
          onClick={onCollapse}
          title="收起控制台"
          aria-label="收起控制台"
        >
          <PanelLeftClose size={14} />
        </button>
      </div>

      {/* Search Box */}
      <div style={{ position: "relative" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            padding: "6px 10px",
            borderRadius: 10,
            background: "var(--inner-card-bg)",
            border: "1px solid var(--inner-card-border)",
          }}
        >
          <Search size={13} color="var(--text-secondary)" />
          <input
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSubmitSearch()}
            placeholder="搜索地点，或粘贴 31.304, 120.631"
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              color: "var(--text-primary)",
              fontSize: 12,
              outline: "none",
            }}
          />
          {isSearching ? (
            <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>搜索中</span>
          ) : searchQuery ? (
            <button className="btn" style={{ padding: 2, background: "transparent", color: "var(--text-secondary)" }} onClick={onClearSearch}>
              <X size={13} />
            </button>
          ) : null}
        </div>

        {searchResults.length > 0 && (
          <div
            className="glass-surface"
            style={{
              position: "absolute",
              top: "calc(100% + 5px)",
              left: 0,
              right: 0,
              borderRadius: 11,
              padding: 4,
              zIndex: 80,
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            {searchResults.map((item, idx) => (
              <button
                key={`${item.latitude}-${item.longitude}-${idx}`}
                className="btn"
                onClick={() => onSelectSearchResult(item)}
                style={{
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 1,
                  padding: "6px 8px",
                  borderRadius: 7,
                  background: "transparent",
                  color: "var(--text-primary)",
                  textAlign: "left",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.title}</span>
                  {item.source && (
                    <span
                      style={{
                        fontSize: 9.5,
                        padding: "1px 5px",
                        borderRadius: 999,
                        background: "var(--inner-card-bg)",
                        color: "var(--text-secondary)",
                        flexShrink: 0,
                      }}
                    >
                      {item.source === "amap" ? "高德" : item.source === "arcgis" ? "ArcGIS" : "OSM"}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 10, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>
                  {item.subtitle}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="segmented">
        <button className={`segmented-item ${activeMode === "pin" ? "active" : ""}`} onClick={() => onChangeMode("pin")}>
          <MapPin size={12} /> 定点
        </button>
        <button className={`segmented-item ${activeMode === "route" ? "active" : ""}`} onClick={() => onChangeMode("route")}>
          <Route size={12} /> 轨迹
        </button>
        <button className={`segmented-item ${activeMode === "library" ? "active" : ""}`} onClick={() => onChangeMode("library")}>
          <Bookmark size={12} /> 路线库
        </button>
      </div>

      {children}
    </aside>
  );
};
