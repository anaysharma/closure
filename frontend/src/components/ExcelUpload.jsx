import { useRef, useState } from "react";
import {
  FileSpreadsheet,
  Upload,
  LoaderCircle,
  AlertCircle,
  CheckCircle2
} from "lucide-react";

import { EXCEL_API as API } from "../services/api.js";

export default function ExcelUpload({ onUploaded }) {
  const inputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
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

  function uploadFile() {
    if (!file || busy) return;

    setBusy(true);
    setProgress(0);
    setError("");
    setSuccess("");

    const formData = new FormData();
    formData.append("file", file);

    const xhr = new XMLHttpRequest();

    xhr.open("POST", `${API}/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        setProgress(
          Math.round((event.loaded / event.total) * 100)
        );
      }
    };

    xhr.onload = () => {
      setBusy(false);

      let data = {};

      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        setError("Invalid response received from server.");
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300 && data.success) {
        setSuccess("Workbook processed successfully.");
        onUploaded({
          ...data,
          fileName: file.name
        });
      } else {
        setError(data.message || "Excel upload failed.");
      }
    };

    xhr.onerror = () => {
      setBusy(false);
      setError("Backend connection failed. Check your server.");
    };

    xhr.send(formData);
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
            Upload your operational workbook to start closure analysis.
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

        <span>Supported format: XLSX · Maximum size: 120 MB</span>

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
            <span>
              {progress === 100
                ? "Processing workbook..."
                : "Uploading workbook..."}
            </span>

            <strong>{progress}%</strong>
          </div>

          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${progress}%` }}
            />
          </div>

          <small>
            Please keep this page open while processing.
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
            Upload & Analyze
          </>
        )}
      </button>
    </section>
  );
}