const API_BASE = "http://127.0.0.1:8004"; // keep simple for now

export async function fetchZones() {
  const res = await fetch(`${API_BASE}/api/zones`);
  if (!res.ok) throw new Error(`zones failed: ${res.status}`);
  return res.json();
}

export async function fetchScooters() {
  const res = await fetch(`${API_BASE}/api/scooters`);
  if (!res.ok) throw new Error(`scooters failed: ${res.status}`);
  return res.json();
}
