import { useRef, useState } from "react";
import {
  FileSpreadsheet,
  Upload,
  LoaderCircle,
  AlertCircle,
  CheckCircle2
} from "lucide-react";

import { processExcelFileInWorker } from "../services/api.js";

export default function ExcelUpload({ onUploaded }) {
  const inputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState("Preparing workbook...");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function handleFile(selectedFile) {
    setError("");
    setSuccess("");

    if (!selectedFile) return;

    if (!selectedFile.name.toLowerCase().endsWith(".xlsx")) {
      setFile(null);
      setError("Only .xlsx files are supported.");
      return;
    }

    setFile(selectedFile);
  }

  async function uploadFile() {
    if (!file || busy) return;

    setBusy(true);
    setProgress(0);
    setPhase("Starting background worker...");
    setError("");
    setSuccess("");

    try {
      const data = await processExcelFileInWorker(file, (info) => {
        if (typeof info.percent === "number") {
          setProgress(Math.max(0, Math.min(100, info.percent)));
        }
        if (info.phase) {
          setPhase(info.phase);
        }
      });

      setProgress(100);
      setPhase("Complete");
      setSuccess("Workbook processed successfully.");
      onUploaded({
        ...data,
        fileName: file.name
      });
    } catch (err) {
      setError(err?.message || "Excel processing failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="excel-upload">
      <div className="upload-heading">
        <div className="upload-heading-icon">
          <FileSpreadsheet size={24} />
        </div>

        <div>
          <h2>Upload Excel Workbook</h2>
          <p>
            Upload your operational workbook to process and analyze locally in your browser.
          </p>
        </div>
      </div>

      <div
        className="upload-dropzone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          handleFile(event.dataTransfer.files[0]);
        }}
        onClick={() => !busy && inputRef.current?.click()}
      >
        <div className="upload-icon">
          <Upload size={30} />
        </div>

        <h3>Drag & Drop your Excel file here</h3>

        <p>or click to browse files</p>

        <span>Supported format: XLSX · Streamed locally via Service Worker</span>

        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(event) => {
            handleFile(event.target.files[0]);
            event.target.value = "";
          }}
        />
      </div>

      {file && (
        <div className="selected-file">
          <FileSpreadsheet size={22} />

          <div className="selected-file-info">
            <strong>{file.name}</strong>
            <small>
              {(file.size / (1024 * 1024)).toFixed(2)} MB
            </small>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => setFile(null)}
          >
            Remove
          </button>
        </div>
      )}

      {busy && (
        <div className="upload-progress">
          <div className="progress-info">
            <span>{phase || "Processing workbook..."}</span>

            <strong>{progress}%</strong>
          </div>

          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${progress}%` }}
            />
          </div>

          <small>
            Streaming workbook in background worker. Please keep this tab open.
          </small>
        </div>
      )}

      {error && (
        <div className="upload-message error">
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      {success && (
        <div className="upload-message success">
          <CheckCircle2 size={18} />
          {success}
        </div>
      )}

      <button
        className="upload-submit"
        type="button"
        disabled={!file || busy}
        onClick={uploadFile}
      >
        {busy ? (
          <>
            <LoaderCircle className="upload-spin" size={18} />
            Processing...
          </>
        ) : (
          <>
            <Upload size={18} />
            Analyze Workbook
          </>
        )}
      </button>
    </section>
  );
}
