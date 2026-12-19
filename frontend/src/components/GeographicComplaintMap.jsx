import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.heat";
import { api } from "../lib/api";
import "./GeographicComplaintMap.css";

const INDIA_CENTER = [20.5937, 78.9629];

function priorityColor(score) {
  if (score >= 75) return "#dc2626";
  if (score >= 50) return "#ea580c";
  if (score >= 25) return "#d97706";
  return "#16a34a";
}


function FitMapToComplaints({ complaints }) {
  const map = useMap();

  useEffect(() => {
    if (!complaints.length) return;
    const bounds = L.latLngBounds(
      complaints.map((item) => [item.latitude, item.longitude])
    );
    map.fitBounds(bounds, { padding: [35, 35], maxZoom: 14 });
  }, [map, complaints]);

  return null;
}

function HeatLayer({ complaints }) {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof L.heatLayer !== "function") return undefined;

    const points = complaints.map((item) => [
      item.latitude,
      item.longitude,
      Math.max(0.15, Math.min(1, item.priority_score / 100 || 0.25))
    ]);

    if (!points.length) return undefined;

    const layer = L.heatLayer(points, {
      radius: 30,
      blur: 22,
      maxZoom: 17,
      minOpacity: 0.35
    }).addTo(map);

    return () => map.removeLayer(layer);
  }, [map, complaints]);

  return null;
}

export default function GeographicComplaintMap() {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/map");
      setComplaints(Array.isArray(data.complaints) ? data.complaints : []);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load complaint locations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const visibleComplaints = useMemo(() => (
    statusFilter === "ALL"
      ? complaints
      : complaints.filter((item) => item.status === statusFilter)
  ), [complaints, statusFilter]);

  const center = visibleComplaints.length
    ? [visibleComplaints[0].latitude, visibleComplaints[0].longitude]
    : INDIA_CENTER;

  return (
    <section className="geo-map-card">
      <div className="geo-map-heading">
        <div>
          <p className="geo-map-eyebrow">LOCATION INSIGHTS</p>
          <h2>Geographic Complaint Heatmap</h2>
          <p className="geo-map-description">
            Complaint concentration and priority based on the GPS coordinates already stored in the system.
          </p>
        </div>
        <button type="button" className="geo-map-refresh" onClick={loadComplaints} disabled={loading}>
          {loading ? "Loading…" : "Refresh map"}
        </button>
      </div>

      <div className="geo-map-toolbar">
        <label htmlFor="geo-status-filter">Filter by status</label>
        <select
          id="geo-status-filter"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="ALL">All statuses</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="UNDER_REVIEW">Under review</option>
          <option value="ASSIGNED">Assigned</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <span className="geo-map-count">{visibleComplaints.length} mapped complaints</span>
      </div>

      {error && <div className="geo-map-error" role="alert">{error}</div>}
      {loading && <p className="geo-map-message">Loading complaint locations…</p>}
      {!loading && !error && complaints.length === 0 && (
        <p className="geo-map-message">
          No complaints with valid GPS coordinates are available for your account yet.
        </p>
      )}
      {!loading && !error && complaints.length > 0 && visibleComplaints.length === 0 && (
        <p className="geo-map-message">No complaints match the selected status.</p>
      )}

      <div className="geo-map-container">
        <MapContainer center={center} zoom={visibleComplaints.length ? 12 : 5} scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitMapToComplaints complaints={visibleComplaints} />
          <HeatLayer complaints={visibleComplaints} />
          {visibleComplaints.map((item) => (
            <CircleMarker
              key={item.complaint_id}
              center={[item.latitude, item.longitude]}
              radius={7}
              pathOptions={{ color: priorityColor(item.priority_score), fillColor: priorityColor(item.priority_score), fillOpacity: 0.85, weight: 1 }}
            >
              <Popup>
                <div className="geo-map-popup">
                  <strong>Complaint #{item.complaint_id}</strong>
                  <span>Category: {item.category}</span>
                  <span>Status: {item.status.replaceAll("_", " ")}</span>
                  <span>Priority: {item.priority_score.toFixed(1)}</span>
                  <span>Location: {item.address}, {item.city}</span>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>

      <div className="geo-map-legend" aria-label="Priority legend">
        <span><i className="priority-dot critical" /> Critical (75–100)</span>
        <span><i className="priority-dot high" /> High (50–74)</span>
        <span><i className="priority-dot medium" /> Medium (25–49)</span>
        <span><i className="priority-dot low" /> Low (0–24)</span>
      </div>
      <p className="geo-map-note">Only complaints visible to your signed-in role are shown. Complaints without valid GPS coordinates are excluded.</p>
    </section>
  );
}
