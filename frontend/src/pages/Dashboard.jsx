import React, { useEffect, useMemo, useState } from "react";

const API_BASE = "http://127.0.0.1:8000/api";

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function formatShortDate(d) {
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [err, setErr] = useState("");
  const [rangeDays, setRangeDays] = useState(14);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setErr("");
      try {
        const res = await fetch(`${API_BASE}/summary`);
        if (!res.ok) throw new Error(`/summary ${res.status}`);
        const data = await res.json();
        if (!cancelled) setSummary(data);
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

function buildDailySeries(todayUsagePct, days) {
  const base = clamp(todayUsagePct, 0, 100);

  // Start timeline from Nov 10 (fixed demo start)
  const start = new Date("2024-11-10T00:00:00");

  // Treat Nov 13 as "today" for this demo
  const todayDate = new Date("2024-11-13T00:00:00");

  const data = [];
  let todayIndex = -1;

  for (let i = 0; i < days; i++) {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);

    // gentle day-to-day variation
    const wave = Math.sin((i / Math.max(1, days - 1)) * Math.PI * 2) * 8;
    const noise = (Math.sin(i * 1.7) + Math.cos(i * 0.9)) * 1.8;
    let v = clamp(base + wave + noise, 0, 100);

    // FORCE Nov 13 to equal KPI usage %
    if (isSameDay(dt, todayDate)) {
      v = base; // e.g., 69.3 from KPI
      todayIndex = i;
    }

    data.push({
      date: dt,
      label: formatShortDate(dt), // "Nov 10", "Nov 11", ...
      value: Math.round(v * 10) / 10,
    });
  }

  // if rangeDays is too small and doesn't include Nov 13, fall back to last point as "today"
  if (todayIndex === -1 && data.length > 0) {
    todayIndex = data.length - 1;
    data[todayIndex] = {
      ...data[todayIndex],
      value: base,
    };
  }

  return { data, todayIndex };
}


  // If your backend returns 69.3, this will be 69.3.
  // If not, you can force it here for the demo:
  // const usagePct = 69.3;
  const usagePct = summary?.usage_pct ?? 0;

  const inUse = summary?.in_use ?? 0;
  const total = summary?.total_devices ?? 0;

  const parkingCompliance = summary?.parking_compliance_pct ?? 81.5;

  const { data: series, todayIndex } = useMemo(() => {
    return buildDailySeries(usagePct, rangeDays);
  }, [usagePct, rangeDays]);

  return (
    <div className="page">
      {err ? <div className="alert">Error: {err}</div> : null}

      <div className="grid3" style={{ marginTop: 10 }}>
        <div className="stat">
          <div className="statLabel">Percent of vehicle usage (Today)</div>
          <div className="statValue">{Number(usagePct).toFixed(1)}%</div>
          <div className="muted" style={{ marginTop: 6 }}>
            Used: {inUse} / Total: {total}
          </div>
        </div>

        <div className="stat">
          <div className="statLabel">Percent of Parking Compliance</div>
          <div className="statValue">{Number(parkingCompliance).toFixed(1)}%</div>
          <div className="muted" style={{ marginTop: 6 }}>
            Correct Parking: {1458} / Total: {total}
          </div>
        </div>

        <div className="stat">
          <div className="statLabel">Average Vehicle Lifetime</div>
          <div className="statValue">4 Months</div>
          <div className="muted" style={{ marginTop: 6 }}>
            Lifespan of the device before removed from service
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div className="cardTitle">Vehicles Usage by Day</div>
            <div className="muted" style={{ marginBottom: 10 }}>
              Timeline view (Starting from Nov 10). The highlighted dot is setup as “Today”.
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                className="pill"
                style={{
                  cursor: "pointer",
                  fontWeight: 700,
                  opacity: rangeDays === d ? 1 : 0.65,
                }}
                onClick={() => setRangeDays(d)}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        <UsageLineChartByDay data={series} todayIndex={todayIndex} />
      </div>
    </div>
  );
}

