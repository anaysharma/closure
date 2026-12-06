const rawBase = (import.meta.env.VITE_API_URL || "")
  .trim()
  .replace(/\/+$/, "");

export const API_BASE = rawBase
  ? rawBase.startsWith("http://") || rawBase.startsWith("https://")
    ? rawBase
    : `https://${rawBase}`
  : "";

export const EXCEL_API = `${API_BASE}/api/excel`;

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}/api${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }
  return data;
}
