// Closure360 client-side processing & query engine.
// Replaces all Express routes/controllers/services with streaming XLSX/CSV parsing + IndexedDB.

import {
  CATEGORY_KEYS,
  addReportMetric,
  classifyShipment,
  classifyStatus,
  cleanMainAwb,
  createGroup,
  dispatchFlag,
  emptyCategoryStats,
  emptyReportMetric,
  emptyStats,
  finalizeGroup,
  finalizeStats,
  findColumn,
  getSnapshotStatusBucket,
  normalizeAwb,
  updateGroup
} from "./closureRules.js";
import {
  deleteDatasetById,
  deletePreviousDatasets,
  forEachRowChunk,
  getDatasetMeta,
  getSnapshot,
  saveDatasetMeta,
  saveRowChunksBatch,
  saveSnapshot
} from "./idbStore.js";
import { streamRawDataSheet } from "./xlsxStreamReader.js";

const ROW_CHUNK_SIZE = 10000;
const CHUNK_FLUSH_BATCH = 4; // flush 40,000 compact rows per IndexedDB transaction

const DICT_CATEGORIES = [
  "B2C COD",
  "B2C PREPAID",
  "B2B",
  "HEAVY",
  "UNCLASSIFIED"
];
const DICT_BUCKETS = ["delivered", "pending", "dispatchMode", "other"];

function createInterner(initial = []) {
  const list = [...initial];
  const map = new Map(list.map((v, i) => [v, i]));
  return {
    list,
    intern(val) {
      let idx = map.get(val);
      if (idx === undefined) {
        idx = list.length;
        list.push(val);
        map.set(val, idx);
      }
      return idx;
    },
    indexOf(val) {
      const idx = map.get(val);
      return idx === undefined ? -1 : idx;
    }
  };
}

function getRawSheet(meta) {
  const sheet = meta?.sheets?.find(
    (s) => String(s.name).trim().toLowerCase() === "raw data"
  );
  if (!sheet) {
    const err = new Error("Raw Data sheet not found.");
    err.status = 404;
    throw err;
  }
  return sheet;
}

async function requireDatasetMeta(datasetId) {
  if (!datasetId || typeof datasetId !== "string") {
    const err = new Error("Invalid dataset ID");
    err.status = 400;
    throw err;
  }
  const meta = await getDatasetMeta(datasetId);
  if (!meta) {
    const err = new Error("Dataset not found");
    err.status = 404;
    throw err;
  }
  return meta;
}

function getGroupData(sheet, level, name) {
  if (level === "director") {
    return sheet.directorStats?.[name] || null;
  }
  if (level === "seniorManager" || level === "senior-manager") {
    return sheet.seniorManagerStats?.[name] || null;
  }
  if (level === "center") {
    return sheet.centerStats?.[name] || null;
  }
  return null;
}

