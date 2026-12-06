// IndexedDB persistence layer for Closure360.
// Accessible from Window, Dedicated Web Workers, and Service Workers.

const DB_NAME = "closure360-db";
const DB_VERSION = 1;

const STORE_DATASETS = "datasets";
const STORE_ROW_CHUNKS = "rowChunks";
const STORE_SNAPSHOTS = "snapshots";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORE_DATASETS)) {
        db.createObjectStore(STORE_DATASETS, { keyPath: "datasetId" });
      }

      if (!db.objectStoreNames.contains(STORE_ROW_CHUNKS)) {
        const chunkStore = db.createObjectStore(STORE_ROW_CHUNKS, {
          keyPath: "id"
        });
        chunkStore.createIndex("byDataset", "datasetId", { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: "datasetId" });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error("Failed to open IndexedDB."));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted."));
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB request failed."));
  });
}

export async function getDatasetMeta(datasetId) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_DATASETS, "readonly");
    return await reqPromise(tx.objectStore(STORE_DATASETS).get(datasetId));
  } finally {
    db.close();
  }
}

export async function saveDatasetMeta(meta) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_DATASETS, "readwrite");
    tx.objectStore(STORE_DATASETS).put(meta);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function saveRowChunksBatch(chunks) {
  if (!chunks.length) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_ROW_CHUNKS, "readwrite");
    const store = tx.objectStore(STORE_ROW_CHUNKS);
    for (const chunk of chunks) {
      store.put(chunk);
    }
    await txDone(tx);
  } finally {
    db.close();
  }
}

/**
 * Iterate over row chunks for a dataset one chunk at a time using a cursor,
 * keeping memory bounded even for hundreds of thousands of rows.
 */
export async function forEachRowChunk(datasetId, visitor) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_ROW_CHUNKS, "readonly");
    const index = tx.objectStore(STORE_ROW_CHUNKS).index("byDataset");
    const range = IDBKeyRange.only(datasetId);

    await new Promise((resolve, reject) => {
      const req = index.openCursor(range);
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (!cursor) {
          resolve();
          return;
        }
        const shouldContinue = visitor(cursor.value);
        if (shouldContinue === false) {
          resolve();
          return;
        }
        cursor.continue();
      };
      req.onerror = () =>
        reject(req.error || new Error("Failed to iterate row chunks."));
    });
  } finally {
    db.close();
  }
}

export async function deleteDatasetById(datasetId) {
  const db = await openDb();
  try {
    const tx = db.transaction(
      [STORE_DATASETS, STORE_ROW_CHUNKS, STORE_SNAPSHOTS],
      "readwrite"
    );

    tx.objectStore(STORE_DATASETS).delete(datasetId);
    tx.objectStore(STORE_SNAPSHOTS).delete(datasetId);

    const chunkStore = tx.objectStore(STORE_ROW_CHUNKS);
    const index = chunkStore.index("byDataset");
    const keys = await reqPromise(index.getAllKeys(IDBKeyRange.only(datasetId)));
    for (const key of keys) {
      chunkStore.delete(key);
    }

    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function deletePreviousDatasets(keepDatasetId) {
  const db = await openDb();
  try {
    const tx = db.transaction(
      [STORE_DATASETS, STORE_ROW_CHUNKS, STORE_SNAPSHOTS],
      "readwrite"
    );

    const datasetStore = tx.objectStore(STORE_DATASETS);
    const chunkStore = tx.objectStore(STORE_ROW_CHUNKS);
    const snapshotStore = tx.objectStore(STORE_SNAPSHOTS);
    const chunkIndex = chunkStore.index("byDataset");

    const allIds = await reqPromise(datasetStore.getAllKeys());
    for (const id of allIds) {
      if (id === keepDatasetId) continue;
      datasetStore.delete(id);
      snapshotStore.delete(id);
      const chunkKeys = await reqPromise(
        chunkIndex.getAllKeys(IDBKeyRange.only(id))
      );
      for (const k of chunkKeys) {
        chunkStore.delete(k);
      }
    }

    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function getSnapshot(datasetId) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, "readonly");
    return await reqPromise(tx.objectStore(STORE_SNAPSHOTS).get(datasetId));
  } finally {
    db.close();
  }
}

export async function saveSnapshot(snapshotRecord) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, "readwrite");
    tx.objectStore(STORE_SNAPSHOTS).put(snapshotRecord);
    await txDone(tx);
  } finally {
    db.close();
  }
}
