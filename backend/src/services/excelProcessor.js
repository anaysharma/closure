import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";

// ==========================================
// NORMALIZATION
// ==========================================

const normalize = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");

// ==========================================
// CELL VALUE
// ==========================================

function cellText(cell) {
  if (!cell || cell.value == null) return "";

  if (cell.text) return String(cell.text).trim();

  const value = cell.value;

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "object") {
    if (value.result != null) return String(value.result).trim();
    if (value.text != null) return String(value.text).trim();

    if (Array.isArray(value.richText)) {
      return value.richText.map((item) => item.text).join("").trim();
    }

    return "";
  }

  return String(value).trim();
}

// ==========================================
// COLUMN FINDER
// ==========================================

function findColumn(headers, names) {
  const normalizedNames = names.map(normalize);

  return headers.findIndex((header) =>
    normalizedNames.includes(normalize(header))
  );
}

// ==========================================
// SHIPMENT CLASSIFICATION
// ==========================================

export function classifyShipment(productType, paymentType) {
  const product = normalize(productType);
  const payment = normalize(paymentType);

  if (product === "heavy") return "HEAVY";
  if (product === "b2b") return "B2B";

  if (product === "b2c" && payment === "cod") {
    return "B2C COD";
  }

  if (
    product === "b2c" &&
    ["pre paid", "prepaid"].includes(payment)
  ) {
    return "B2C PREPAID";
  }

  return "UNCLASSIFIED";
}

// ==========================================
// DISPATCH FLAG
// ==========================================

function dispatchFlag(value) {
  return ["1", "yes", "true", "y"].includes(normalize(value));
}

// ==========================================
// STATUS CLASSIFICATION
// ==========================================

export function classifyStatus(status) {
  const value = normalize(status);

  if (value.includes("delivered")) return "delivered";

  if (
    value.includes("pending") ||
    value.includes("in transit")
  ) {
    return "pending";
  }

  if (
    value.includes("dispatched") ||
    value.includes("dispatch")
  ) {
    return "dispatchMode";
  }

  return "other";
}

// ==========================================
// EMPTY STATISTICS
// ==========================================

function emptyStats() {
  return {
    totalAWBs: 0,
    todayDispatch: 0,
    delivered: 0,
    pending: 0,
    dispatchMode: 0,
    other: 0,
    closureRate: 0,
    categories: {
      "B2C COD": 0,
      "B2C PREPAID": 0,
      HEAVY: 0,
      B2B: 0,
      UNCLASSIFIED: 0
    }
  };
}

function emptyCategoryStats() {
  return {
    total: 0,
    todayDispatch: 0,
    delivered: 0,
    pending: 0,
    dispatchMode: 0,
    other: 0,
    closureRate: 0
  };
}

function finalizeStats(stats) {
  stats.closureRate = stats.todayDispatch
    ? Number(
        ((stats.delivered / stats.todayDispatch) * 100).toFixed(2)
      )
    : 0;

  return stats;
}

function createGroup() {
  return {
    metrics: emptyStats(),
    categories: {}
  };
}

// ==========================================
// UPDATE GROUP
// ==========================================

function updateGroup(group, category, statusBucket, isTodayDispatch) {
  const metrics = group.metrics;

  if (category !== "UNCLASSIFIED") {
    metrics.totalAWBs++;
    metrics.categories[category]++;

    group.categories[category] ||= emptyCategoryStats();
    group.categories[category].total++;
  } else {
    metrics.categories.UNCLASSIFIED++;
  }

  if (!isTodayDispatch) return;

  metrics.todayDispatch++;
  metrics[statusBucket]++;

  if (category !== "UNCLASSIFIED") {
    const categoryStats = group.categories[category];

    categoryStats.todayDispatch++;
    categoryStats[statusBucket]++;
  }
}

function finalizeGroup(group) {
  finalizeStats(group.metrics);

  Object.values(group.categories).forEach(finalizeStats);

  return group;
}