export async function processExcelBlob(fileOrBlob, fileName, { onProgress } = {}) {
  const datasetId = crypto.randomUUID();
  const safeName = fileName || fileOrBlob?.name || "workbook.xlsx";

  if (!safeName.toLowerCase().endsWith(".xlsx")) {
    throw new Error("Only XLSX files are supported.");
  }

  let headers = [];
  let columnCount = 0;
  let columnIndexes = {};
  let sheetInfo = null;

  const centers = new Set();
  const directors = new Set();
  const seniorManagers = new Set();

  const overall = emptyStats();
  const categoryStats = {};
  const directorStats = {};
  const seniorManagerStats = {};
  const centerStats = {};
  const centerCategoryStats = {};

  const centersByDirector = new Map();
  const centersByManager = new Map();

  const dirInterner = createInterner();
  const smInterner = createInterner();
  const centerInterner = createInterner();
  const statusInterner = createInterner();
  const catIndexMap = new Map(DICT_CATEGORIES.map((c, i) => [c, i]));
  const bucketIndexMap = new Map(DICT_BUCKETS.map((b, i) => [b, i]));

  let currentChunkRows = [];
  let chunkIndex = 0;
  let pendingChunks = [];

  async function flushChunks(force = false) {
    if (currentChunkRows.length >= ROW_CHUNK_SIZE || (force && currentChunkRows.length > 0)) {
      pendingChunks.push({
        id: `${datasetId}:${String(chunkIndex).padStart(6, "0")}`,
        datasetId,
        chunkIndex,
        rows: currentChunkRows
      });
      chunkIndex++;
      currentChunkRows = [];
    }

    if (pendingChunks.length >= CHUNK_FLUSH_BATCH || (force && pendingChunks.length > 0)) {
      const toWrite = pendingChunks;
      pendingChunks = [];
      await saveRowChunksBatch(toWrite);
    }
  }

  try {
    await streamRawDataSheet(fileOrBlob, {
      onProgress,
      onHeader(parsedHeaders, info) {
        sheetInfo = info;
        headers = parsedHeaders;
        columnCount = parsedHeaders.length;

        columnIndexes = {
          awb: findColumn(headers, ["mwn", "awb", "waybill", "awb number"]),
          director: findColumn(headers, ["director", "director name"]),
          seniorManager: findColumn(headers, [
            "senior manager",
            "senior manager name"
          ]),
          productType: findColumn(headers, ["product_type", "product type"]),
          center: findColumn(headers, ["cs_sl"]),
          status: findColumn(headers, [
            "ss",
            "status",
            "current status",
            "shipment status"
          ]),
          payment: findColumn(headers, ["pt", "payment type"]),
          todayDispatch: findColumn(headers, [
            "today_dispatch",
            "today dispatch"
          ])
        };

        const missing = Object.entries(columnIndexes)
          .filter(([, index]) => index === -1)
          .map(([key]) => key);

        if (missing.length) {
          throw new Error(
            `Required columns missing in Raw Data: ${missing.join(", ")}`
          );
        }

        return Object.values(columnIndexes);
      },
      async onRow(values) {
        const awb = cleanMainAwb(values[columnIndexes.awb]);
        if (!awb) return;

        const director =
          String(values[columnIndexes.director] || "").trim() || "Unassigned";
        const seniorManager =
          String(values[columnIndexes.seniorManager] || "").trim() ||
          "Unassigned";
        const center =
          String(values[columnIndexes.center] || "").trim() || "Unassigned";

        const productType = values[columnIndexes.productType] || "";
        const paymentType = values[columnIndexes.payment] || "";
        const status = String(values[columnIndexes.status] || "").trim();
        const isTodayDispatch = dispatchFlag(values[columnIndexes.todayDispatch]);

        const category = classifyShipment(productType, paymentType);
        const statusBucket = classifyStatus(status);

        // Compact row tuple for IndexedDB
        currentChunkRows.push([
          awb,
          dirInterner.intern(director),
          smInterner.intern(seniorManager),
          centerInterner.intern(center),
          catIndexMap.get(category) ?? 4,
          statusInterner.intern(status),
          bucketIndexMap.get(statusBucket) ?? 3,
          isTodayDispatch ? 1 : 0
        ]);

        if (currentChunkRows.length >= ROW_CHUNK_SIZE) {
          await flushChunks(false);
        }

        directors.add(director);
        seniorManagers.add(seniorManager);
        centers.add(center);

        if (category !== "UNCLASSIFIED") {
          overall.totalAWBs++;
          overall.categories[category]++;
          if (!categoryStats[category]) {
            categoryStats[category] = emptyCategoryStats();
          }
          categoryStats[category].total++;
        } else {
          overall.categories.UNCLASSIFIED++;
        }

        if (isTodayDispatch) {
          overall.todayDispatch++;
          overall[statusBucket]++;
          if (category !== "UNCLASSIFIED") {
            if (!categoryStats[category]) {
              categoryStats[category] = emptyCategoryStats();
            }
            categoryStats[category].todayDispatch++;
            categoryStats[category][statusBucket]++;
          }
        }

        if (!directorStats[director]) directorStats[director] = createGroup();
        updateGroup(
          directorStats[director],
          category,
          statusBucket,
          isTodayDispatch
        );

        if (!seniorManagerStats[seniorManager]) {
          seniorManagerStats[seniorManager] = createGroup();
        }
        updateGroup(
          seniorManagerStats[seniorManager],
          category,
          statusBucket,
          isTodayDispatch
        );

        if (!centerStats[center]) centerStats[center] = createGroup();
        updateGroup(
          centerStats[center],
          category,
          statusBucket,
          isTodayDispatch
        );

        if (!centerCategoryStats[center]) centerCategoryStats[center] = {};
        if (category !== "UNCLASSIFIED") {
          if (!centerCategoryStats[center][category]) {
            centerCategoryStats[center][category] = emptyCategoryStats();
          }
          const cStats = centerCategoryStats[center][category];
          cStats.total++;
          if (isTodayDispatch) {
            cStats.todayDispatch++;
            cStats[statusBucket]++;
          }
        }

        // Precompute director-report and senior-manager-report structures in the same single pass
        const dKey = `${director}\u0000${center}`;
        let dEntry = centersByDirector.get(dKey);
        if (!dEntry) {
          dEntry = {
            director,
            name: center,
            categories: Object.fromEntries(
              CATEGORY_KEYS.map((k) => [k, emptyReportMetric()])
            )
          };
          centersByDirector.set(dKey, dEntry);
        }

        const smKey = `${seniorManager}\u0000${center}`;
        let smEntry = centersByManager.get(smKey);
        if (!smEntry) {
          smEntry = {
            seniorManager,
            name: center,
            categories: Object.fromEntries(
              CATEGORY_KEYS.map((k) => [k, emptyReportMetric()])
            )
          };
          centersByManager.set(smKey, smEntry);
        }

        if (isTodayDispatch && CATEGORY_KEYS.includes(category)) {
          addReportMetric(dEntry.categories[category], statusBucket);
          addReportMetric(smEntry.categories[category], statusBucket);
        }
      }
    });

    onProgress?.({ phase: "Saving dataset locally...", percent: 94 });
    await flushChunks(true);

    finalizeStats(overall);
    Object.values(categoryStats).forEach(finalizeStats);
    Object.values(directorStats).forEach(finalizeGroup);
    Object.values(seniorManagerStats).forEach(finalizeGroup);
    Object.values(centerStats).forEach(finalizeGroup);
    Object.values(centerCategoryStats).forEach((group) => {
      Object.values(group).forEach(finalizeStats);
    });

    const sortedDirectors = [...directors].sort((a, b) => a.localeCompare(b));
    const sortedSeniorManagers = [...seniorManagers].sort((a, b) =>
      a.localeCompare(b)
    );
    const sortedCenters = [...centers].sort((a, b) => a.localeCompare(b));

    const directorCenterRows = [...centersByDirector.values()].sort(
      (a, b) =>
        a.director.localeCompare(b.director) || a.name.localeCompare(b.name)
    );

    const seniorManagerCenterRows = [...centersByManager.values()].sort(
      (a, b) =>
        a.seniorManager.localeCompare(b.seniorManager) ||
        a.name.localeCompare(b.name)
    );

    const sheetObj = {
      index: sheetInfo.index,
      name: sheetInfo.name,
      rows: overall.totalAWBs,
      columns: columnCount,
      headers,
      columnIndexes,
      centers: sortedCenters,
      directors: sortedDirectors,
      seniorManagers: sortedSeniorManagers,
      metrics: overall,
      categoryStats,
      directorStats,
      seniorManagerStats,
      centerStats,
      centerCategoryStats,
      directorReport: {
        directors: sortedDirectors,
        centerRows: directorCenterRows,
        totalCenters: directorCenterRows.length,
        categories: CATEGORY_KEYS
      },
      seniorManagerReport: {
        seniorManagers: sortedSeniorManagers,
        centerRows: seniorManagerCenterRows,
        totalCenters: seniorManagerCenterRows.length,
        categories: CATEGORY_KEYS
      },
      dict: {
        directors: dirInterner.list,
        seniorManagers: smInterner.list,
        centers: centerInterner.list,
        statuses: statusInterner.list,
        categories: DICT_CATEGORIES,
        buckets: DICT_BUCKETS
      }
    };

    const metadata = {
      datasetId,
      fileName: safeName,
      createdAt: new Date().toISOString(),
      sheets: [sheetObj]
    };

    await saveDatasetMeta(metadata);

    onProgress?.({ phase: "Cleaning previous local cache...", percent: 98 });
    await deletePreviousDatasets(datasetId);

    onProgress?.({ phase: "Complete", percent: 100 });

    return {
      success: true,
      datasetId,
      message: "Workbook processed successfully",
      fileName: safeName,
      sheets: metadata.sheets.map(({ dict, directorReport, seniorManagerReport, ...rest }) => rest),
      rawSheet: {
        index: sheetObj.index,
        name: sheetObj.name,
        centers: sheetObj.centers,
        directors: sheetObj.directors,
        seniorManagers: sheetObj.seniorManagers,
        metrics: sheetObj.metrics
      }
    };
  } catch (error) {
    await deleteDatasetById(datasetId).catch(() => {});
    throw error;
  }
}

