import React, { useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export default function MapView({ zones, scooters }) {
  const mapRef = useRef(null);
  const containerRef = useRef(null);

  const scooterGeojson = useMemo(() => {
    if (!Array.isArray(scooters)) return null;
    return {
      type: "FeatureCollection",
      features: scooters
        .filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lng))
        .map((d) => ({
          type: "Feature",
          properties: { id: d.id, status: d.status || "unknown" },
          geometry: { type: "Point", coordinates: [d.lng, d.lat] },
        })),
    };
  }, [scooters]);

  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;

    // Pretty free basemap style (no token): CARTO Positron (MapLibre style)
    const styleUrl = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: [-122.335167, 47.608013], // Seattle default
      zoom: 12,
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    mapRef.current = map;

    map.on("load", () => {
      // Zones
      map.addSource("zones", {
        type: "geojson",
        data: zones || { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "zones-fill",
        type: "fill",
        source: "zones",
        paint: { "fill-opacity": 0.25 },
      });

      map.addLayer({
        id: "zones-outline",
        type: "line",
        source: "zones",
        paint: { "line-width": 2 },
      });

      // Scooters
      map.addSource("scooters", {
        type: "geojson",
        data: scooterGeojson || { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "scooter-points",
        type: "circle",
        source: "scooters",
        paint: {
          "circle-radius": 6,
          "circle-stroke-width": 1,
          "circle-opacity": 0.9,
        },
      });
    });

    return () => map.remove();
  }, []); // init once

  // update sources when data changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const z = map.getSource("zones");
    if (z && zones) z.setData(zones);

    const s = map.getSource("scooters");
    if (s && scooterGeojson) s.setData(scooterGeojson);
  }, [zones, scooterGeojson]);

  return <div ref={containerRef} className="mapContainer" />;
}
