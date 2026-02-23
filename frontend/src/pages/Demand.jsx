// src/pages/Demand.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const API_BASE = "http://127.0.0.1:8000/api";

// ----- shared helpers -----
function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function toNum(x, fallback = null) {
  const n = Number(x);
  return Number.isFinite(n) ? n : fallback;
}

function formatShortDate(d) {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ----- demand logic -----
function buildGridHotspots(devices, opts = {}) {
  const { cellLat = 0.004, cellLng = 0.006, topK = 12, minCount = 6 } = opts;

  const grid = new Map();
  for (const d of devices) {
    const lat = toNum(d.lat);
    const lng = toNum(d.lng);
    if (lat == null || lng == null) continue;

    const gx = Math.floor(lng / cellLng);
    const gy = Math.floor(lat / cellLat);
    const key = `${gx}:${gy}`;

    if (!grid.has(key)) grid.set(key, { sumLat: 0, sumLng: 0, count: 0 });
    const g = grid.get(key);
    g.sumLat += lat;
    g.sumLng += lng;
    g.count += 1;
  }

  const cells = Array.from(grid.entries()).map(([key, g]) => {
    const lat = g.sumLat / Math.max(1, g.count);
    const lng = g.sumLng / Math.max(1, g.count);
    return { id: key, lat, lng, count: g.count };
  });

  cells.sort((a, b) => b.count - a.count);
  const filtered = cells.filter((c) => c.count >= minCount).slice(0, topK);

  return filtered.map((c, idx) => {
    const score = clamp(c.count / (filtered[0]?.count || c.count || 1), 0, 1);
    const suggested_add = Math.max(1, Math.round(score * 10));
    const radius_m = 420 + idx * 15;
    return {
      id: `H${idx + 1}`,
      lat: c.lat,
      lng: c.lng,
      count: c.count,
      score: Math.round(score * 100) / 100,
      suggested_add,
      radius_m,
    };
  });
}

function devicesToHeatGeoJSON(devices) {
  return {
    type: "FeatureCollection",
    features: devices
      .map((d) => {
        const lat = toNum(d.lat);
        const lng = toNum(d.lng);
        if (lat == null || lng == null) return null;
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [lng, lat] },
          properties: { weight: 1 },
        };
      })
      .filter(Boolean),
  };
}

function hotspotsToGeoJSON(hotspots) {
  return {
    type: "FeatureCollection",
    features: hotspots.map((h) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [h.lng, h.lat] },
      properties: {
        id: h.id,
        count: h.count,
        score: h.score,
        suggested_add: h.suggested_add,
        radius_m: h.radius_m,
      },
    })),
  };
}

function buildForecast(hotspots, days = 7) {
  const base = hotspots.reduce((s, h) => s + h.count, 0);

  // ✅ DEMO "today" anchor date
  const today = new Date("2024-11-10T00:00:00"); // Nov 10 is Day 1

  const out = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(today);
    dt.setDate(today.getDate() + i);

    const wave = Math.sin((i / Math.max(1, days - 1)) * Math.PI * 2) * 0.18;
    const noise = (Math.sin(i * 1.9) + Math.cos(i * 0.7)) * 0.06;
    const factor = clamp(1 + wave + noise, 0.65, 1.45);

    out.push({
      label: formatShortDate(dt), // "Nov 10", "Nov 11", ...
      value: Math.max(0, Math.round(base * factor)),
      _dateISO: dt.toISOString().slice(0, 10), // optional helper
    });
  }
  return out;
}

