import {
  ensureWorkerReady,
  isServiceWorkerActive,
  localApiFetch,
  processExcelFileInWorker,
  processSnapshotInWorker
} from "./workerClient.js";

export const API_BASE = "";
export const EXCEL_API = "/api/excel";

export {
  ensureWorkerReady,
  isServiceWorkerActive,
  processExcelFileInWorker,
  processSnapshotInWorker
};

export async function apiFetch(url, options = {}) {
  return localApiFetch(url, options);
}

export async function apiRequest(path, options = {}) {
  const response = await localApiFetch(`/api${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }
  return data;
}
