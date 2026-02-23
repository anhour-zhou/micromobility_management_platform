import React from "react";

export function Card({ title, value, sub, right }) {
  return (
    <div className="card">
      <div className="cardTop">
        <div className="cardTitle">{title}</div>
        {right ? <div className="cardRight">{right}</div> : null}
      </div>
      <div className="cardValue">{value}</div>
      {sub ? <div className="cardSub">{sub}</div> : null}
    </div>
  );
}
