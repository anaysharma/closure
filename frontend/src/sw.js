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
} from "./engine/closureEngine.js";

const CACHE_NAME = "closure360-shell-v1";
const PROGRESS_CHANNEL = "closure360-progress";

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function errorResponse(error) {
  const status = error?.status || 500;
  const message = error?.message || "Internal processing error.";
  return jsonResponse({ success: false, message }, status);
}

function postProgress(jobId, progress) {
  if (!jobId) return;
  try {
    const bc = new BroadcastChannel(PROGRESS_CHANNEL);
    bc.postMessage({ type: "PROGRESS", jobId, ...progress });
    bc.close();
  } catch {
    // ignore if BroadcastChannel unavailable
  }
}

async function extractUploadedFile(request) {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  const headerName = request.headers.get("x-file-name");
  const decodedHeaderName = headerName ? decodeURIComponent(headerName) : "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      const err = new Error("No file provided.");
      err.status = 400;
      throw err;
    }
    return {
      file,
      fileName: file.name || decodedHeaderName || "upload"
    };
  }

  const blob = await request.blob();
  if (!blob || blob.size === 0) {
    const err = new Error("No file provided.");
    err.status = 400;
    throw err;
  }
  return {
    file: blob,
    fileName: decodedHeaderName || "upload"
  };
}

async function handleApiRequest(request, url) {
  const path = url.pathname;
  const method = request.method.toUpperCase();

  try {
    if (method === "GET" && path === "/api/health") {
      return jsonResponse({
        success: true,
        app: "Closure360",
        mode: "service-worker",
        message: "Service Worker engine is running"
      });
    }

    if (method === "POST" && path === "/api/excel/upload") {
      const jobId = request.headers.get("x-job-id") || "";
      const { file, fileName } = await extractUploadedFile(request);
      if (!fileName.toLowerCase().endsWith(".xlsx")) {
        const err = new Error("Only XLSX files are supported.");
        err.status = 400;
        throw err;
      }
      const result = await processExcelBlob(file, fileName, {
        onProgress: (p) => postProgress(jobId, p)
      });
      return jsonResponse(result);
    }

    const match = path.match(/^\/api\/excel\/([^/]+)\/(.+)$/);
    if (!match) {
      return jsonResponse(
        { success: false, message: "API endpoint not found." },
        404
      );
    }

    const datasetId = decodeURIComponent(match[1]);
    const subPath = match[2];

    if (method === "GET" && subPath === "hierarchy") {
      return jsonResponse(await getHierarchy(datasetId));
    }

    if (method === "GET" && subPath === "summary") {
      const level = url.searchParams.get("level") || "center";
      const name =
        url.searchParams.get("name") ||
        url.searchParams.get("center") ||
        "ALL";
      return jsonResponse(await getSummary(datasetId, { level, name }));
    }

    if (method === "GET" && subPath === "groups") {
      const level = url.searchParams.get("level") || "center";
      return jsonResponse(await getGroups(datasetId, { level }));
    }

    if (method === "GET" && subPath === "director-report") {
      return jsonResponse(await getDirectorReport(datasetId));
    }

    if (method === "GET" && subPath === "senior-manager-report") {
      return jsonResponse(await getSeniorManagerReport(datasetId));
    }

    if (method === "GET" && subPath === "rows") {
      const query = Object.fromEntries(url.searchParams.entries());
      return jsonResponse(await getRows(datasetId, query));
    }

    if (method === "POST" && subPath === "snapshot") {
      const { file, fileName } = await extractUploadedFile(request);
      if (!fileName.toLowerCase().endsWith(".csv")) {
        const err = new Error("Only CSV snapshot files are supported.");
        err.status = 400;
        throw err;
      }
      const snapshot = await processSnapshotCsv(datasetId, file, fileName);
      return jsonResponse(snapshot);
    }

    if (method === "GET" && subPath === "snapshot") {
      return jsonResponse(await getLatestSnapshot(datasetId));
    }

    if (method === "GET" && subPath === "snapshot/export") {
      const category = url.searchParams.get("category") || "";
      const statuses = url.searchParams.get("statuses") || "";
      const csvText = await exportSnapshotCsv(datasetId, { category, statuses });
      return new Response("\uFEFF" + csvText, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="Closure360-${category.replace(/\s+/g, "-")}.csv"`,
          "Cache-Control": "no-store"
        }
      });
    }

    return jsonResponse(
      { success: false, message: "API endpoint not found." },
      404
    );
  } catch (error) {
    console.error("[SW API Error]", error);
    return errorResponse(error);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) {
    event.respondWith(handleApiRequest(event.request, url));
    return;
  }

  // Network-first cache for same-origin static assets (offline support)
  if (
    event.request.method === "GET" &&
    url.origin === self.location.origin &&
    !url.pathname.startsWith("/@") &&
    !url.pathname.includes("hot-update")
  ) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          if (event.request.mode === "navigate") {
            const fallback = await caches.match("/index.html");
            if (fallback) return fallback;
          }
          return Response.error();
        })
    );
  }
});

// Direct MessageChannel handler for zero-copy File streaming & live progress
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  const port = event.ports?.[0];

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "PING") {
    port?.postMessage({ type: "PONG" });
    return;
  }

  if (data.type === "PROCESS_EXCEL") {
    const task = (async () => {
      try {
        const result = await processExcelBlob(
          data.file,
          data.fileName || data.file?.name,
          {
            onProgress: (progress) => {
              port?.postMessage({ type: "PROGRESS", jobId: data.jobId, ...progress });
              postProgress(data.jobId, progress);
            }
          }
        );
        port?.postMessage({ type: "DONE", jobId: data.jobId, data: result });
      } catch (error) {
        port?.postMessage({
          type: "ERROR",
          jobId: data.jobId,
          message: error?.message || "Excel processing failed."
        });
      }
    })();

    event.waitUntil(task);
    return;
  }

  if (data.type === "PROCESS_SNAPSHOT") {
    const task = (async () => {
      try {
        const result = await processSnapshotCsv(
          data.datasetId,
          data.file,
          data.fileName || data.file?.name
        );
        port?.postMessage({ type: "DONE", jobId: data.jobId, data: result });
      } catch (error) {
        port?.postMessage({
          type: "ERROR",
          jobId: data.jobId,
          message: error?.message || "Snapshot processing failed."
        });
      }
    })();

    event.waitUntil(task);
  }
});