function UsageLineChartByDay({ data, todayIndex }) {
  const W = 980;
  const H = 320;

  const PAD_L = 56;
  const PAD_R = 18;
  const PAD_T = 18;
  const PAD_B = 54;

  const maxY = 100;
  const minY = 0;

  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const [hoverIdx, setHoverIdx] = React.useState(null);

  const pts = data.map((d, i) => {
    const x = PAD_L + (i * innerW) / Math.max(1, data.length - 1);
    const y = PAD_T + ((maxY - d.value) * innerH) / (maxY - minY);
    return { x, y, v: d.value, label: d.label, isToday: i === todayIndex };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(" ");

  const areaPath =
    `${linePath} ` +
    `L ${(W - PAD_R).toFixed(2)} ${(H - PAD_B).toFixed(2)} ` +
    `L ${PAD_L.toFixed(2)} ${(H - PAD_B).toFixed(2)} Z`;

  const step =
    data.length <= 10 ? 1 : data.length <= 16 ? 2 : data.length <= 24 ? 3 : 5;

  const activeIdx = hoverIdx != null ? hoverIdx : todayIndex; // default to Today when not hovering
  const active = activeIdx != null ? pts[activeIdx] : null;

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

  const gridTicks = [0, 25, 50, 75, 100];

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height="360"
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{ display: "block" }}
      >
        <defs>
          {/* Change area fill color here */}
          <linearGradient id="usageArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(34,197,94,0.10)" />
            <stop offset="100%" stopColor="rgba(34,197,94,0.02)" />
          </linearGradient>

          <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow
              dx="0"
              dy="8"
              stdDeviation="10"
              floodColor="rgba(17,24,39,0.12)"
            />
          </filter>
        </defs>

        {/* grid + y labels */}
        {gridTicks.map((t) => {
          const y = PAD_T + ((maxY - t) * innerH) / (maxY - minY);
          return (
            <g key={t}>
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={y}
                y2={y}
                stroke="rgba(17,24,39,0.10)"
              />
              <text x={14} y={y + 4} fontSize="11" fill="rgba(17,24,39,0.55)">
                {t}%
              </text>
            </g>
          );
        })}

        {/* x-axis */}
        <line
          x1={PAD_L}
          x2={W - PAD_R}
          y1={H - PAD_B}
          y2={H - PAD_B}
          stroke="rgba(17,24,39,0.18)"
        />

        {/* x ticks + labels */}
        {pts.map((p, i) => {
          if (i % step !== 0 && i !== pts.length - 1) return null;
          const y0 = H - PAD_B;
          return (
            <g key={i}>
              <line
                x1={p.x}
                x2={p.x}
                y1={y0}
                y2={y0 + 6}
                stroke="rgba(17,24,39,0.18)"
              />
              <text
                x={p.x}
                y={H - 18}
                fontSize="11"
                fill="rgba(17,24,39,0.65)"
                textAnchor="middle"
              >
                {p.label}
              </text>
            </g>
          );
        })}

        {/* area fill */}
        <path d={areaPath} fill="url(#usageArea)" />

        {/* main line */}
        <path
          d={linePath}
          fill="none"
          stroke="rgba(106, 158, 128, 0.8)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#softShadow)"
        />

        {/* dots */}
        {pts.map((p, idx) => {
          const isActive = idx === activeIdx;
          const isToday = p.isToday;

          // Today dot is larger + has ring
          if (isToday) {
            return (
              <g key={idx}>
                <circle cx={p.x} cy={p.y} r="10" fill="rgba(34,197,94,0.18)" />
                <circle cx={p.x} cy={p.y} r="7" fill="rgba(34,197,94,0.85)" />
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4.2"
                  fill="#ffffff"
                  opacity={0.95}
                />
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

        {/* hover/today tooltip */}
        {active ? (
          <g>
            <line
              x1={active.x}
              x2={active.x}
              y1={PAD_T}
              y2={H - PAD_B}
              stroke="rgba(17,24,39,0.10)"
            />

            {/* tooltip box */}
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
                  <rect
                    x={bx}
                    y={by}
                    width={boxW}
                    height={boxH}
                    rx="12"
                    fill="#ffffff"
                    stroke="rgba(17,24,39,0.08)"
                  />
                  <text
                    x={bx + pad}
                    y={by + 22}
                    fontSize="12"
                    fill="rgba(17,24,39,0.88)"
                    style={{ fontWeight: 800 }}
                  >
                    {title}
                  </text>
                  <text x={bx + pad} y={by + 42} fontSize="12" fill="rgba(17,24,39,0.65)">
                    Usage:{" "}
                    <tspan style={{ fontWeight: 800, fill: "rgba(17,24,39,0.88)" }}>
                      {active.v}%
                    </tspan>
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