export async function getHierarchy(datasetId) {
  const meta = await requireDatasetMeta(datasetId);
  const sheet = getRawSheet(meta);
  return {
    success: true,
    directors: sheet.directors || [],
    seniorManagers: sheet.seniorManagers || [],
    centers: sheet.centers || []
  };
}

export async function getSummary(datasetId, { level = "center", name = "ALL" } = {}) {
  const meta = await requireDatasetMeta(datasetId);
  const sheet = getRawSheet(meta);

  let metrics;
  let categories;

  if (name === "ALL") {
    metrics = sheet.metrics;
    categories = sheet.categoryStats;
  } else {
    const group = getGroupData(sheet, level, name);
    metrics = group?.metrics || {
      totalAWBs: 0,
      todayDispatch: 0,
      delivered: 0,
      pending: 0,
      dispatchMode: 0,
      other: 0,
      closureRate: 0,
      categories: {}
    };
    categories = group?.categories || {};
  }

  return {
    success: true,
    level,
    name,
    sheet: sheet.name,
    metrics,
    categories
  };
}

export async function getGroups(datasetId, { level = "center" } = {}) {
  const meta = await requireDatasetMeta(datasetId);
  const sheet = getRawSheet(meta);

  let source = {};
  if (level === "director") {
    source = sheet.directorStats || {};
  } else if (level === "seniorManager" || level === "senior-manager") {
    source = sheet.seniorManagerStats || {};
  } else if (level === "center") {
    source = sheet.centerStats || {};
  } else {
    const err = new Error("Invalid grouping level.");
    err.status = 400;
    throw err;
  }

  const groups = Object.entries(source)
    .map(([name, data]) => ({
      name,
      ...data.metrics
    }))
    .sort((a, b) => b.closureRate - a.closureRate);

  return {
    success: true,
    level,
    total: groups.length,
    groups
  };
}

