import React, { useEffect, useMemo, useState } from "react";

const API_BASE = "http://127.0.0.1:8000/api";

function sevRank(sev) {
  const s = String(sev || "").toUpperCase();
  if (s === "HIGH") return 3;
  if (s === "MEDIUM") return 2;
  if (s === "LOW") return 1;
  return 0;
}

export default function Fleet() {
  const [data, setData] = useState({
    issues: [],
    stats: { flagged_devices: 0, total_devices: 0, maintenance: 0, bad_parking: 0 },
  });
  const [err, setErr] = useState("");

  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [sevFilter, setSevFilter] = useState("ALL");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setErr("");
      try {
        const res = await fetch(`${API_BASE}/fleet/issues`);
        if (!res.ok) throw new Error(`/fleet/issues ${res.status}`);
        const json = await res.json();
        if (!cancelled) setData(json);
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

  const stats = data?.stats || {};
  const issues = data?.issues || [];

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();

    return issues
      .filter((it) => {
        if (typeFilter !== "ALL" && it.type !== typeFilter) return false;
        if (sevFilter !== "ALL" && String(it.severity).toUpperCase() !== sevFilter) return false;

        if (!qq) return true;
        const hay = [it.device_id, it.message, it.type, it.severity, it.zone]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(qq);
      })
      .sort((a, b) => sevRank(b.severity) - sevRank(a.severity));
  }, [issues, q, typeFilter, sevFilter]);

  return (
    <div className="page">
      <div className="card" style={{ padding: 18 }}>
        {/* Title typography closer to Dashboard top title */}
        <div style={{ fontWeight: 900, fontSize: 16, marginBottom: 9 }}>
          Vehicle Health Status
        </div>
        <div className="muted" style={{ marginBottom: 14, fontSize: 10 }}>
          Vehicles needing attention: maintenance, low battery, or parked in inappropriate zones.
        </div>

        {err ? (
          <div
            className="alert"
            style={{
              background: "#fff1f2",
              border: "1px solid #fecdd3",
              color: "#9f1239",
              borderRadius: 14,
              padding: "12px 14px",
              marginBottom: 14,
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            Error: {err}
          </div>
        ) : null}

        {/* KPI cards row (preserve layout, match Dashboard stat typography) */}
        <div className="grid3" style={{ gap: 12, marginTop: 10, marginBottom: 14 }}>
          <KpiCard
            title="Flagged Vehicles"
            value={`${stats.flagged_devices ?? 0} / ${stats.total_devices ?? 0}`}
            sub="Unique vehicles with at least one alert"
          />
          <KpiCard title="Maintenance" value={stats.maintenance ?? 0} sub="Unavailable / Disabled" />
          <KpiCard title="No Parking / Bad Parking" value={9} sub="Inside NO-PARK zones" />
        </div>

        {/* controls row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 260px 200px",
            gap: 14,
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by vehicle id / message / zone..."
            style={{
              width: "100%",
              height: 44,
              padding: "0 14px",
              borderRadius: 14,
              border: "1px solid var(--border)",
              background: "#fff",
              fontWeight: 60,
              fontSize: 13,
              outline: "none",
            }}
          />

          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} style={selectStyle}>
            <option value="ALL">All Types</option>
            <option value="MAINTENANCE">Maintenance</option>
            <option value="LOW_BATTERY">Low Battery</option>
            <option value="BAD_PARKING">Bad Parking</option>
          </select>

          <select value={sevFilter} onChange={(e) => setSevFilter(e.target.value)} style={selectStyle}>
            <option value="ALL">All Severity</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        {/* table */}
        <div style={{ width: "100%", overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
            <thead>
              <tr style={{ textAlign: "left" }}>
                {["Vehicle ID", "Issue", "Severity", "Battery", "Zone", "Action"].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "12px 10px",
                      fontSize: 13,
                      color: "rgba(17,24,39,0.72)",
                      borderBottom: "1px solid var(--border)",
                      fontWeight: 900,
                      letterSpacing: 0.2,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: "18px 10px" }}>
                    <div style={{ fontWeight: 500, fontSize: 15, color: "rgba(17,24,39,0.55)" }}>
                      No matching alerts.
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((it, idx) => (
                  <tr key={`${it.device_id}-${it.type}-${idx}`}>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 500, fontSize: 14 }}>{it.device_id}</div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {"Scooter"}
                      </div>
                    </td>

                    <td style={{ ...tdStyle, fontSize: 13, fontWeight: 500, color: "rgba(17,24,39,0.86)" }}>
                      {it.message}
                    </td>

                    <td style={tdStyle}>
                      <SeverityPill severity={it.severity} />
                    </td>

                    <td style={{ ...tdStyle, fontSize: 13, fontWeight: 500 }}>
                      {formatBattery(it.battery)}
                    </td>

                    <td style={{ ...tdStyle, fontSize: 13, fontWeight: 500 }}>
                      {"A"}
                    </td>

                    <td style={tdStyle}>
                      <button className="pill" style={{ cursor: "pointer", fontWeight: 400 }}>
                        Create task
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** KPI card styled to match Dashboard statLabel/statValue/muted proportions */
function KpiCard({ title, value, sub }) {
  return (
    <div className="stat" style={{ padding: 16 }}>
      <div className="statLabel" style={{ fontSize: 12, fontWeight: 500 }}>
        {title}
      </div>
      <div className="statValue" style={{ fontSize: 20, fontWeight: 600, marginTop: 8 }}>
        {value}
      </div>
      <div className="muted" style={{ fontSize: 10, marginTop: 7 }}>
        {sub}
      </div>
    </div>
  );
}

function SeverityPill({ severity }) {
  const s = String(severity || "LOW").toUpperCase();
  const styles =
    s === "HIGH"
      ? { bg: "rgba(239,68,68,0.12)", bd: "rgba(239,68,68,0.30)", fg: "rgba(185,28,28,0.95)" }
      : s === "MEDIUM"
      ? { bg: "rgba(245,158,11,0.12)", bd: "rgba(245,158,11,0.28)", fg: "rgba(146,64,14,0.95)" }
      : { bg: "rgba(34,197,94,0.12)", bd: "rgba(34,197,94,0.26)", fg: "rgba(21,128,61,0.95)" };

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "6px 10px",
        borderRadius: 999,
        border: `1px solid ${styles.bd}`,
        background: styles.bg,
        color: styles.fg,
        fontWeight: 900,
        fontSize: 12,
        letterSpacing: 0.3,
      }}
    >
      {s}
    </span>
  );
}

function formatBattery(b) {
  if (b == null) return "—";
  const n = Number(b);
  if (Number.isNaN(n)) return "—";
  return `${Math.round(n)}%`;
}

const selectStyle = {
  width: "100%",
  height: 44,
  padding: "0 14px",
  borderRadius: 14,
  border: "1px solid var(--border)",
  background: "#fff",
  fontWeight: 540,
  fontSize: 13,
  outline: "none",
  cursor: "pointer",
};

const tdStyle = {
  padding: "12px 10px",
  borderBottom: "1px solid rgba(230,232,239,0.85)",
  verticalAlign: "top",
  fontSize: 13,
};
