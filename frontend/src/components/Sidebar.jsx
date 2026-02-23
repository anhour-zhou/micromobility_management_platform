import React from "react";

export default function Sidebar({ active, onChange, pages }) {
  return (
    <aside className="sidebar">
      {/* Brand: logo + MicroRide only */}
      <div className="brand">
        <img
          src="/logo.png"
          alt="MicroRide logo"
          className="brandLogo"
        />
        <div className="brandText">
          <div className="brandTitle">MicroRide</div>
        </div>
      </div>

      {/* Nav moved DOWN via CSS spacing */}
      <nav className="nav">
        {Object.entries(pages).map(([key, meta]) => (
          <button
            key={key}
            className={`navItem ${active === key ? "active" : ""}`}
            onClick={() => onChange(key)}
            type="button"
          >
            {/* 👇 ICON */}
            <img
              src={meta.icon}
              alt=""
              className="navIcon"
            />
            
            {meta.label}
          </button>
        ))}
      </nav>

      <div className="sidebarFooter">
        <div className="hint">Seattle Transportation System</div>
      </div>
    </aside>
  );
}
