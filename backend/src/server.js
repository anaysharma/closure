import express from "express";
import cors from "cors";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import excelRoutes from "./routes/excelRoutes.js";

// ==========================================
// APP CONFIGURATION
// ==========================================

const app = express();
const PORT = process.env.PORT || 5000;

const here = path.dirname(fileURLToPath(import.meta.url));

const uploadDirectory = process.env.VERCEL
  ? path.join(os.tmpdir(), "closure360-uploads")
  : path.resolve(here, "../uploads");

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(cors());

app.use(
  express.json({
    limit: "2mb"
  })
);

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    app: "Closure360",
    message: "Backend is running"
  });
});

// ==========================================
// EXCEL ROUTES
// ==========================================

app.use(
  "/api/excel",
  excelRoutes({
    uploadDirectory
  })
);

// ==========================================
// NOT FOUND
// ==========================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found."
  });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {
  console.error("API Error:", error);

  if (res.headersSent) {
    return next(error);
  }

  let statusCode = error.status || 500;
  let message = error.message || "Internal server error.";

  if (error.code === "LIMIT_FILE_SIZE") {
    statusCode = 413;
    message = "File size exceeds the 120 MB upload limit.";
  }

  if (error.message === "Only XLSX files are supported.") {
    statusCode = 400;
  }

  res.status(statusCode).json({
    success: false,
    message
  });
});

// ==========================================
// START SERVER
// ==========================================

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log("-----------------------------------");
    console.log("       CLOSURE360 BACKEND");
    console.log("-----------------------------------");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Health: http://localhost:${PORT}/api/health`);
    console.log("-----------------------------------");
  });
}

export default app;