export async function getDirectorReport(datasetId) {
  const meta = await requireDatasetMeta(datasetId);
  const sheet = getRawSheet(meta);
  return {
    success: true,
    ...sheet.directorReport
  };
}

export async function getSeniorManagerReport(datasetId) {
  const meta = await requireDatasetMeta(datasetId);
  const sheet = getRawSheet(meta);
  return {
    success: true,
    ...sheet.seniorManagerReport
  };
}

export async function getRows(datasetId, query = {}) {
  const meta = await requireDatasetMeta(datasetId);
  const sheet = getRawSheet(meta);
  const dict = sheet.dict;

  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(250, Math.max(1, Number(query.pageSize) || 50));
  const center = String(query.center || "ALL");
  const director = String(query.director || "ALL");
  const seniorManager = String(query.seniorManager || "ALL");
  const category = String(query.category || "ALL");
  const status = String(query.status || "ALL");
  const todayOnly = String(query.todayOnly || "false") === "true";
  const search = String(query.search || "").trim().toLowerCase();

  // Resolve filter dictionary IDs for integer comparison in hot loop
  const dirFilterId =
    director === "ALL" ? -1 : dict.directors.indexOf(director);
  const smFilterId =
    seniorManager === "ALL" ? -1 : dict.seniorManagers.indexOf(seniorManager);
  const centerFilterId =
    center === "ALL" ? -1 : dict.centers.indexOf(center);
  const catFilterId =
    category === "ALL" ? -1 : dict.categories.indexOf(category);
  const bucketFilterId =
    status === "ALL" ? -1 : dict.buckets.indexOf(status);

  const impossibleFilter =
    (director !== "ALL" && dirFilterId === -1) ||
    (seniorManager !== "ALL" && smFilterId === -1) ||
    (center !== "ALL" && centerFilterId === -1) ||
    (category !== "ALL" && catFilterId === -1) ||
    (status !== "ALL" && bucketFilterId === -1);

  if (impossibleFilter) {
    return {
      success: true,
      page,
      pageSize,
      total: 0,
      totalPages: 1,
      headers: sheet.headers,
      rows: []
    };
  }

  const start = (page - 1) * pageSize;
  const rows = [];
  let total = 0;

  await forEachRowChunk(datasetId, (chunk) => {
    for (const r of chunk.rows) {
      const [awb, dIdx, smIdx, cIdx, catIdx, stIdx, bktIdx, td] = r;

      if (centerFilterId !== -1 && cIdx !== centerFilterId) continue;
      if (dirFilterId !== -1 && dIdx !== dirFilterId) continue;
      if (smFilterId !== -1 && smIdx !== smFilterId) continue;
      if (catFilterId !== -1 && catIdx !== catFilterId) continue;
      if (bucketFilterId !== -1 && bktIdx !== bucketFilterId) continue;
      if (todayOnly && td !== 1) continue;

      const rowDir = dict.directors[dIdx] || "Unassigned";
      const rowSm = dict.seniorManagers[smIdx] || "Unassigned";
      const rowCenter = dict.centers[cIdx] || "Unassigned";
      const rowCategory = dict.categories[catIdx] || "UNCLASSIFIED";
      const currentStatus = dict.statuses[stIdx] || "";
      const statusBucket = dict.buckets[bktIdx] || "other";

      if (search) {
        const hay =
          `${awb}\0${rowDir}\0${rowSm}\0${rowCenter}\0${rowCategory}\0${currentStatus}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }

      if (total >= start && rows.length < pageSize) {
        rows.push({
          awb,
          director: rowDir,
          seniorManager: rowSm,
          category: rowCategory,
          status: currentStatus,
          statusBucket,
          center: rowCenter,
          todayDispatch: td === 1
        });
      }

      total++;
    }
  });

  return {
    success: true,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    headers: sheet.headers,
    rows
  };
}

async function streamCsvRows(blobOrFile, onRow) {
  const stream = blobOrFile.stream();
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");

  let row = [];
  let value = "";
  let quoted = false;
  let pendingCr = false;
  let pendingQuote = false;

  while (true) {
    const { done, value: chunk } = await reader.read();
    if (done) break;

    const text = decoder.decode(chunk, { stream: true });
    for (let i = 0; i < text.length; i++) {
      const char = text[i];

      if (pendingCr) {
        pendingCr = false;
        if (char === "\n") continue;
      }

      if (pendingQuote) {
        pendingQuote = false;
        if (char === '"') {
          value += '"';
          continue;
        }
        quoted = false;
      }

      if (char === '"') {
        if (quoted) {
          if (i + 1 < text.length) {
            if (text[i + 1] === '"') {
              value += '"';
              i++;
            } else {
              quoted = false;
            }
          } else {
            pendingQuote = true;
          }
        } else {
          quoted = true;
        }
      } else if (char === "," && !quoted) {
        row.push(value);
        value = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r") {
          if (i + 1 < text.length) {
            if (text[i + 1] === "\n") i++;
          } else {
            pendingCr = true;
          }
        }
        row.push(value);
        if (row.some((c) => String(c).trim() !== "")) {
          onRow(row);
        }
        row = [];
        value = "";
      } else {
        value += char;
      }
    }
  }

  const tail = decoder.decode();
  if (tail) value += tail;

  if (value.length || row.length) {
    row.push(value);
    if (row.some((c) => String(c).trim() !== "")) {
      onRow(row);
    }
  }
}

export async function processSnapshotCsv(datasetId, csvBlob, fileName) {
  const meta = await requireDatasetMeta(datasetId);
  const sheet = getRawSheet(meta);
  const indexes = sheet.columnIndexes;
  const required = ["awb", "productType", "payment"];
  const missing = required.filter(
    (key) => !Number.isInteger(indexes[key]) || indexes[key] < 0
  );
  if (missing.length) {
    throw new Error(`Main Excel columns unavailable: ${missing.join(", ")}`);
  }

  const safeName = fileName || csvBlob?.name || "snapshot.csv";
  if (!safeName.toLowerCase().endsWith(".csv")) {
    throw new Error("Only CSV snapshot files are supported.");
  }

  let headers = null;
  let waybillIndex = -1;
  let statusIndex = -1;
  const latestByAwb = new Map();

  await streamCsvRows(csvBlob, (row) => {
    if (!headers) {
      headers = row.map((h) =>
        String(h ?? "").replace(/^\uFEFF/, "").trim()
      );
      const headerIndex = new Map(
        headers.map((h, i) => [h.toLowerCase(), i])
      );
      waybillIndex = headerIndex.get("waybill");
      statusIndex = headerIndex.get("current status");
      if (
        !Number.isInteger(waybillIndex) ||
        !Number.isInteger(statusIndex)
      ) {
        const err = new Error(
          'CSV must contain "Waybill" and "Current Status" columns.'
        );
        err.status = 400;
        throw err;
      }
      return;
    }

    const awb = normalizeAwb(row[waybillIndex]);
    if (!awb) return;
    latestByAwb.set(awb, {
      awb,
      status: String(row[statusIndex] ?? "").trim()
    });
  });

  if (!headers) {
    const err = new Error(
      'CSV must contain "Waybill" and "Current Status" columns.'
    );
    err.status = 400;
    throw err;
  }

  // Build master AWB -> categoryIndex map from compact IndexedDB chunks
  const masterByAwb = new Map();
  const dictCategories = sheet.dict.categories;

  await forEachRowChunk(datasetId, (chunk) => {
    for (const r of chunk.rows) {
      const awb = normalizeAwb(r[0]);
      if (!awb) continue;
      const cat = dictCategories[r[4]];
      if (cat && cat !== "UNCLASSIFIED") {
        masterByAwb.set(awb, cat);
      }
    }
  });

  const emptyMetric = () => ({
    total: 0,
    delivered: 0,
    pending: 0,
    dispatchMode: 0,
    other: 0,
    closureRate: 0
  });

  const categories = Object.fromEntries(
    CATEGORY_KEYS.map((key) => [key, emptyMetric()])
  );

  const unmatched = [];
  const matchedExportRows = [];
  let matchedCount = 0;

  for (const item of latestByAwb.values()) {
    const category = masterByAwb.get(item.awb);
    if (!category) {
      unmatched.push(item.awb);
      continue;
    }

    matchedCount++;
    const metric = categories[category];
    metric.total++;

    const bucket = getSnapshotStatusBucket(item.status);
    metric[bucket]++;
    matchedExportRows.push([item.awb, category, item.status, bucket]);
  }

  for (const metric of Object.values(categories)) {
    metric.closureRate = metric.total
      ? Number(((metric.delivered / metric.total) * 100).toFixed(2))
      : 0;
  }

  const publicSnapshot = {
    success: true,
    datasetId,
    fileName: safeName,
    uploadedAt: new Date().toISOString(),
    totalSnapshotAwbs: latestByAwb.size,
    matchedCount,
    unmatchedCount: unmatched.length,
    categories,
    unmatched
  };

  await saveSnapshot({
    ...publicSnapshot,
    matchedExportRows
  });

  return publicSnapshot;
}

export async function getLatestSnapshot(datasetId) {
  await requireDatasetMeta(datasetId);
  const record = await getSnapshot(datasetId);
  if (!record) {
    return {
      success: true,
      available: false,
      message: "No snapshot uploaded yet."
    };
  }
  const { matchedExportRows, ...publicData } = record;
  return {
    ...publicData,
    available: true
  };
}

export async function exportSnapshotCsv(datasetId, { category, statuses } = {}) {
  await requireDatasetMeta(datasetId);
  const record = await getSnapshot(datasetId);
  if (!record) {
    const err = new Error("No snapshot uploaded yet.");
    err.status = 404;
    throw err;
  }

  const allowedStatuses = new Set(
    String(statuses || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const lines = ['"Waybill","Category","Current Status","Status Bucket"'];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

  for (const [awb, rowCat, status, bucket] of record.matchedExportRows || []) {
    if (category && rowCat !== category) continue;
    if (allowedStatuses.size && !allowedStatuses.has(bucket)) continue;
    lines.push([esc(awb), esc(rowCat), esc(status), esc(bucket)].join(","));
  }

  return lines.join("\n");
}
