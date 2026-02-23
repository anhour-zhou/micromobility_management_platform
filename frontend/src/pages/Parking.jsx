import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import MapboxDraw from "@mapbox/mapbox-gl-draw";
import "maplibre-gl/dist/maplibre-gl.css";
import "@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css";

const API_BASE = "http://127.0.0.1:8000/api";

export default function Parking() {
  const mapDivRef = useRef(null);
  const mapRef = useRef(null);
  const drawRef = useRef(null);

  const [zones, setZones] = useState([]);
  const [devices, setDevices] = useState([]);
  const [err, setErr] = useState("");

  const [saving, setSaving] = useState(false);

  // When a polygon is finished, we force-select it and ask user to classify it.
  const [pendingZoneId, setPendingZoneId] = useState(null);

  // Fetch zones + devices
  useEffect(() => {
    let cancelled = false;

    async function load() {
      setErr("");
      try {
        const [zRes, dRes] = await Promise.all([
          fetch(`${API_BASE}/zones`),
          fetch(`${API_BASE}/scooters`),
        ]);

        if (!zRes.ok) throw new Error(`/zones ${zRes.status}`);
        if (!dRes.ok) throw new Error(`/scooters ${dRes.status}`);

        const zJson = await zRes.json();
        const dJson = await dRes.json();

        if (cancelled) return;
        setZones(zJson.zones || []);
        setDevices(dJson.scooters || []);
      } catch (e) {
        if (!cancelled) setErr(String(e?.message || e));
      }
    }

    load();
    const t = setInterval(load, 12000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  // GeoJSON
  const zonesGeojson = useMemo(() => {
    return {
      type: "FeatureCollection",
      features: (zones || []).map((z) => ({
        type: "Feature",
        geometry: z.geometry,
        properties: {
          id: z.id,
          name: z.name,
          type: String(z.type || "").toUpperCase(), // PARK / NO_PARK
        },
      })),
    };
  }, [zones]);

  const devicesGeojson = useMemo(() => {
    return {
      type: "FeatureCollection",
      features: (devices || [])
        .filter((d) => typeof d.lng === "number" && typeof d.lat === "number")
        .map((d) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [d.lng, d.lat] },
          properties: {
            id: d.id,
            status: d.status || "unknown",
            battery: d.battery ?? null,
          },
        })),
    };
  }, [devices]);

  function setZoneType(featureId, type) {
    const draw = drawRef.current;
    if (!draw || !featureId) return;

    const t = String(type).toUpperCase();
    const name = t === "NO_PARK" ? "No-Park Zone" : "Park Zone";

    draw.setFeatureProperty(featureId, "type", t);
    draw.setFeatureProperty(featureId, "name", `${name} ${String(featureId).slice(0, 4)}`);

    // trigger a style refresh by re-adding selection (Draw re-renders)
    draw.changeMode("simple_select", { featureIds: [featureId] });
  }

  // Init map + draw (ONCE)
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
      center: [-122.3139, 47.6587],
      zoom: 14.5,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;

    map.on("load", () => {
      // --- Draw styles: PARK -> green, NO_PARK -> red ---
      // IMPORTANT: include the “closing vertex” layers; otherwise, clicking the first point can feel broken.
      const drawStyles = [
        // ACTIVE polygon fill
        {
          id: "gl-draw-polygon-fill-active",
          type: "fill",
          filter: ["all", ["==", "active", "true"], ["==", "$type", "Polygon"]],
          paint: {
            "fill-color": [
              "case",
              ["==", ["get", "type"], "NO_PARK"],
              "rgba(239,68,68,0.18)",
              ["==", ["get", "type"], "PARK"],
              "rgba(34,197,94,0.18)",
              "rgba(59,130,246,0.16)",
            ],
            "fill-outline-color": "rgba(17,24,39,0.65)",
          },
        },

        // INACTIVE polygon fill
        {
          id: "gl-draw-polygon-fill-inactive",
          type: "fill",
          filter: ["all", ["==", "active", "false"], ["==", "$type", "Polygon"]],
          paint: {
            "fill-color": [
              "case",
              ["==", ["get", "type"], "NO_PARK"],
              "rgba(239,68,68,0.28)",
              ["==", ["get", "type"], "PARK"],
              "rgba(34,197,94,0.28)",
              "rgba(59, 246, 81, 0.2)",
            ],
          },
        },

        // polygon outline (inactive)
        {
          id: "gl-draw-polygon-stroke-inactive",
          type: "line",
          filter: ["all", ["==", "active", "false"], ["==", "$type", "Polygon"]],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": [
              "case",
              ["==", ["get", "type"], "NO_PARK"],
              "rgba(239,68,68,0.95)",
              ["==", ["get", "type"], "PARK"],
              "rgba(34,197,94,0.95)",
              "rgba(43, 194, 48, 0.95)",
            ],
            "line-width": 2,
          },
        },

        // polygon outline (active)
        {
          id: "gl-draw-polygon-stroke-active",
          type: "line",
          filter: ["all", ["==", "active", "true"], ["==", "$type", "Polygon"]],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "rgba(17,24,39,0.80)",
            "line-width": 2,
          },
        },

        // The vertex halo (bigger hit area) — helps clicking first point to close.
        {
          id: "gl-draw-polygon-and-line-vertex-halo-active",
          type: "circle",
          filter: ["all", ["==", "meta", "vertex"], ["==", "$type", "Point"]],
          paint: {
            "circle-radius": 10,
            "circle-color": "rgba(255,255,255,0.95)",
          },
        },

        // The vertex dot
        {
          id: "gl-draw-polygon-and-line-vertex-active",
          type: "circle",
          filter: ["all", ["==", "meta", "vertex"], ["==", "$type", "Point"]],
          paint: {
            "circle-radius": 5,
            "circle-color": "rgba(245,158,11,0.95)",
          },
        },

        // Midpoints (optional)
        {
          id: "gl-draw-polygon-midpoint",
          type: "circle",
          filter: ["all", ["==", "meta", "midpoint"], ["==", "$type", "Point"]],
          paint: {
            "circle-radius": 3,
            "circle-color": "rgba(245,158,11,0.55)",
          },
        },
      ];

      const draw = new MapboxDraw({
        displayControlsDefault: false,
        controls: { polygon: true, trash: true },
        defaultMode: "draw_polygon", // ✅ start in drawing mode so you can click dots immediately
        styles: drawStyles,
      });

      map.addControl(draw, "top-right");
      drawRef.current = draw;

      // Make Draw controls clickable + above map
      const container = map.getContainer();
      const topRight =
        container.querySelector(".maplibregl-ctrl-top-right") ||
        container.querySelector(".mapboxgl-ctrl-top-right");

      if (topRight) {
        topRight.style.pointerEvents = "auto";
        topRight.style.zIndex = "5";
      }

      // Move draw button group down a bit
      const drawBtn = container.querySelector(".mapbox-gl-draw_polygon");
      if (drawBtn) {
        const drawGroup = drawBtn.closest(".mapboxgl-ctrl-group");
        if (drawGroup) {
          drawGroup.style.marginTop = "10px";
          drawGroup.style.marginRight = "20px";
        }
      }

      // Load existing zones into draw (so they are editable + colored)
      (zonesGeojson.features || []).forEach((f) => {
        draw.add({
          type: "Feature",
          geometry: f.geometry,
          properties: { ...f.properties },
        });
      });

      // ✅ Fix #1: “Can’t close the area”
      // Draw polygon closes by clicking the first point again OR pressing Enter.
      // But MapLibre’s doubleClickZoom / keyboard focus sometimes interferes.
      // We:
      //   - disable double click zoom while drawing
      //   - add an Enter shortcut that forces Draw to complete (by switching modes)
      map.doubleClickZoom.disable();

      const onKeyDown = (ev) => {
        if (ev.key === "Enter") {
          // If user is drawing, switching to simple_select forces completion in practice.
          // (Draw finalizes geometry when leaving draw mode.)
          try {
            draw.changeMode("simple_select");
          } catch {
            // ignore
          }
        }
        if (ev.key === "Escape") {
          // Cancel drawing (Draw handles it internally via mode change)
          try {
            draw.changeMode("simple_select");
          } catch {
            // ignore
          }
        }
      };
      window.addEventListener("keydown", onKeyDown);

      // When a polygon is created, select it and ask for classification
      const onCreate = (e) => {
        const f = e.features?.[0];
        if (!f?.id) return;

        // Select it so user can see it's “active/selected”
        try {
          draw.changeMode("simple_select", { featureIds: [f.id] });
        } catch {
          // ignore
        }

        // Don’t auto-assign type here; user chooses after drawing
        setPendingZoneId(f.id);
      };
      map.on("draw.create", onCreate);

      // Devices source
      map.addSource("devices", {
        type: "geojson",
        data: devicesGeojson,
        cluster: true,
        clusterRadius: 55,
        clusterMaxZoom: 18,
      });

      map.addLayer({
        id: "device-clusters",
        type: "circle",
        source: "devices",
        filter: ["has", "point_count"],
        paint: {
          "circle-radius": ["step", ["get", "point_count"], 14, 20, 18, 50, 22, 100, 26],
          "circle-color": "rgba(17,24,39,0.78)",
          "circle-stroke-width": 2,
          "circle-stroke-color": "rgba(255,255,255,0.92)",
        },
      });

      map.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "devices",
        filter: ["has", "point_count"],
        layout: { "text-field": ["to-string", ["get", "point_count"]], "text-size": 12 },
        paint: { "text-color": "#ffffff" },
      });

      map.addLayer({
        id: "device-points",
        type: "circle",
        source: "devices",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 4, 18, 7, 20, 9],
          "circle-color": "rgba(32,52,76,0.85)",
          "circle-stroke-width": 2,
          "circle-stroke-color": "rgba(255,255,255,0.95)",
        },
      });

      map.on("click", "device-clusters", (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: ["device-clusters"] });
        const clusterId = features?.[0]?.properties?.cluster_id;
        const source = map.getSource("devices");
        if (!source || clusterId == null) return;

        source.getClusterExpansionZoom(clusterId, (err2, zoom) => {
          if (err2) return;
          map.easeTo({ center: e.lngLat, zoom });
        });
      });

      map.on("click", "device-points", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const [lng, lat] = f.geometry.coordinates;
        const { id, status, battery } = f.properties || {};

        new maplibregl.Popup({ offset: 12 })
          .setLngLat([lng, lat])
          .setHTML(
            `<div style="font-weight:800;">${id ?? "Device"}</div>
             <div style="font-size:12px;opacity:.75;margin-top:2px;">Status: ${status ?? "—"}</div>
             <div style="font-size:12px;opacity:.75;">Battery: ${battery ?? "—"}</div>
             <div style="font-size:12px;opacity:.75;">${Number(lng).toFixed(5)}, ${Number(lat).toFixed(5)}</div>`
          )
          .addTo(map);
      });

      // cleanup listeners
      map.on("remove", () => {
        window.removeEventListener("keydown", onKeyDown);
      });
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // do not depend on state (avoid re-init)

  // Keep devices updated
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const dSrc = map.getSource("devices");
    if (dSrc) dSrc.setData(devicesGeojson);
  }, [devicesGeojson]);

  // If zones from API come in and Draw currently has none (first load), add them
  useEffect(() => {
    const draw = drawRef.current;
    if (!draw) return;
    try {
      const existing = draw.getAll();
      if ((existing?.features || []).length === 0) {
        (zonesGeojson.features || []).forEach((f) => {
          draw.add({ type: "Feature", geometry: f.geometry, properties: { ...f.properties } });
        });
      }
    } catch {
      // ignore
    }
  }, [zonesGeojson]);

  async function saveZones() {
    const draw = drawRef.current;
    if (!draw) return;

    setSaving(true);
    setErr("");

    try {
      const fc = draw.getAll();
      const outZones = (fc.features || [])
        .filter((f) => f.geometry?.type === "Polygon")
        .map((f, idx) => ({
          id: String(f.id ?? `zone-${idx + 1}`),
          name: f.properties?.name || `Zone ${idx + 1}`,
          type: String(f.properties?.type || "PARK").toUpperCase(),
          geometry: f.geometry,
        }));

      const res = await fetch(`${API_BASE}/zones`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zones: outZones }),
      });

      if (!res.ok) throw new Error(`POST /zones ${res.status}`);

      const json = await res.json();
      setZones(json.zones || outZones);
    } catch (e) {
      setErr(String(e?.message || e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <div className="card" style={{ padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14 }}>
          <div>
            <div className="cardTitle">Parking Map</div>
            <div className="muted" style={{ marginTop: 6 }}>
              Draw a zone: click to add points → <b>click the first point again</b> (or press <b>Enter</b>) to close.
              Then classify it as <b>PARK</b> (green) or <b>NO_PARK</b> (red).
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              className="pill"
              onClick={() => {
                const draw = drawRef.current;
                if (!draw) return;
                setPendingZoneId(null);
                draw.changeMode("draw_polygon");
              }}
              style={{ fontWeight: 600 }}
            >
              Draw zone
            </button>

            <button
              className="pill"
              onClick={saveZones}
              disabled={saving}
              style={{ cursor: saving ? "not-allowed" : "pointer", fontWeight: 600 }}
            >
              {saving ? "Saving..." : "Save zones"}
            </button>
          </div>
        </div>

        {/* Classification prompt (appears right after a polygon is created) */}
        {pendingZoneId ? (
          <div
            style={{
              marginTop: 12,
              border: "1px solid var(--border)",
              borderRadius: 14,
              padding: "10px 12px",
              background: "#fff",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 700 }}>
              Set this zone type:
              <span style={{ fontWeight: 600, marginLeft: 8, opacity: 0.7 }}>
                ({String(pendingZoneId).slice(0, 6)})
              </span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="pill"
                onClick={() => {
                  setZoneType(pendingZoneId, "PARK");
                  setPendingZoneId(null);
                }}
                style={{ fontWeight: 700 }}
              >
                PARK (green)
              </button>
              <button
                className="pill"
                onClick={() => {
                  setZoneType(pendingZoneId, "NO_PARK");
                  setPendingZoneId(null);
                }}
                style={{ fontWeight: 700 }}
              >
                NO_PARK (red)
              </button>
            </div>
          </div>
        ) : null}

        {err ? (
          <div
            className="alert"
            style={{
              background: "#fff1f2",
              border: "1px solid #fecdd3",
              color: "#9f1239",
              borderRadius: 14,
              padding: "12px 14px",
              marginTop: 14,
              fontWeight: 700,
            }}
          >
            Error: {err}
          </div>
        ) : null}

        <div
          ref={mapDivRef}
          style={{
            marginTop: 14,
            height: 520,
            borderRadius: 14,
            overflow: "hidden",
            border: "1px solid var(--border)",
            background: "#fff",
          }}
        />
      </div>
    </div>
  );
}