// ---------- component ----------
export default function Demand() {
  const mapRef = useRef(null);
  const mapDivRef = useRef(null);
  const popupRef = useRef(null);

  const [devices, setDevices] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setErr("");
      try {
        const res = await fetch(`${API_BASE}/scooters`);
        if (!res.ok) throw new Error(`/scooters ${res.status}`);
        const data = await res.json();
        if (!cancelled) setDevices(data?.scooters || []);
      } catch (e) {
        if (!cancelled) setErr(String(e?.message || e));
      }
    }

    load();
    const t = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  const hotspots = useMemo(() => buildGridHotspots(devices), [devices]);
  const heatGeo = useMemo(() => devicesToHeatGeoJSON(devices), [devices]);
  const hotspotGeo = useMemo(() => hotspotsToGeoJSON(hotspots), [hotspots]);
  const forecast = useMemo(() => buildForecast(hotspots, 7), [hotspots]);

  // init map once
  useEffect(() => {
    if (!mapDivRef.current) return;
    if (mapRef.current) return;

    const cartoVoyager = {
      version: 8,
      sources: {
        "carto-voyager": {
          type: "raster",
          tiles: ["https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png"],
          tileSize: 256,
          attribution:
            '© OpenStreetMap contributors © <a href="https://carto.com/attributions">CARTO</a>',
        },
      },
      layers: [{ id: "carto-voyager", type: "raster", source: "carto-voyager" }],
    };

    const map = new maplibregl.Map({
      container: mapDivRef.current,
      style: cartoVoyager,
      center: [-122.3197, 47.6559],
      zoom: 13.2,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    popupRef.current = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 10,
    });

    mapRef.current = map;

    map.on("load", () => {
      map.addSource("demand-heat", { type: "geojson", data: heatGeo });

      map.addLayer({
        id: "demand-heat-layer",
        type: "heatmap",
        source: "demand-heat",
        maxzoom: 16,
        paint: {
          "heatmap-weight": ["coalesce", ["get", "weight"], 1],
          "heatmap-intensity": [
            "interpolate",
            ["exponential", 1.35],
            ["zoom"],
            10,
            0.55,
            12,
            0.85,
            14,
            1.25,
            16,
            1.7,
          ],
          "heatmap-radius": [
            "interpolate",
            ["exponential", 1.45],
            ["zoom"],
            10,
            10,
            12,
            18,
            14,
            28,
            16,
            44,
          ],
          "heatmap-opacity": [
            "interpolate",
            ["exponential", 1.25],
            ["zoom"],
            10,
            0.7,
            12,
            0.62,
            14,
            0.52,
            16,
            0.4,
          ],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0.0,
            "rgba(0,0,0,0)",
            0.08,
            "rgba(34,197,94,0.10)",
            0.18,
            "rgba(34,197,94,0.22)",
            0.3,
            "rgba(34,197,94,0.40)",
            0.45,
            "rgba(34,197,94,0.62)",
            0.6,
            "rgba(250,204,21,0.70)",
            0.75,
            "rgba(245,158,11,0.78)",
            0.9,
            "rgba(234,88,12,0.82)",
            1.0,
            "rgba(194,64,12,0.91)",
          ],
        },
      });

      map.addSource("hotspots", { type: "geojson", data: hotspotGeo });

      map.addLayer({
        id: "hotspots-circles",
        type: "circle",
        source: "hotspots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "count"], 6, 10, 30, 20, 60, 28],
          "circle-color": "rgba(17,24,39,0.78)",
          "circle-stroke-width": 2,
          "circle-stroke-color": "rgba(255,255,255,0.95)",
        },
      });

      map.addLayer({
        id: "hotspots-label",
        type: "symbol",
        source: "hotspots",
        layout: { "text-field": ["to-string", ["get", "count"]], "text-size": 12 },
        paint: { "text-color": "#ffffff" },
      });

      map.on("mousemove", "hotspots-circles", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties || {};
        popupRef.current
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-weight:800;">Demand Hotspot</div>
             <div style="font-size:12px; opacity:.8;">Devices nearby: <b>${p.count ?? "—"}</b></div>
             <div style="font-size:12px; opacity:.8;">Suggested add: <b>${p.suggested_add ?? "—"}</b></div>
             <div style="font-size:12px; opacity:.8;">Score: <b>${p.score ?? "—"}</b></div>`
          )
          .addTo(map);
      });

      map.on("mouseleave", "hotspots-circles", () => {
        map.getCanvas().style.cursor = "";
        popupRef.current?.remove();
      });

      map.on("click", "hotspots-circles", (e) => {
        map.easeTo({ center: e.lngLat, zoom: Math.max(map.getZoom(), 15) });
      });
    });

    return () => {
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []); // init once

  // update map sources when data changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("demand-heat");
    if (src) src.setData(heatGeo);
  }, [heatGeo]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("hotspots");
    if (src) src.setData(hotspotGeo);
  }, [hotspotGeo]);

  return (
    <div className="page">
      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 16,
            marginBottom: 6,
          }}
        >
          <div>
            <div className="cardTitle">Demand Heatmap</div>
            <div className="muted" style={{ marginTop: 6 }}>
              Use current vehicles density as a proxy for demand: dense areas → likely high pickup/return activity.
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              minWidth: 320,
              maxWidth: 420,
              justifyContent: "flex-end",
              paddingBottom: 2,
            }}
          >
            <span style={{ fontSize: 12, color: "var(--muted)" }}>Low</span>
            <div
              style={{
                width: 220,
                height: 10,
                borderRadius: 999,
                background:
                  "linear-gradient(90deg," +
                  "rgba(34,197,94,0.18)," +
                  "rgba(34,197,94,0.35)," +
                  "rgba(34,197,94,0.55)," +
                  "rgba(250,204,21,0.75)," +
                  "rgba(245,158,11,0.82)," +
                  "rgba(234,88,12,0.90))",
                boxShadow: "inset 0 0 0 1px rgba(17,24,39,0.10)",
              }}
            />
            <span style={{ fontSize: 12, color: "var(--muted)" }}>High</span>
          </div>
        </div>

        {err ? <div className="alert">Error: {err}</div> : null}

        <div
          ref={mapDivRef}
          style={{
            height: 520,
            borderRadius: 14,
            overflow: "hidden",
            border: "1px solid var(--border)",
          }}
        />

        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 12, marginTop: 14 }}>
          <div className="card" style={{ marginTop: 0 }}>
            <div className="cardTitle">Top hotspots (now)</div>
            <div className="muted" style={{ marginBottom: 10 }}>
              Ranked by vehicles density grid.
            </div>
            <HotspotBarChart hotspots={hotspots.slice(0, 8)} />
          </div>

          <div className="card" style={{ marginTop: 0 }}>
            <div className="cardTitle">Next 7 days (forecast)</div>
            <div className="muted" style={{ marginBottom: 10 }}>
              Demo forecast derived from today’s hotspot strength.
            </div>
            <DemandLineChart data={forecast} />
          </div>
        </div>

        <div className="card" style={{ marginTop: 12 }}>
          <div className="cardTitle">Operational suggestions</div>
          <ul className="list" style={{ marginTop: 8 }}>
            {hotspots.length === 0 ? (
              <li className="muted">Not enough vehicles in view to form hotspots (try zooming out).</li>
            ) : (
              hotspots.slice(0, 5).map((h) => (
                <li key={h.id}>
                  Add <b>{h.suggested_add}</b> vehicles at hotspot <b>{h.id}</b> (≈{h.count} vehicles nearby).
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}

// =======================================================
// Charts — styled to MATCH Dashboard green palette/style
// =======================================================

function HotspotBarChart({ hotspots }) {
  const W = 560;
  const H = 260;
  const PAD_L = 56;
  const PAD_R = 18;
  const PAD_T = 18;
  const PAD_B = 56;

  const max = Math.max(1, ...hotspots.map((h) => h.count));
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const barW = hotspots.length ? innerW / hotspots.length : innerW;

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="280" style={{ display: "block" }}>
        <defs>
          <linearGradient id="barGradDemand" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(34,197,94,0.85)" />
            <stop offset="100%" stopColor="rgba(34,197,94,0.18)" />
          </linearGradient>

          <filter id="softShadowDemand" x="-20%" y="-20%" width="140%" height="160%">
            <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(17,24,39,0.12)" />
          </filter>
        </defs>

        <text
          x={18}
          y={PAD_T + innerH / 2}
          fontSize="11"
          fill="rgba(17,24,39,0.55)"
          textAnchor="middle"
          transform={`rotate(-90 18 ${PAD_T + innerH / 2})`}
        >
          Vehicles nearby (count)
        </text>

        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = PAD_T + (1 - t) * innerH;
          const val = Math.round(max * t);
          return (
            <g key={t}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="rgba(17,24,39,0.10)" />
              <text x={PAD_L - 10} y={y + 4} fontSize="11" fill="rgba(17,24,39,0.55)" textAnchor="end">
                {val}
              </text>
            </g>
          );
        })}

        {hotspots.map((h, i) => {
          const x = PAD_L + i * barW + barW * 0.18;
          const w = barW * 0.64;
          const hh = (h.count / max) * innerH;
          const y = PAD_T + (innerH - hh);

          return (
            <g key={h.id}>
              <rect x={x} y={PAD_T} width={w} height={innerH} rx="14" fill="rgba(17,24,39,0.04)" />
              <rect
                x={x}
                y={y}
                width={w}
                height={hh}
                rx="14"
                fill="url(#barGradDemand)"
                filter="url(#softShadowDemand)"
              />
              <rect x={x} y={y} width={w} height={Math.max(10, hh * 0.18)} rx="14" fill="rgba(34,197,94,0.22)" />

              <text x={x + w / 2} y={y - 8} fontSize="11" fill="rgba(17,24,39,0.70)" textAnchor="middle">
                {h.count}
              </text>

              <text x={x + w / 2} y={H - 26} fontSize="11" fill="rgba(17,24,39,0.65)" textAnchor="middle">
                {h.id}
              </text>
            </g>
          );
        })}

        <text x={PAD_L + innerW / 2} y={H - 8} fontSize="11" fill="rgba(17,24,39,0.55)" textAnchor="middle">
          Hotspot ID
        </text>
      </svg>
    </div>
  );
}

function DemandLineChart({ data }) {
  const W = 460;
  const H = 260;
  const PAD_L = 58;
  const PAD_R = 18;
  const PAD_T = 18;
  const PAD_B = 60;

  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const max = Math.max(1, ...data.map((d) => d.value));
  const min = Math.min(...data.map((d) => d.value), 0);

  // ✅ TODAY = Nov 10 => first point in forecast
  const todayIndex = 0;

  const [hoverIdx, setHoverIdx] = React.useState(null);
  const activeIdx = hoverIdx != null ? hoverIdx : todayIndex;

  const pts = data.map((d, i) => {
    const x = PAD_L + (i * innerW) / Math.max(1, data.length - 1);
    const y = PAD_T + ((max - d.value) * innerH) / Math.max(1, max - min);
    return { x, y, v: d.value, label: d.label, isToday: i === todayIndex };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
  const areaPath =
    `${linePath} ` +
    `L ${(W - PAD_R).toFixed(2)} ${(H - PAD_B).toFixed(2)} ` +
    `L ${PAD_L.toFixed(2)} ${(H - PAD_B).toFixed(2)} Z`;

  function handleMove(e) {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;

    const clamped = Math.max(PAD_L, Math.min(W - PAD_R, mx));
    const t = (clamped - PAD_L) / Math.max(1, innerW);
    const idx = Math.round(t * (pts.length - 1));
    setHoverIdx(Math.max(0, Math.min(pts.length - 1, idx)));
  }

  function handleLeave() {
    setHoverIdx(null);
  }

  const active = pts[activeIdx];
  const step = data.length <= 7 ? 1 : 2;

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height="280"
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{ display: "block" }}
      >
        <defs>
          <linearGradient id="demandArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(34,197,94,0.10)" />
            <stop offset="100%" stopColor="rgba(34,197,94,0.02)" />
          </linearGradient>

          <filter id="softShadowDemandLine" x="-20%" y="-20%" width="140%" height="160%">
            <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(17,24,39,0.12)" />
          </filter>
        </defs>

        <text
          x={18}
          y={PAD_T + innerH / 2}
          fontSize="11"
          fill="rgba(17,24,39,0.55)"
          textAnchor="middle"
          transform={`rotate(-90 18 ${PAD_T + innerH / 2})`}
        >
          Predicted demand (proxy)
        </text>

        {[0, 0.5, 1].map((t) => {
          const y = PAD_T + (1 - t) * innerH;
          const val = Math.round(min + (max - min) * t);
          return (
            <g key={`y-${t}`}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="rgba(17,24,39,0.10)" />
              <text x={PAD_L - 10} y={y + 4} fontSize="11" fill="rgba(17,24,39,0.55)" textAnchor="end">
                {val}
              </text>
            </g>
          );
        })}

        <line x1={PAD_L} x2={W - PAD_R} y1={H - PAD_B} y2={H - PAD_B} stroke="rgba(17,24,39,0.18)" />

        {pts.map((p, i) => {
          if (i % step !== 0 && i !== pts.length - 1) return null;
          return (
            <text key={i} x={p.x} y={H - 28} fontSize="11" fill="rgba(17,24,39,0.65)" textAnchor="middle">
              {p.label}
            </text>
          );
        })}

        <text x={PAD_L + innerW / 2} y={H - 8} fontSize="11" fill="rgba(17,24,39,0.55)" textAnchor="middle">
          Date
        </text>

        <path d={areaPath} fill="url(#demandArea)" />

        <path
          d={linePath}
          fill="none"
          stroke="rgba(106, 158, 128, 0.8)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#softShadowDemandLine)"
        />

        {pts.map((p, idx) => {
          const isActive = idx === activeIdx;

          if (p.isToday) {
            return (
              <g key={idx}>
                <circle cx={p.x} cy={p.y} r="10" fill="rgba(34,197,94,0.18)" />
                <circle cx={p.x} cy={p.y} r="7" fill="rgba(34,197,94,0.85)" />
                <circle cx={p.x} cy={p.y} r="4.2" fill="#ffffff" opacity={0.95} />
              </g>
            );
          }

          return (
            <circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={isActive ? 5 : 3.6}
              fill="rgba(17,24,39,0.75)"
              opacity={hoverIdx == null ? 0.85 : isActive ? 1 : 0.25}
            />
          );
        })}

        {active ? (
          <g>
            <line x1={active.x} x2={active.x} y1={PAD_T} y2={H - PAD_B} stroke="rgba(17,24,39,0.10)" />

            {(() => {
              const boxW = 175;
              const boxH = 60;
              const pad = 10;

              let bx = active.x + 12;
              let by = active.y - boxH - 12;

              if (bx + boxW > W - PAD_R) bx = active.x - boxW - 12;
              if (by < PAD_T) by = active.y + 12;

              const title = active.isToday ? `${active.label} • Today` : active.label;

              return (
                <g>
                  <rect x={bx} y={by} width={boxW} height={boxH} rx="12" fill="#ffffff" stroke="rgba(17,24,39,0.08)" />
                  <text x={bx + pad} y={by + 22} fontSize="12" fill="rgba(17,24,39,0.88)" style={{ fontWeight: 800 }}>
                    {title}
                  </text>
                  <text x={bx + pad} y={by + 42} fontSize="12" fill="rgba(17,24,39,0.65)">
                    Demand:{" "}
                    <tspan style={{ fontWeight: 800, fill: "rgba(17,24,39,0.88)" }}>{active.v}</tspan>
                  </text>
                </g>
              );
            })()}
          </g>
        ) : null}
      </svg>
    </div>
  );
}
