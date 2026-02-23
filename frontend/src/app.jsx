import React, { useMemo, useState } from "react";
import Sidebar from "./components/Sidebar.jsx";
import Topbar from "./components/topbar.jsx";

import Dashboard from "./pages/Dashboard.jsx";
import Parking from "./pages/Parking.jsx";
import Fleet from "./pages/Fleet.jsx";
import Demand from "./pages/Demand.jsx";

const PAGES = {
  dashboard: { label: "Dashboard", component: Dashboard,icon: "/Dashboard.png"},
  parking: { label: "Parking Management", component: Parking, icon: "/Parking.png" },
  fleet: { label: "Vehicles Management", component: Fleet, icon: "/scooter.png" },
  demand: { label: "Demand Prediction", component: Demand, icon: "/Demand.png" },
};

export default function App() {
  const [active, setActive] = useState("dashboard");
  const ActivePage = useMemo(() => PAGES[active].component, [active]);

  return (
    <div className="appShell">
      <Sidebar active={active} onChange={setActive} pages={PAGES} />

      <div className="mainCol">
        <Topbar
          title={PAGES[active].label}
        />

        <main className="content">
          <ActivePage />
        </main>
      </div>
    </div>
  );
}
