import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
export const MEDIA_BASE_URL = API_BASE_URL.replace(/\/api\/?$/, "");

export function getMediaUrl(relativePath) {
  if (!relativePath) return "";
  if (/^https?:\/\//i.test(relativePath)) return relativePath;
  const cleaned = String(relativePath).replace(/^\/+/, "");
  return `${MEDIA_BASE_URL}/${cleaned}`;
}

export function isPdfPath(filePath) {
  return typeof filePath === "string" && filePath.toLowerCase().endsWith(".pdf");
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { "Content-Type": "application/json" }
});

function readCookie(name) {
  const prefix = `${name}=`;
  const item = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : null;
}

api.interceptors.request.use((config) => {
  if (!["get", "head", "options"].includes((config.method || "get").toLowerCase())) {
    const csrf = readCookie("nv_csrf");
    if (csrf) config.headers["X-CSRF-Token"] = csrf;
  }
  return config;
});
