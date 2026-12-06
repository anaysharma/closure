import {
  exportSnapshotCsv,
  getDirectorReport,
  getGroups,
  getHierarchy,
  getLatestSnapshot,
  getRows,
  getSeniorManagerReport,
  getSummary,
  processExcelBlob,
  processSnapshotCsv
} from "../engine/closureEngine.js";

self.addEventListener("message", async (event) => {
  const { id, action, payload } = event.data || {};
  if (!id) return;

  try {
    let result;
    switch (action) {
      case "PROCESS_EXCEL":
        result = await processExcelBlob(payload.file, payload.fileName, {
          onProgress: (progress) => {
            self.postMessage({ type: "PROGRESS", id, ...progress });
          }
        });
        break;
      case "PROCESS_SNAPSHOT":
        result = await processSnapshotCsv(
          payload.datasetId,
          payload.file,
          payload.fileName
        );
        break;
      case "GET_HIERARCHY":
        result = await getHierarchy(payload.datasetId);
        break;
      case "GET_SUMMARY":
        result = await getSummary(payload.datasetId, payload);
        break;
      case "GET_GROUPS":
        result = await getGroups(payload.datasetId, payload);
        break;
      case "GET_DIRECTOR_REPORT":
        result = await getDirectorReport(payload.datasetId);
        break;
      case "GET_SENIOR_MANAGER_REPORT":
        result = await getSeniorManagerReport(payload.datasetId);
        break;
      case "GET_ROWS":
        result = await getRows(payload.datasetId, payload.query);
        break;
      case "GET_SNAPSHOT":
        result = await getLatestSnapshot(payload.datasetId);
        break;
      case "EXPORT_SNAPSHOT_CSV":
        result = await exportSnapshotCsv(payload.datasetId, payload);
        break;
      default:
        throw new Error(`Unknown worker action: ${action}`);
    }

    self.postMessage({ type: "DONE", id, data: result });
  } catch (error) {
    self.postMessage({
      type: "ERROR",
      id,
      status: error?.status || 500,
      message: error?.message || "Worker processing failed."
    });
  }
});
