import express from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { randomUUID } from "node:crypto";

import {
  processExcelFile,
  classifyShipment,
  classifyStatus
} from "../services/excelProcessor.js";


// ======================================================
// SNAPSHOT CSV HELPERS
// ======================================================

function normalizeAwb(value) {
  return String(value ?? "")
    .trim()
    .replace(/^['`]+/, "")
    .replace(/\s+/g, "");
}

function parseCsvLine(line) {
  const result = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      result.push(value);
      value = "";
    } else {
      value += char;
    }
  }

  result.push(value);
  return result;
}

function parseCsvText(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(value);

      if (row.some(cell => String(cell).trim() !== "")) {
        rows.push(row);
      }

      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (value.length || row.length) {
    row.push(value);

    if (row.some(cell => String(cell).trim() !== "")) {
      rows.push(row);
    }
  }

  if (!rows.length) {
    return { headers: [], rows: [] };
  }

  const headers = rows[0].map((h, i) =>
    String(h ?? "").replace(/^\uFEFF/, "").trim()
  );

  return {
    headers,
    rows: rows.slice(1).map(values =>
      headers.map((_, index) => values[index] ?? "")
    )
  };
}

function getSnapshotStatusBucket(status) {
  const value = String(status ?? "").trim().toLowerCase();

  if (value.includes("deliver")) {
    return "delivered";
  }

  if (
    value.includes("undeliver") ||
    value.includes("pending") ||
    value.includes("in transit") ||
    value.includes("reattempt")
  ) {
    return "pending";
  }

  if (
    value.includes("dispatch") ||
    value.includes("out for delivery") ||
    value.includes("ofd")
  ) {
    return "dispatchMode";
  }

  return "other";
}


// ======================================================
// DELETE PREVIOUS DATASETS
// Keep only the latest successfully uploaded dataset
// ======================================================

function deletePreviousDatasets(uploadDirectory, currentDatasetId) {
  try {
    const folders = fs.readdirSync(uploadDirectory, {
      withFileTypes: true
    });

    for (const folder of folders) {
      if (!folder.isDirectory()) continue;

      // Do not delete temporary folder
      if (folder.name === "_temp") continue;

      // Only process UUID dataset folders
      if (!/^[a-f0-9-]{36}$/i.test(folder.name)) continue;

      // Keep the newly uploaded dataset
      if (folder.name === currentDatasetId) continue;

      const oldDatasetPath = path.join(
        uploadDirectory,
        folder.name
      );

      fs.rmSync(oldDatasetPath, {
        recursive: true,
        force: true
      });

      console.log(
        `[UPLOAD CLEANUP] Previous dataset deleted: ${folder.name}`
      );
    }

    console.log("[UPLOAD CLEANUP] Old datasets cleanup completed.");

  } catch (error) {
    console.error("[UPLOAD CLEANUP ERROR]:", error);
  }
}


// ======================================================
// ROUTES
// ======================================================

