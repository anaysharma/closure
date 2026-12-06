// Client bridge for Closure360's Service Worker + IndexedDB engine
// with automatic Dedicated Web Worker fallback when Service Workers are unavailable.

const PROGRESS_CHANNEL = "closure360-progress";

let readyPromise = null;
let swControllerReady = false;
let fallbackWorker = null;
let msgCounter = 0;

function getFallbackWorker() {
  if (!fallbackWorker) {
    fallbackWorker = new Worker(
      new URL("../workers/excel.worker.js", import.meta.url),
      { type: "module" }
    );
  }
  return fallbackWorker;
}

function callWebWorker(action, payload, onProgress) {
  return new Promise((resolve, reject) => {
    const worker = getFallbackWorker();
    const id = `ww-${++msgCounter}-${Date.now()}`;

    const handleMessage = (event) => {
      const msg = event.data;
      if (!msg || msg.id !== id) return;

      if (msg.type === "PROGRESS") {
        onProgress?.(msg);
        return;
      }

      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);

      if (msg.type === "DONE") {
        resolve(msg.data);
      } else if (msg.type === "ERROR") {
        const err = new Error(msg.message || "Worker processing failed.");
        err.status = msg.status || 500;
        reject(err);
      }
    };

    const handleError = (err) => {
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      reject(new Error(err?.message || "Web Worker crashed."));
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);
    worker.postMessage({ id, action, payload });
  });
}

function sendSwMessage(message, onProgress) {
  return new Promise((resolve, reject) => {
    const controller = navigator.serviceWorker?.controller;
    if (!controller) {
      reject(new Error("Service Worker is not controlling this page."));
      return;
    }

    const channel = new MessageChannel();
    let bc = null;

    if (message.jobId && typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(PROGRESS_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev.data?.type === "PROGRESS" && ev.data?.jobId === message.jobId) {
          onProgress?.(ev.data);
        }
      };
    }

    const cleanup = () => {
      channel.port1.onmessage = null;
      channel.port1.close();
      bc?.close();
    };

    channel.port1.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === "PROGRESS") {
        onProgress?.(msg);
        return;
      }

      cleanup();
      if (msg.type === "DONE") {
        resolve(msg.data);
      } else if (msg.type === "ERROR") {
        const err = new Error(msg.message || "Service Worker processing failed.");
        err.status = msg.status || 500;
        reject(err);
      }
    };

    controller.postMessage(message, [channel.port2]);
  });
}

async function initServiceWorker() {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !window.isSecureContext
  ) {
    return false;
  }

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/"
    });

    if (registration.waiting) {
      registration.waiting.postMessage({ type: "SKIP_WAITING" });
    }

    await navigator.serviceWorker.ready;

    if (navigator.serviceWorker.controller) {
      swControllerReady = true;
      return true;
    }

    // Wait briefly for clients.claim() on very first install
    const claimed = await new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve(Boolean(navigator.serviceWorker.controller));
        }
      }, 2500);

      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(true);
          }
        },
        { once: true }
      );
    });

    swControllerReady = claimed;
    return claimed;
  } catch (error) {
    console.warn("Service Worker registration failed, using Web Worker fallback:", error);
    swControllerReady = false;
    return false;
  }
}

export function ensureWorkerReady() {
  if (!readyPromise) {
    readyPromise = initServiceWorker();
  }
  return readyPromise;
}

export async function isServiceWorkerActive() {
  await ensureWorkerReady();
  return Boolean(swControllerReady && navigator.serviceWorker?.controller);
}

export async function processExcelFileInWorker(file, onProgress) {
  const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (await isServiceWorkerActive()) {
    return sendSwMessage(
      {
        type: "PROCESS_EXCEL",
        file,
        fileName: file.name,
        jobId
      },
      onProgress
    );
  }

  return callWebWorker(
    "PROCESS_EXCEL",
    { file, fileName: file.name },
    onProgress
  );
}

export async function processSnapshotInWorker(datasetId, file) {
  const jobId = `snap-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (await isServiceWorkerActive()) {
    return sendSwMessage({
      type: "PROCESS_SNAPSHOT",
      datasetId,
      file,
      fileName: file.name,
      jobId
    });
  }

  return callWebWorker("PROCESS_SNAPSHOT", {
    datasetId,
    file,
    fileName: file.name
  });
}

async function dispatchToWebWorkerRoute(path) {
  const url = new URL(path, window.location.origin);
  const pathname = url.pathname;
  const match = pathname.match(/^\/api\/excel\/([^/]+)\/(.+)$/);

  if (!match) {
    const err = new Error("API endpoint not found.");
    err.status = 404;
    throw err;
  }

  const datasetId = decodeURIComponent(match[1]);
  const subPath = match[2];

  if (subPath === "hierarchy") {
    return { kind: "json", data: await callWebWorker("GET_HIERARCHY", { datasetId }) };
  }
  if (subPath === "summary") {
    return {
      kind: "json",
      data: await callWebWorker("GET_SUMMARY", {
        datasetId,
        level: url.searchParams.get("level") || "center",
        name:
          url.searchParams.get("name") ||
          url.searchParams.get("center") ||
          "ALL"
      })
    };
  }
  if (subPath === "groups") {
    return {
      kind: "json",
      data: await callWebWorker("GET_GROUPS", {
        datasetId,
        level: url.searchParams.get("level") || "center"
      })
    };
  }
  if (subPath === "director-report") {
    return {
      kind: "json",
      data: await callWebWorker("GET_DIRECTOR_REPORT", { datasetId })
    };
  }
  if (subPath === "senior-manager-report") {
    return {
      kind: "json",
      data: await callWebWorker("GET_SENIOR_MANAGER_REPORT", { datasetId })
    };
  }
  if (subPath === "rows") {
    return {
      kind: "json",
      data: await callWebWorker("GET_ROWS", {
        datasetId,
        query: Object.fromEntries(url.searchParams.entries())
      })
    };
  }
  if (subPath === "snapshot") {
    return {
      kind: "json",
      data: await callWebWorker("GET_SNAPSHOT", { datasetId })
    };
  }
  if (subPath === "snapshot/export") {
    const csvText = await callWebWorker("EXPORT_SNAPSHOT_CSV", {
      datasetId,
      category: url.searchParams.get("category") || "",
      statuses: url.searchParams.get("statuses") || ""
    });
    return {
      kind: "blob",
      data: new Blob(["\uFEFF" + csvText], { type: "text/csv;charset=utf-8;" })
    };
  }

  const err = new Error("API endpoint not found.");
  err.status = 404;
  throw err;
}

export async function localApiFetch(fullPath, options = {}) {
  if (await isServiceWorkerActive()) {
    return fetch(fullPath, options);
  }

  // Fallback when Service Worker is unavailable (e.g. non-secure LAN origin)
  try {
    const res = await dispatchToWebWorkerRoute(fullPath);
    if (res.kind === "blob") {
      return new Response(res.data, {
        status: 200,
        headers: { "Content-Type": "text/csv; charset=utf-8" }
      });
    }
    return new Response(JSON.stringify(res.data), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  } catch (error) {
    return new Response(
      JSON.stringify({
        success: false,
        message: error?.message || "Request failed."
      }),
      {
        status: error?.status || 500,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      }
    );
  }
}