// ==========================================
// MAIN EXCEL PROCESSOR
// ==========================================

export async function processExcelFile(filePath, uploadDirectory) {
  const datasetId = randomUUID();

  const dir = path.join(uploadDirectory, datasetId);

  fs.mkdirSync(dir, { recursive: true });

  const sheets = [];
  let rawDataFound = false;

  try {
    const workbook = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
      worksheets: "emit",
      sharedStrings: "cache",
      hyperlinks: "ignore",
      styles: "ignore",
      entries: "ignore"
    });

    let originalSheetIndex = 0;

    for await (const ws of workbook) {
      const currentSheetIndex = originalSheetIndex++;

      if (normalize(ws.name) !== "raw data") {
        console.log(`Skipping sheet: ${ws.name}`);
        continue;
      }

      rawDataFound = true;

      const filename = `sheet-${currentSheetIndex}.jsonl`;
      const outputPath = path.join(dir, filename);

      const output = fs.createWriteStream(outputPath, {
        encoding: "utf8"
      });

      let headers = [];
      let columnCount = 0;
      let headerRead = false;
      let columnIndexes = {};

      const centers = new Set();
      const directors = new Set();
      const seniorManagers = new Set();

      const overall = emptyStats();
      const categoryStats = {};

      const directorStats = {};
      const seniorManagerStats = {};
      const centerStats = {};
      const centerCategoryStats = {};

      try {
        for await (const row of ws) {

          // HEADER ROW
          if (!headerRead) {
            columnCount = Math.max(
              row.cellCount || 0,
              row.actualCellCount || 0
            );

            headers = Array.from(
              { length: columnCount },
              (_, index) => cellText(row.getCell(index + 1))
            );

            headerRead = true;

            columnIndexes = {
              awb: findColumn(headers, [
                "mwn",
                "awb",
                "waybill",
                "awb number"
              ]),

              director: findColumn(headers, [
                "director",
                "director name"
              ]),

              seniorManager: findColumn(headers, [
                "senior manager",
                "senior manager name"
              ]),

              productType: findColumn(headers, [
                "product_type",
                "product type"
              ]),

              center: findColumn(headers, ["cs_sl"]),

              status: findColumn(headers, [
                "ss",
                "status",
                "current status",
                "shipment status"
              ]),

              payment: findColumn(headers, [
                "pt",
                "payment type"
              ]),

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

            continue;
          }

          // ==========================================
          // ROW VALUES
          // ==========================================

          const values = Array.from(
            { length: columnCount },
            (_, index) => cellText(row.getCell(index + 1))
          );

          if (values.every((value) => !value.trim())) continue;

          // ==========================================
          // AWB NORMALIZATION
          // ONLY REMOVE LEADING BACKTICK
          // DO NOT MODIFY ANY DIGIT
          // ==========================================

          const awbColumn = columnIndexes.awb;

          const awb = String(values[awbColumn] || "")
            .trim()
            .replace(/^`+/, "");

          if (!awb) continue;

          // Save clean AWB in the original row array
          values[awbColumn] = awb;

          // ==========================================
          // OTHER COLUMN VALUES
          // ==========================================

          const director =
            String(values[columnIndexes.director] || "").trim() ||
            "Unassigned";

          const seniorManager =
            String(values[columnIndexes.seniorManager] || "").trim() ||
            "Unassigned";

          const center =
            String(values[columnIndexes.center] || "").trim() ||
            "Unassigned";

          const productType = values[columnIndexes.productType] || "";
          const paymentType = values[columnIndexes.payment] || "";
          const status = values[columnIndexes.status] || "";

          const isTodayDispatch = dispatchFlag(
            values[columnIndexes.todayDispatch]
          );

          const category = classifyShipment(productType, paymentType);
          const statusBucket = classifyStatus(status);

          // ==========================================
          // SAVE ROW WITH NORMALIZED AWB
          // ==========================================

          if (!output.write(JSON.stringify(values) + "\n")) {
            await once(output, "drain");
          }

          // ==========================================
          // GROUP NAMES
          // ==========================================

          directors.add(director);
          seniorManagers.add(seniorManager);
          centers.add(center);

          // ==========================================
          // OVERALL STATISTICS
          // ==========================================

          if (category !== "UNCLASSIFIED") {
            overall.totalAWBs++;
            overall.categories[category]++;

            categoryStats[category] ||= emptyCategoryStats();
            categoryStats[category].total++;
          } else {
            overall.categories.UNCLASSIFIED++;
          }

          if (isTodayDispatch) {
            overall.todayDispatch++;
            overall[statusBucket]++;

            if (category !== "UNCLASSIFIED") {
              categoryStats[category] ||= emptyCategoryStats();
              categoryStats[category].todayDispatch++;
              categoryStats[category][statusBucket]++;
            }
          }

          // ==========================================
          // DIRECTOR
          // ==========================================

          directorStats[director] ||= createGroup();

          updateGroup(
            directorStats[director],
            category,
            statusBucket,
            isTodayDispatch
          );

          // ==========================================
          // SENIOR MANAGER
          // ==========================================

          seniorManagerStats[seniorManager] ||= createGroup();

          updateGroup(
            seniorManagerStats[seniorManager],
            category,
            statusBucket,
            isTodayDispatch
          );

          // ==========================================
          // CENTER - cs_sl
          // ==========================================

          centerStats[center] ||= createGroup();

          updateGroup(
            centerStats[center],
            category,
            statusBucket,
            isTodayDispatch
          );

          // ==========================================
          // CENTER CATEGORY
          // ==========================================

          centerCategoryStats[center] ||= {};

          if (category !== "UNCLASSIFIED") {
            centerCategoryStats[center][category] ||= emptyCategoryStats();

            const stats = centerCategoryStats[center][category];

            stats.total++;

            if (isTodayDispatch) {
              stats.todayDispatch++;
              stats[statusBucket]++;
            }
          }
        }
      } finally {
        output.end();
        await once(output, "close");
      }

      // ==========================================
      // FINALIZE
      // ==========================================

      finalizeStats(overall);

      Object.values(categoryStats).forEach(finalizeStats);
      Object.values(directorStats).forEach(finalizeGroup);
      Object.values(seniorManagerStats).forEach(finalizeGroup);
      Object.values(centerStats).forEach(finalizeGroup);

      Object.values(centerCategoryStats).forEach((group) => {
        Object.values(group).forEach(finalizeStats);
      });

      // ==========================================
      // SAVE SHEET METADATA
      // ==========================================

      sheets.push({
        index: currentSheetIndex,
        name: ws.name,
        file: filename,
        rows: overall.totalAWBs,
        columns: columnCount,
        headers,
        columnIndexes,
        centers: [...centers].sort(),
        directors: [...directors].sort(),
        seniorManagers: [...seniorManagers].sort(),
        metrics: overall,
        categoryStats,
        directorStats,
        seniorManagerStats,
        centerStats,
        centerCategoryStats
      });

      console.log("Raw Data processed:", {
        directors: directors.size,
        seniorManagers: seniorManagers.size,
        centers: centers.size,
        todayDispatch: overall.todayDispatch
      });
    }

    if (!rawDataFound || !sheets.length) {
      throw new Error("Raw Data sheet not found.");
    }

    // ==========================================
    // SAVE METADATA
    // ==========================================

    const metadata = {
      datasetId,
      createdAt: new Date().toISOString(),
      sheets
    };

    fs.writeFileSync(
      path.join(dir, "metadata.json"),
      JSON.stringify(metadata)
    );

    return metadata;

  } catch (error) {
    fs.rmSync(dir, {
      recursive: true,
      force: true
    });

    console.error("Excel processing failed:", error);

    throw error;
  }
}

// ==========================================
// CONTROLLER COMPATIBILITY
// ==========================================

export const processWorkbook = processExcelFile;