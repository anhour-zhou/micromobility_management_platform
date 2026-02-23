import React from "react";

export default function Topbar({ title, subtitle }) {
  return (
    <header className="topbar">
      <div>
        <div className="topTitle">{title}</div>
        <div className="topSub">{subtitle}</div>
      </div>

      <div className="topActions">
        <span className="pill">Connected</span>
      </div>
    </header>
  );
}