export default function excelRoutes({ uploadDirectory }) {
  const router = express.Router();

  const temp = path.join(uploadDirectory, "_temp");

  fs.mkdirSync(temp, { recursive: true });


  // ====================================================
  // MULTER - MAIN EXCEL UPLOAD
  // ====================================================

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        cb(null, temp);
      },

      filename: (_req, _file, cb) => {
        cb(null, `${randomUUID()}.xlsx`);
      }
    }),

    limits: {
      fileSize: 120 * 1024 * 1024
    },

    fileFilter: (_req, file, cb) => {
      if (
        path.extname(file.originalname).toLowerCase() !== ".xlsx"
      ) {
        return cb(
          new Error("Only XLSX files are supported.")
        );
      }

      cb(null, true);
    }
  });


  // ====================================================
  // MULTER - SNAPSHOT CSV UPLOAD
  // ====================================================

  const snapshotUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, temp),

      filename: (_req, _file, cb) => {
        cb(null, `${randomUUID()}.csv`);
      }
    }),

    limits: {
      fileSize: 50 * 1024 * 1024
    },

    fileFilter: (_req, file, cb) => {
      if (
        path.extname(file.originalname).toLowerCase() !== ".csv"
      ) {
        return cb(
          new Error("Only CSV snapshot files are supported.")
        );
      }

      cb(null, true);
    }
  });


  // ====================================================
  // DATASET LOADER
  // ====================================================

  function getDataset(id) {
    if (!/^[a-f0-9-]{36}$/i.test(id)) {
      const error = new Error("Invalid dataset ID");
      error.status = 400;
      throw error;
    }

    const dir = path.join(uploadDirectory, id);

    const metaPath = path.join(
      dir,
      "metadata.json"
    );

    if (!fs.existsSync(metaPath)) {
      const error = new Error("Dataset not found");
      error.status = 404;
      throw error;
    }

    return {
      dir,

      meta: JSON.parse(
        fs.readFileSync(metaPath, "utf8")
      )
    };
  }


  // ====================================================
  // RAW DATA SHEET
  // ====================================================

  function getRawSheet(meta) {
    const sheet = meta.sheets.find(
      s => String(s.name).trim().toLowerCase() === "raw data"
    );

    if (!sheet) {
      const error = new Error("Raw Data sheet not found.");
      error.status = 404;
      throw error;
    }

    return sheet;
  }


  // ====================================================
  // GET GROUP STATISTICS
  // ====================================================

  function getGroupData(sheet, level, name) {
    if (level === "director") {
      return sheet.directorStats?.[name] || null;
    }

    if (
      level === "seniorManager" ||
      level === "senior-manager"
    ) {
      return sheet.seniorManagerStats?.[name] || null;
    }

    if (level === "center") {
      return sheet.centerStats?.[name] || null;
    }

    return null;
  }


  // ====================================================
  // MAIN EXCEL UPLOAD
  // ====================================================

  router.post(
    "/upload",
    upload.single("file"),
    async (req, res, next) => {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Choose an XLSX file."
        });
      }

      try {
        const meta = await processExcelFile(
          req.file.path,
          uploadDirectory
        );

        const rawSheet = getRawSheet(meta);

        // Delete previous datasets only after successful processing
        deletePreviousDatasets(
          uploadDirectory,
          meta.datasetId
        );

        res.json({
          success: true,

          datasetId: meta.datasetId,

          message: "Workbook processed successfully",

          fileName: req.file.originalname,

          sheets: meta.sheets.map(
            ({ file, ...sheet }) => sheet
          ),

          rawSheet: {
            index: rawSheet.index,
            name: rawSheet.name,

            centers: rawSheet.centers,
            directors: rawSheet.directors,
            seniorManagers: rawSheet.seniorManagers,

            metrics: rawSheet.metrics
          }
        });

      } catch (error) {
        next(error);

      } finally {
        fs.rm(req.file.path, { force: true }, () => {});
      }
    }
  );
    // ======================================================
  // LIVE CLOSURE SNAPSHOT UPLOAD
  // Each upload replaces only the previous snapshot.
  // Main Excel dataset and its calculations are untouched.
  // ======================================================

  router.post(
    "/:id/snapshot",
    snapshotUpload.single("file"),
    async (req, res, next) => {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Choose a CSV snapshot file."
        });
      }

      try {
        const { dir, meta } = getDataset(req.params.id);

        const sheet = getRawSheet(meta);

        const indexes = sheet.columnIndexes;

        const required = [
          "awb",
          "productType",
          "payment"
        ];

        const missing = required.filter(key =>
          !Number.isInteger(indexes[key]) || indexes[key] < 0
        );

        if (missing.length) {
          return res.status(500).json({
            success: false,
            message: `Main Excel columns unavailable: ${missing.join(", ")}`
          });
        }

        const csvText = fs.readFileSync(
          req.file.path,
          "utf8"
        );

        const parsed = parseCsvText(csvText);

        const headerIndex = new Map(
          parsed.headers.map((header, index) => [
            header.trim().toLowerCase(),
            index
          ])
        );

        // Snapshot CSV mapping
        // Waybill = AWB
        // Current Status = Shipment status

        const waybillIndex = headerIndex.get("waybill");

        const statusIndex = headerIndex.get("current status");

        if (
          !Number.isInteger(waybillIndex) ||
          !Number.isInteger(statusIndex)
        ) {
          return res.status(400).json({
            success: false,
            message: 'CSV must contain "Waybill" and "Current Status" columns.'
          });
        }


        // ================================================
        // BUILD MAIN EXCEL AWB -> CATEGORY MAP
        // ================================================

        const masterByAwb = new Map();

        const masterStream = fs.createReadStream(
          path.join(dir, sheet.file),
          { encoding: "utf8" }
        );

        const masterRl = readline.createInterface({
          input: masterStream,
          crlfDelay: Infinity
        });

        try {
          for await (const line of masterRl) {
            if (!line) continue;

            const row = JSON.parse(line);

            const awb = normalizeAwb(
              row[indexes.awb]
            );

            if (!awb) continue;

            const category = classifyShipment(
              row[indexes.productType],
              row[indexes.payment]
            );

            if (category !== "UNCLASSIFIED") {
              masterByAwb.set(awb, category);
            }
          }

        } finally {
          masterRl.close();
          masterStream.destroy();
        }


        // ================================================
        // READ SNAPSHOT CSV
        // Keep last occurrence of each AWB
        // ================================================

        const latestByAwb = new Map();

        for (const row of parsed.rows) {
          const awb = normalizeAwb(
            row[waybillIndex]
          );

          if (!awb) continue;

          latestByAwb.set(awb, {
            awb,

            status: String(
              row[statusIndex] ?? ""
            ).trim()
          });
        }


        // ================================================
        // CATEGORY METRICS
        // ================================================

        const categoryKeys = [
          "B2C COD",
          "B2C PREPAID",
          "B2B",
          "HEAVY"
        ];

        const emptyMetric = () => ({
          total: 0,
          delivered: 0,
          pending: 0,
          dispatchMode: 0,
          other: 0,
          closureRate: 0
        });

        const categories = Object.fromEntries(
          categoryKeys.map(key => [
            key,
            emptyMetric()
          ])
        );


        // ================================================
        // MATCH SNAPSHOT AWBS WITH MAIN EXCEL
        // ================================================

        const unmatched = [];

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

          const bucket = getSnapshotStatusBucket(
            item.status
          );

          metric[bucket]++;
        }


        // ================================================
        // CALCULATE CLOSURE RATE
        // ================================================

        for (const metric of Object.values(categories)) {
          metric.closureRate = metric.total
            ? Number(
                (
                  (metric.delivered / metric.total) * 100
                ).toFixed(2)
              )
            : 0;
        }


        // ================================================
        // SNAPSHOT RESPONSE
        // ================================================

        const snapshot = {
          success: true,

          datasetId: req.params.id,

          fileName: req.file.originalname,

          uploadedAt: new Date().toISOString(),

          totalSnapshotAwbs: latestByAwb.size,

          matchedCount,

          unmatchedCount: unmatched.length,

          categories,

          unmatched
        };


        // ================================================
        // ATOMIC SNAPSHOT REPLACEMENT
        // ================================================

        const snapshotTemp = path.join(
          dir,
          `snapshot-${randomUUID()}.tmp`
        );

        const snapshotPath = path.join(
          dir,
          "live-snapshot.json"
        );

        fs.writeFileSync(
          snapshotTemp,
          JSON.stringify(snapshot),
          "utf8"
        );

        if (fs.existsSync(snapshotPath)) {
          fs.rmSync(snapshotPath, {
            force: true
          });
        }

        fs.renameSync(
          snapshotTemp,
          snapshotPath
        );

        res.json(snapshot);

      } catch (error) {
        next(error);

      } finally {
        fs.rm(req.file.path, {
          force: true
        }, () => {});
      }
    }
  );


  // ======================================================
  // GET LATEST SNAPSHOT
  // ======================================================

  router.get(
    "/:id/snapshot",
    (req, res, next) => {
      try {
        const { dir } = getDataset(req.params.id);

        const snapshotPath = path.join(
          dir,
          "live-snapshot.json"
        );

        if (!fs.existsSync(snapshotPath)) {
          return res.json({
            success: true,
            available: false,
            message: "No snapshot uploaded yet."
          });
        }

        res.json({
          ...JSON.parse(
            fs.readFileSync(snapshotPath, "utf8")
          ),

          available: true
        });

      } catch (error) {
        next(error);
      }
    }
  );
    // ====================================================
  // HIERARCHY API
  // ====================================================

  router.get(
    "/:id/hierarchy",
    (req, res, next) => {
      try {
        const { meta } = getDataset(req.params.id);

        const sheet = getRawSheet(meta);

        res.json({
          success: true,

          directors: sheet.directors || [],

          seniorManagers: sheet.seniorManagers || [],

          centers: sheet.centers || []
        });

      } catch (error) {
        next(error);
      }
    }
  );


  // ====================================================
  // SUMMARY API
  // ====================================================

  router.get(
    "/:id/summary",
    (req, res, next) => {
      try {
        const { meta } = getDataset(req.params.id);

        const sheet = getRawSheet(meta);

        const level = String(
          req.query.level || "center"
        );

        const name = String(
          req.query.name || req.query.center || "ALL"
        );

        let metrics;
        let categories;

        if (name === "ALL") {
          metrics = sheet.metrics;
          categories = sheet.categoryStats;

        } else {
          const group = getGroupData(
            sheet,
            level,
            name
          );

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

        res.json({
          success: true,

          level,
          name,

          sheet: sheet.name,

          metrics,
          categories
        });

      } catch (error) {
        next(error);
      }
    }
  );


  // ====================================================
  // GROUP SUMMARY LIST
  // ====================================================

  router.get(
    "/:id/groups",
    (req, res, next) => {
      try {
        const { meta } = getDataset(req.params.id);

        const sheet = getRawSheet(meta);

        const level = String(
          req.query.level || "center"
        );

        let source = {};

        if (level === "director") {
          source = sheet.directorStats || {};

        } else if (
          level === "seniorManager" ||
          level === "senior-manager"
        ) {
          source = sheet.seniorManagerStats || {};

        } else if (level === "center") {
          source = sheet.centerStats || {};

        } else {
          return res.status(400).json({
            success: false,
            message: "Invalid grouping level."
          });
        }

        const groups = Object.entries(source)
          .map(([name, data]) => ({
            name,
            ...data.metrics
          }))
          .sort(
            (a, b) =>
              b.closureRate - a.closureRate
          );

        res.json({
          success: true,
          level,
          total: groups.length,
          groups
        });

      } catch (error) {
        next(error);
      }
    }
  );


  // ====================================================
  // DIRECTOR -> CENTER CLOSURE REPORT
  // ====================================================

  router.get(
    "/:id/director-report",
    async (req, res, next) => {
      let stream;

      try {
        const { dir, meta } = getDataset(req.params.id);

        const sheet = getRawSheet(meta);

        const indexes = sheet.columnIndexes;

        const requiredIndexes = [
          "director",
          "center",
          "productType",
          "payment",
          "status",
          "todayDispatch"
        ];

        const missing = requiredIndexes.filter(
          key =>
            !Number.isInteger(indexes[key]) ||
            indexes[key] < 0
        );

        if (missing.length) {
          return res.status(500).json({
            success: false,
            message: `Required Raw Data columns are unavailable: ${missing.join(", ")}`
          });
        }

        const categoryKeys = [
          "B2C COD",
          "B2C PREPAID",
          "B2B",
          "HEAVY"
        ];

        const emptyMetric = () => ({
          dispatched: 0,
          delivered: 0,
          notAttempt: 0,
          pending: 0,
          other: 0
        });

        const centersByDirector = new Map();

        const directorNames = new Set();

        stream = fs.createReadStream(
          path.join(dir, sheet.file),
          { encoding: "utf8" }
        );

        const rl = readline.createInterface({
          input: stream,
          crlfDelay: Infinity
        });

        for await (const line of rl) {
          if (!line) continue;

          const row = JSON.parse(line);

          const director = String(
            row[indexes.director] ?? ""
          ).trim() || "Unassigned";

          const center = String(
            row[indexes.center] ?? ""
          ).trim() || "Unassigned";

          directorNames.add(director);

          const groupKey = JSON.stringify([
            director,
            center
          ]);

          if (!centersByDirector.has(groupKey)) {
            centersByDirector.set(groupKey, {
              director,

              name: center,

              categories: Object.fromEntries(
                categoryKeys.map(key => [
                  key,
                  emptyMetric()
                ])
              )
            });
          }

          const dispatchValue = String(
            row[indexes.todayDispatch] ?? ""
          ).trim().toLowerCase();

          const isTodayDispatch = [
            "1",
            "yes",
            "true",
            "y"
          ].includes(dispatchValue);

          if (!isTodayDispatch) continue;

          const category = classifyShipment(
            row[indexes.productType],
            row[indexes.payment]
          );

          if (!categoryKeys.includes(category)) continue;

          const statusBucket = classifyStatus(
            row[indexes.status]
          );

          const metric = centersByDirector
            .get(groupKey)
            .categories[category];

          metric.dispatched += 1;

          if (statusBucket === "delivered") {
            metric.delivered += 1;

          } else if (statusBucket === "dispatchMode") {
            metric.notAttempt += 1;

          } else if (statusBucket === "pending") {
            metric.pending += 1;

          } else {
            metric.other += 1;
          }
        }

        const centerRows = [
          ...centersByDirector.values()
        ].sort(
          (a, b) =>
            a.director.localeCompare(b.director) ||
            a.name.localeCompare(b.name)
        );

        res.json({
          success: true,

          directors: [
            ...directorNames
          ].sort((a, b) => a.localeCompare(b)),

          centerRows,

          totalCenters: centerRows.length,

          categories: categoryKeys
        });

      } catch (error) {
        next(error);

      } finally {
        stream?.destroy();
      }
    }
  );
    // ====================================================
  // SENIOR MANAGER -> CENTER CLOSURE REPORT
  // ====================================================

  router.get(
    "/:id/senior-manager-report",
    async (req, res, next) => {
      let stream;

      try {
        const { dir, meta } = getDataset(req.params.id);

        const sheet = getRawSheet(meta);

        const indexes = sheet.columnIndexes;

        const requiredIndexes = [
          "seniorManager",
          "center",
          "productType",
          "payment",
          "status",
          "todayDispatch"
        ];

        const missing = requiredIndexes.filter(
          key =>
            !Number.isInteger(indexes[key]) ||
            indexes[key] < 0
        );

        if (missing.length) {
          return res.status(500).json({
            success: false,
            message: `Required Raw Data columns are unavailable: ${missing.join(", ")}`
          });
        }

        const categoryKeys = [
          "B2C COD",
          "B2C PREPAID",
          "B2B",
          "HEAVY"
        ];

        const emptyMetric = () => ({
          dispatched: 0,
          delivered: 0,
          notAttempt: 0,
          pending: 0,
          other: 0
        });

        const centersByManager = new Map();

        const seniorManagerNames = new Set();

        stream = fs.createReadStream(
          path.join(dir, sheet.file),
          { encoding: "utf8" }
        );

        const rl = readline.createInterface({
          input: stream,
          crlfDelay: Infinity
        });

        for await (const line of rl) {
          if (!line) continue;

          const row = JSON.parse(line);

          const seniorManager = String(
            row[indexes.seniorManager] ?? ""
          ).trim() || "Unassigned";

          const center = String(
            row[indexes.center] ?? ""
          ).trim() || "Unassigned";

          seniorManagerNames.add(seniorManager);

          const groupKey = JSON.stringify([
            seniorManager,
            center
          ]);

          if (!centersByManager.has(groupKey)) {
            centersByManager.set(groupKey, {
              seniorManager,

              name: center,

              categories: Object.fromEntries(
                categoryKeys.map(key => [
                  key,
                  emptyMetric()
                ])
              )
            });
          }

          const dispatchValue = String(
            row[indexes.todayDispatch] ?? ""
          ).trim().toLowerCase();

          const isTodayDispatch = [
            "1",
            "yes",
            "true",
            "y"
          ].includes(dispatchValue);

          if (!isTodayDispatch) continue;

          const category = classifyShipment(
            row[indexes.productType],
            row[indexes.payment]
          );

          if (!categoryKeys.includes(category)) continue;

          const statusBucket = classifyStatus(
            row[indexes.status]
          );

          const metric = centersByManager
            .get(groupKey)
            .categories[category];

          metric.dispatched += 1;

          if (statusBucket === "delivered") {
            metric.delivered += 1;

          } else if (statusBucket === "dispatchMode") {
            metric.notAttempt += 1;

          } else if (statusBucket === "pending") {
            metric.pending += 1;

          } else {
            metric.other += 1;
          }
        }

        const centerRows = [
          ...centersByManager.values()
        ].sort(
          (a, b) =>
            a.seniorManager.localeCompare(b.seniorManager) ||
            a.name.localeCompare(b.name)
        );

        res.json({
          success: true,

          seniorManagers: [
            ...seniorManagerNames
          ].sort((a, b) => a.localeCompare(b)),

          centerRows,

          totalCenters: centerRows.length,

          categories: categoryKeys
        });

      } catch (error) {
        next(error);

      } finally {
        stream?.destroy();
      }
    }
  );


  // ====================================================
  // AWB ROWS API
  // ====================================================

  router.get(
    "/:id/rows",
    async (req, res, next) => {
      let stream;

      try {
        const { dir, meta } = getDataset(req.params.id);

        const sheet = getRawSheet(meta);

        const indexes = sheet.columnIndexes;

        const page = Math.max(
          1,
          Number(req.query.page) || 1
        );

        const pageSize = Math.min(
          250,
          Math.max(
            1,
            Number(req.query.pageSize) || 50
          )
        );

        const center = String(
          req.query.center || "ALL"
        );

        const director = String(
          req.query.director || "ALL"
        );

        const seniorManager = String(
          req.query.seniorManager || "ALL"
        );

        const category = String(
          req.query.category || "ALL"
        );

        const status = String(
          req.query.status || "ALL"
        );

        const todayOnly =
          String(req.query.todayOnly || "false") === "true";

        const search = String(
          req.query.search || ""
        ).trim().toLowerCase();

        stream = fs.createReadStream(
          path.join(dir, sheet.file)
        );

        const rl = readline.createInterface({
          input: stream,
          crlfDelay: Infinity
        });

        const start = (page - 1) * pageSize;

        const rows = [];

        let total = 0;

        for await (const line of rl) {
          if (!line) continue;

          const row = JSON.parse(line);

          const rowCenter =
            String(row[indexes.center] || "").trim()
            || "Unassigned";

          const rowDirector =
            String(row[indexes.director] || "").trim()
            || "Unassigned";

          const rowSeniorManager =
            String(row[indexes.seniorManager] || "").trim()
            || "Unassigned";

          const product =
            row[indexes.productType] || "";

          const payment =
            row[indexes.payment] || "";

          const rowCategory = classifyShipment(
            product,
            payment
          );

          const currentStatus =
            String(row[indexes.status] || "").trim();

          const statusBucket =
            classifyStatus(currentStatus);

          const isTodayDispatch = [
            "1",
            "yes",
            "true",
            "y"
          ].includes(
            String(row[indexes.todayDispatch] || "")
              .trim()
              .toLowerCase()
          );


          // ==============================================
          // FILTERS
          // ==============================================

          if (
            center !== "ALL" &&
            rowCenter !== center
          ) {
            continue;
          }

          if (
            director !== "ALL" &&
            rowDirector !== director
          ) {
            continue;
          }

          if (
            seniorManager !== "ALL" &&
            rowSeniorManager !== seniorManager
          ) {
            continue;
          }

          if (
            category !== "ALL" &&
            rowCategory !== category
          ) {
            continue;
          }

          if (
            status !== "ALL" &&
            statusBucket !== status
          ) {
            continue;
          }

          if (todayOnly && !isTodayDispatch) {
            continue;
          }

          if (
            search &&
            !row.some(value =>
              String(value ?? "")
                .toLowerCase()
                .includes(search)
            )
          ) {
            continue;
          }


          // ==============================================
          // PAGINATION
          // ==============================================

          if (
            total >= start &&
            rows.length < pageSize
          ) {
            rows.push({
              awb: row[indexes.awb],

              director: rowDirector,

              seniorManager: rowSeniorManager,

              category: rowCategory,

              status: currentStatus,

              statusBucket,

              center: rowCenter,

              todayDispatch: isTodayDispatch,

              values: row
            });
          }

          total++;
        }

        res.json({
          success: true,

          page,

          pageSize,

          total,

          totalPages: Math.max(
            1,
            Math.ceil(total / pageSize)
          ),

          headers: sheet.headers,

          rows
        });

      } catch (error) {
        next(error);

      } finally {
        stream?.destroy();
      }
    }
  );


  // ====================================================
  // RETURN ROUTER
  // ====================================================

  return router;
}
