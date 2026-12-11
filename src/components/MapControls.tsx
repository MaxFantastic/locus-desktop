import React, { useState } from "react";
import { Check, Crosshair, Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { MapLayerId } from "../lib/types";

interface MapControlsProps {
  mapLayer: MapLayerId;
  onChangeLayer: (layer: MapLayerId) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitRouteOrPin: () => void;
  followBeacon: boolean;
  onToggleFollowBeacon: () => void;
}

const LAYERS: { id: MapLayerId; label: string }[] = [
  { id: "amap_standard", label: "高德标准地图" },
  { id: "amap_satellite", label: "高德卫星影像" },
  { id: "osm_standard", label: "OpenStreetMap" },
];

export const MapControls: React.FC<MapControlsProps> = ({
  mapLayer,
  onChangeLayer,
  onZoomIn,
  onZoomOut,
  onFitRouteOrPin,
  followBeacon,
  onToggleFollowBeacon,
}) => {
  const [openLayerMenu, setOpenLayerMenu] = useState(false);

  return (
    <div style={{ position: "relative" }}>
      {openLayerMenu && (
        <div
          className="glass-surface"
          style={{
            position: "absolute",
            right: 48,
            top: 0,
            width: 158,
            borderRadius: 12,
            padding: 6,
            display: "flex",
            flexDirection: "column",
            gap: 3,
            zIndex: 50,
          }}
        >
          <div style={{ fontSize: 10.5, fontWeight: 600, color: "var(--text-secondary)", padding: "2px 8px" }}>
            地图图层
          </div>
          {LAYERS.map((layer) => {
            const active = mapLayer === layer.id;
            return (
              <button
                key={layer.id}
                className="btn"
                onClick={() => {
                  onChangeLayer(layer.id);
                  setOpenLayerMenu(false);
                }}
                style={{
                  justifyContent: "space-between",
                  padding: "6px 8px",
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: active ? 600 : 400,
                  background: active ? "rgba(10, 122, 255, 0.14)" : "transparent",
                  color: active ? "var(--accent-text)" : "var(--text-primary)",
                }}
              >
                <span>{layer.label}</span>
                {active && <Check size={12} />}
              </button>
            );
          })}
        </div>
      )}

      <div
        className="glass-surface"
        style={{
          width: 40,
          borderRadius: 14,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          overflow: "hidden",
        }}
      >
        <button
          className="btn"
          style={{ width: 40, height: 36, background: "transparent", color: "var(--text-primary)" }}
          onClick={() => setOpenLayerMenu((v) => !v)}
          title="切换地图图层"
          aria-label="切换地图图层"
        >
          <Layers size={15} />
        </button>
        <div style={{ width: 22, height: 1, background: "var(--inner-card-border)" }} />
        <button
          className="btn"
          style={{ width: 40, height: 34, background: "transparent", color: "var(--text-primary)" }}
          onClick={onZoomIn}
          title="放大地图"
          aria-label="放大地图"
        >
          <Plus size={15} />
        </button>
        <div style={{ width: 22, height: 1, background: "var(--inner-card-border)" }} />
        <button
          className="btn"
          style={{ width: 40, height: 34, background: "transparent", color: "var(--text-primary)" }}
          onClick={onZoomOut}
          title="缩小地图"
          aria-label="缩小地图"
        >
          <Minus size={15} />
        </button>
        <div style={{ width: 22, height: 1, background: "var(--inner-card-border)" }} />
        <button
          className="btn"
          style={{ width: 40, height: 36, background: "transparent", color: "var(--text-primary)" }}
          onClick={onFitRouteOrPin}
          title="居中显示标点或轨迹"
          aria-label="居中显示标点或轨迹"
        >
          <Crosshair size={15} />
        </button>
        <div style={{ width: 22, height: 1, background: "var(--inner-card-border)" }} />
        <button
          className="btn"
          style={{
            width: 40,
            height: 36,
            background: followBeacon ? "rgba(10, 122, 255, 0.14)" : "transparent",
            color: followBeacon ? "var(--accent-text)" : "var(--text-primary)",
          }}
          onClick={onToggleFollowBeacon}
          title={followBeacon ? "视角自动跟随中（点击关闭）" : "开启视角自动跟随定位点"}
          aria-label={followBeacon ? "视角自动跟随中（点击关闭）" : "开启视角自动跟随定位点"}
        >
          <LocateFixed size={15} />
        </button>
      </div>
    </div>
  );
};
