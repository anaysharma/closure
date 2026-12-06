import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Radio,
  ChartNoAxesCombined,
  Upload,
  RefreshCw,
  FileSpreadsheet,
  CheckCircle2,
  Clock3,
  AlertCircle,
  Package,
  Search,
  Copy,
  Check,
  Download,
  ArrowUpRight,
  Zap,
  CircleDot,
  X
} from "lucide-react";

import { EXCEL_API as API_BASE } from "../services/api.js";
const CATEGORY_ORDER = ["B2C COD", "B2C PREPAID", "B2B", "HEAVY"];

const CATEGORY_META = {
  "B2C COD": { color: "#a78bfa", soft: "rgba(167,139,250,.13)" },
  "B2C PREPAID": { color: "#38bdf8", soft: "rgba(56,189,248,.13)" },
  B2B: { color: "#fbbf24", soft: "rgba(251,191,36,.13)" },
  HEAVY: { color: "#fb7185", soft: "rgba(251,113,133,.13)" }
};

const STATUS_META = [
  { key: "delivered", label: "Delivered", color: "#4ade80" },
  { key: "pending", label: "Pending", color: "#fbbf24" },
  { key: "dispatchMode", label: "Dispatch Mode", color: "#60a5fa" },
  { key: "other", label: "Other", color: "#a1a1aa" }
];

const EMPTY_SNAPSHOT = {
  available: false,
  categories: {},
  totalSnapshotAwbs: 0,
  matchedCount: 0,
  unmatchedCount: 0,
  uploadedAt: null,
  unmatched: []
};

const number = value => Number(value || 0).toLocaleString("en-IN");

function formatDate(value) {
  if (!value) return "Not uploaded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function Metric({ label, value, color }) {
  return (
    <div className="lc-status-metric">
      <span><i style={{ background: color }} />{label}</span>
      <strong>{number(value)}</strong>
    </div>
  );
}

function SummaryCard({ label, value, note, icon: Icon, tone, accent }) {
  return (
    <article className={`lc-summary-card ${tone || ""}`}>
      <div className="lc-summary-top">
        <span>{label}</span>
        <div className="lc-summary-icon"><Icon size={19} /></div>
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
      <div className="lc-card-glow" style={{ background: accent }} />
    </article>
  );
}

export default function LiveClosure({ datasetId, dataset }) {
  const fileRef = useRef(null);
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloadMenuCategory, setDownloadMenuCategory] = useState(null);
  const [selectedExportStatuses, setSelectedExportStatuses] = useState(["delivered", "pending", "dispatchMode", "other"]);
  const [exporting, setExporting] = useState(false);

  const activeDatasetId = datasetId || dataset?.datasetId;

  const loadSnapshot = async () => {
    if (!activeDatasetId) {
      setSnapshot(EMPTY_SNAPSHOT);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(
        `${API_BASE}/${encodeURIComponent(activeDatasetId)}/snapshot`
      );
      const data = await response.json();
      if (!response.ok || data.success === false) {
        throw new Error(data.message || "Unable to load snapshot.");
      }
      setSnapshot(data.available ? data : EMPTY_SNAPSHOT);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to load snapshot.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSnapshot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDatasetId]);

  const uploadFile = async file => {
    if (!file) return;
    if (!activeDatasetId) {
      setError("Please upload/select the Main Excel dataset first.");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please select a CSV file.");
      return;
    }

    setUploading(true);
    setError("");
    setSuccess("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(
        `${API_BASE}/${encodeURIComponent(activeDatasetId)}/snapshot`,
        { method: "POST", body: formData }
      );
      const data = await response.json();

      if (!response.ok || data.success === false) {
        throw new Error(data.message || "Snapshot upload failed.");
      }

      setSnapshot({ ...data, available: true });
      setSearch("");
      setSuccess(
        `Snapshot updated successfully · ${number(data.matchedCount)} AWBs matched`
      );
    } catch (err) {
      setError(err.message || "Snapshot upload failed.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleUpload = event => uploadFile(event.target.files?.[0]);

  const totals = useMemo(() => CATEGORY_ORDER.reduce((acc, key) => {
    const item = snapshot.categories?.[key] || {};
    acc.total += Number(item.total || 0);
    acc.delivered += Number(item.delivered || 0);
    acc.pending += Number(item.pending || 0);
    acc.dispatchMode += Number(item.dispatchMode || 0);
    acc.other += Number(item.other || 0);
    return acc;
  }, {
    total: 0,
    delivered: 0,
    pending: 0,
    dispatchMode: 0,
    other: 0
  }), [snapshot]);

  const overallClosure = totals.total
    ? (totals.delivered / totals.total) * 100
    : 0;

  const unmatched = Array.isArray(snapshot.unmatched)
    ? snapshot.unmatched
    : [];

  const filteredUnmatched = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query
      ? unmatched.filter(awb => String(awb).toLowerCase().includes(query))
      : unmatched;
  }, [unmatched, search]);

  const copyUnmatched = async () => {
    if (!unmatched.length) return;
    try {
      await navigator.clipboard.writeText(unmatched.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Clipboard access is unavailable in this browser.");
    }
  };

  const downloadUnmatched = () => {
    if (!unmatched.length) return;
    const blob = new Blob(["AWB\n", ...unmatched.map(x => `${x}\n`)], {
      type: "text/csv;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "closure360-unmatched-awbs.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const toggleExportStatus = key => {
    setSelectedExportStatuses(current =>
      current.includes(key) ? current.filter(item => item !== key) : [...current, key]
    );
  };

  const downloadCategoryData = async category => {
    if (!activeDatasetId || !selectedExportStatuses.length) {
      setError("Select at least one shipment status to download.");
      return;
    }
    setExporting(true);
    setError("");
    try {
      const params = new URLSearchParams({
        category,
        statuses: selectedExportStatuses.join(",")
      });
      const response = await fetch(
        `${API_BASE}/${encodeURIComponent(activeDatasetId)}/snapshot/export?${params}`
      );
      if (!response.ok) {
        let message = "Snapshot export API is not available in backend.";
        try { const data = await response.json(); message = data.message || message; } catch {}
        throw new Error(message);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `Closure360-${category.replace(/\\s+/g, "-")}-${selectedExportStatuses.join("-")}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setDownloadMenuCategory(null);
    } catch (err) {
      setError(err.message || "Unable to download category data.");
    } finally {
      setExporting(false);
    }
  };


  const onDrop = event => {
    event.preventDefault();
    setDragging(false);
    uploadFile(event.dataTransfer.files?.[0]);
  };

  return (
    <div className="overview-page live-closure-page">
      <style>{`
        .live-closure-page {
          --lc-panel: rgba(18, 15, 35, .72);
          --lc-border: rgba(168, 85, 247, .20);
          --lc-muted: #a8a3b8;
          color: var(--text-primary, #f4f0ff);
          min-width: 0;
        }
        .live-closure-page * { box-sizing: border-box; }
        .live-closure-page .lc-hero {
          position: relative; overflow: hidden; isolation: isolate;
          display:flex; align-items:center; justify-content:space-between;
          gap:24px; min-height:205px; padding:30px 34px;
          border:1px solid rgba(168,85,247,.27);
          border-radius:22px;
          background:
            radial-gradient(ellipse at 85% 20%, rgba(147,51,234,.27), transparent 42%),
            linear-gradient(115deg, rgba(33,20,61,.96), rgba(17,18,39,.94));
          box-shadow: 0 18px 55px rgba(0,0,0,.18), inset 0 1px rgba(255,255,255,.06);
        }
        .live-closure-page .lc-hero::after {
          content:""; position:absolute; inset:auto -5% -115px 38%; height:190px;
          background:radial-gradient(ellipse,rgba(139,92,246,.22),transparent 68%);
          z-index:-1; pointer-events:none;
        }
        .live-closure-page .lc-hero-content { min-width:0; }
        .live-closure-page .lc-eyebrow {
          display:inline-flex; align-items:center; gap:8px; padding:7px 11px;
          border:1px solid rgba(196,181,253,.24); border-radius:999px;
          color:#d8b4fe; background:rgba(139,92,246,.12);
          font-size:10px; font-weight:800; letter-spacing:1.35px;
        }
        .live-closure-page .lc-eyebrow-dot {
          width:7px;height:7px;border-radius:50%;background:#a78bfa;
          box-shadow:0 0 12px #a78bfa;
        }
        .live-closure-page .lc-hero h2 {
          margin:15px 0 7px; font-size:clamp(25px,3vw,34px);
          line-height:1.1; letter-spacing:.5px; font-weight:850;
        }
        .live-closure-page .lc-hero p {
          margin:0; max-width:610px; color:#bcb5d0;
          font-size:13px; line-height:1.65;
        }
        .live-closure-page .lc-hero-meta {
          display:flex; flex-wrap:wrap; gap:8px 17px; margin-top:17px;
          color:#c4bdd4; font-size:11px;
        }
        .live-closure-page .lc-hero-meta span { display:inline-flex;align-items:center;gap:6px; }
        .live-closure-page .lc-hero-art {
          flex:0 0 125px; width:125px;height:125px;display:grid;place-items:center;
          border:1px solid rgba(196,181,253,.2);border-radius:30px;
          color:#c4b5fd;background:linear-gradient(145deg,rgba(139,92,246,.19),rgba(59,35,104,.12));
          box-shadow:0 0 55px rgba(139,92,246,.15),inset 0 1px rgba(255,255,255,.1);
          transform:rotate(3deg);
        }
        .live-closure-page .lc-toolbar {
          display:flex;align-items:center;justify-content:space-between;gap:18px;
          margin:23px 0 15px;flex-wrap:wrap;
        }
        .live-closure-page .lc-section-title { margin:0;font-size:16px;font-weight:750; }
        .live-closure-page .lc-section-sub { margin:5px 0 0;color:var(--lc-muted);font-size:12px; }
        .live-closure-page .lc-actions { display:flex;gap:9px;align-items:center;flex-wrap:wrap; }
        .live-closure-page .lc-btn {
          min-height:41px;padding:0 14px;border-radius:11px;
          display:inline-flex;align-items:center;justify-content:center;gap:8px;
          border:1px solid rgba(167,139,250,.28);background:rgba(139,92,246,.09);
          color:inherit;font:inherit;font-size:12px;font-weight:700;cursor:pointer;
          transition:transform .18s ease,border-color .18s ease,background .18s ease;
        }
        .live-closure-page .lc-btn:hover:not(:disabled) {
          transform:translateY(-1px);border-color:rgba(196,181,253,.65);
          background:rgba(139,92,246,.17);
        }
        .live-closure-page .lc-btn:disabled { opacity:.48;cursor:not-allowed; }
        .live-closure-page .lc-btn-primary {
          color:#fff;border-color:transparent;
          background:linear-gradient(120deg,#7c3aed,#9333ea);
          box-shadow:0 7px 22px rgba(124,58,237,.24);
        }
        .live-closure-page .lc-btn-primary:hover:not(:disabled) {
          background:linear-gradient(120deg,#8b5cf6,#a855f7);
        }
        .live-closure-page .lc-upload-zone {
          position:relative;display:flex;align-items:center;gap:14px;
          padding:15px 17px;border:1px dashed rgba(167,139,250,.38);
          border-radius:15px;background:linear-gradient(100deg,rgba(139,92,246,.07),rgba(56,189,248,.025));
          transition:border-color .2s,background .2s;
        }
        .live-closure-page .lc-upload-zone.is-dragging {
          border-color:#c4b5fd;background:rgba(139,92,246,.16);
        }
        .live-closure-page .lc-upload-icon {
          width:43px;height:43px;flex:0 0 43px;display:grid;place-items:center;
          border-radius:12px;color:#c4b5fd;background:rgba(139,92,246,.16);
        }
        .live-closure-page .lc-upload-copy { min-width:0;flex:1; }
        .live-closure-page .lc-upload-copy strong { display:block;font-size:12px; }
        .live-closure-page .lc-upload-copy span { display:block;margin-top:4px;color:var(--lc-muted);font-size:11px;line-height:1.45; }
        .live-closure-page .lc-alert {
          display:flex;align-items:flex-start;gap:9px;padding:11px 13px;
          border-radius:11px;margin:12px 0;font-size:12px;line-height:1.5;
        }
        .live-closure-page .lc-alert.error { color:#fecaca;background:rgba(239,68,68,.09);border:1px solid rgba(248,113,113,.23); }
        .live-closure-page .lc-alert.success { color:#bbf7d0;background:rgba(34,197,94,.08);border:1px solid rgba(74,222,128,.2); }
        .live-closure-page .lc-summary-grid {
          display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin:19px 0;
        }
        .live-closure-page .lc-summary-card {
          position:relative;overflow:hidden;min-width:0;padding:17px 18px;
          border:1px solid var(--lc-border);border-radius:16px;
          background:linear-gradient(145deg,rgba(30,25,51,.78),rgba(18,17,35,.78));
          box-shadow:inset 0 1px rgba(255,255,255,.035);
        }
        .live-closure-page .lc-summary-top { display:flex;align-items:center;justify-content:space-between;gap:8px; }
        .live-closure-page .lc-summary-top>span { color:#b8b1c9;font-size:11px;font-weight:650; }
        .live-closure-page .lc-summary-icon {
          width:32px;height:32px;display:grid;place-items:center;border-radius:10px;
          color:#c4b5fd;background:rgba(139,92,246,.14);
        }
        .live-closure-page .lc-summary-card strong {
          position:relative;z-index:1;display:block;margin-top:13px;
          font-size:clamp(22px,2.3vw,29px);line-height:1.1;font-weight:850;letter-spacing:-.5px;
        }
        .live-closure-page .lc-summary-card small {
          position:relative;z-index:1;display:block;margin-top:7px;color:#928ba5;font-size:10px;
        }
        .live-closure-page .lc-card-glow {
          position:absolute;width:95px;height:95px;right:-35px;bottom:-55px;
          filter:blur(27px);opacity:.32;border-radius:50%;pointer-events:none;
        }
        .live-closure-page .lc-section-heading {
          display:flex;align-items:end;justify-content:space-between;gap:12px;
          margin:25px 0 13px;
        }
        .live-closure-page .lc-section-heading h3 { margin:0;font-size:15px;font-weight:780; }
        .live-closure-page .lc-section-heading p { margin:5px 0 0;color:var(--lc-muted);font-size:11px; }
        .live-closure-page .lc-overall-strip {
          display:grid;grid-template-columns:minmax(0,1.2fr) repeat(4,minmax(0,1fr));
          gap:0;overflow:hidden;border:1px solid var(--lc-border);border-radius:15px;
          background:rgba(21,19,39,.68);
        }
        .live-closure-page .lc-overall-main,.live-closure-page .lc-overall-item { padding:15px 17px;min-width:0; }
        .live-closure-page .lc-overall-main { background:rgba(139,92,246,.09); }
        .live-closure-page .lc-overall-main span,.live-closure-page .lc-overall-item span {
          display:block;color:#aaa3ba;font-size:10px;
        }
        .live-closure-page .lc-overall-main strong { display:block;margin-top:6px;font-size:23px; }
        .live-closure-page .lc-overall-item { border-left:1px solid rgba(168,85,247,.12); }
        .live-closure-page .lc-overall-item strong { display:block;margin-top:7px;font-size:18px; }
        .live-closure-page .lc-category-grid {
          display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;
        }
        .live-closure-page .lc-category-card {
          min-width:0;padding:17px;border:1px solid var(--lc-border);border-radius:16px;
          background:linear-gradient(145deg,rgba(27,23,47,.82),rgba(17,17,34,.82));
          box-shadow:inset 0 1px rgba(255,255,255,.035);
        }
        .live-closure-page .lc-category-head {
          display:flex;align-items:center;justify-content:space-between;gap:10px;
          padding-bottom:13px;margin-bottom:13px;border-bottom:1px solid rgba(168,85,247,.12);
        }
        .live-closure-page .lc-category-name { display:flex;align-items:center;gap:9px;min-width:0; }
        .live-closure-page .lc-category-dot { width:9px;height:9px;border-radius:50%;flex:0 0 9px;box-shadow:0 0 12px currentColor; }
        .live-closure-page .lc-category-name h4 { margin:0;font-size:13px;font-weight:800;letter-spacing:.25px; }
        .live-closure-page .lc-category-total { color:#aaa3ba;font-size:10px;margin-top:4px; }
        .live-closure-page .lc-rate {
          flex:0 0 auto;padding:6px 9px;border-radius:8px;
          color:#86efac;background:rgba(34,197,94,.1);font-size:12px;font-weight:800;
        }
        .live-closure-page .lc-status-grid {
          display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;
        }
        .live-closure-page .lc-status-metric {
          min-width:0;padding:10px 9px;border-radius:10px;background:rgba(255,255,255,.025);
        }
        .live-closure-page .lc-status-metric span {
          display:flex;align-items:center;gap:5px;color:#a9a2b9;font-size:9px;white-space:nowrap;
        }
        .live-closure-page .lc-status-metric i { width:6px;height:6px;border-radius:50%;flex:0 0 6px; }
        .live-closure-page .lc-status-metric strong {
          display:block;margin-top:7px;font-size:17px;font-weight:800;overflow-wrap:anywhere;
        }
        .live-closure-page .lc-progress-track {
          height:6px;margin-top:13px;border-radius:99px;background:rgba(148,163,184,.13);overflow:hidden;
        }
        .live-closure-page .lc-progress-fill {
          display:block;height:100%;border-radius:99px;
          background:linear-gradient(90deg,#16a34a,#86efac);transition:width .35s ease;
        }
        .live-closure-page .lc-unmatched {
          margin-top:17px;padding:17px;border:1px solid rgba(251,191,36,.18);
          border-radius:15px;background:rgba(30,25,35,.68);
        }
        .live-closure-page .lc-unmatched-head {
          display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
        }
        .live-closure-page .lc-unmatched-title { display:flex;align-items:center;gap:9px; }
        .live-closure-page .lc-unmatched-title h3 { margin:0;font-size:13px; }
        .live-closure-page .lc-count-pill { padding:4px 8px;border-radius:99px;background:rgba(251,191,36,.12);color:#fcd34d;font-size:10px;font-weight:800; }
        .live-closure-page .lc-unmatched-tools { display:flex;align-items:center;gap:8px;flex-wrap:wrap; }
        .live-closure-page .lc-search {
          height:35px;width:min(220px,100%);padding:0 10px;outline:none;
          border:1px solid rgba(168,85,247,.22);border-radius:9px;
          color:inherit;background:rgba(10,10,22,.42);font:inherit;font-size:11px;
        }
        .live-closure-page .lc-search:focus { border-color:rgba(196,181,253,.65); }
        .live-closure-page .lc-awb-list {
          display:flex;flex-wrap:wrap;gap:7px;max-height:170px;overflow:auto;
          margin-top:13px;padding:2px;
        }
        .live-closure-page .lc-awb-chip {
          padding:6px 8px;border:1px solid rgba(251,191,36,.14);border-radius:7px;
          color:#e8dfc9;background:rgba(251,191,36,.045);font-size:10px;
          font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
        }
        .live-closure-page .lc-empty {
          padding:28px 18px;text-align:center;border:1px dashed rgba(168,85,247,.28);
          border-radius:15px;background:rgba(139,92,246,.035);color:#aaa3ba;
        }
        .live-closure-page .lc-empty h3 { margin:10px 0 5px;color:#e8e2f5;font-size:14px; }
        .live-closure-page .lc-empty p { margin:0;font-size:11px;line-height:1.6; }
        .live-closure-page .lc-spin { animation:lcspin 1s linear infinite; }
        @keyframes lcspin { to { transform:rotate(360deg); } }
        @media(max-width:1050px) {
          .live-closure-page .lc-summary-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .live-closure-page .lc-overall-strip { grid-template-columns:repeat(4,minmax(0,1fr)); }
          .live-closure-page .lc-overall-main { grid-column:1/-1; }
          .live-closure-page .lc-overall-item:nth-child(2) { border-left:0; }
        }
        @media(max-width:760px) {
          .live-closure-page .lc-hero { min-height:0;padding:24px; }
          .live-closure-page .lc-hero-art { width:85px;height:85px;flex-basis:85px;border-radius:22px; }
          .live-closure-page .lc-hero-art svg { width:58px;height:58px; }
          .live-closure-page .lc-category-grid { grid-template-columns:1fr; }
          .live-closure-page .lc-status-grid { grid-template-columns:repeat(4,minmax(0,1fr)); }
        }
        @media(max-width:520px) {
          .live-closure-page .lc-hero { padding:20px; }
          .live-closure-page .lc-hero-art { display:none; }
          .live-closure-page .lc-hero-meta { flex-direction:column;gap:7px; }
          .live-closure-page .lc-toolbar { align-items:stretch; }
          .live-closure-page .lc-actions { display:grid;grid-template-columns:1fr 1fr;width:100%; }
          .live-closure-page .lc-actions .lc-btn { padding:0 8px;font-size:10px; }
          .live-closure-page .lc-upload-zone { align-items:flex-start;flex-wrap:wrap; }
          .live-closure-page .lc-upload-copy { flex-basis:calc(100% - 60px); }
          .live-closure-page .lc-upload-zone .lc-btn { width:100%; }
          .live-closure-page .lc-summary-grid { gap:9px; }
          .live-closure-page .lc-summary-card { padding:13px; }
          .live-closure-page .lc-summary-top>span { font-size:10px; }
          .live-closure-page .lc-summary-icon { width:28px;height:28px; }
          .live-closure-page .lc-summary-card strong { font-size:22px; }
          .live-closure-page .lc-overall-strip { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .live-closure-page .lc-overall-main { grid-column:1/-1; }
          .live-closure-page .lc-overall-item { padding:12px; }
          .live-closure-page .lc-overall-item:nth-child(2n) { border-left:0; }
          .live-closure-page .lc-status-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .live-closure-page .lc-unmatched-tools { width:100%; }
          .live-closure-page .lc-search { flex:1;width:100%; }
        }

        /* Refined visual layer */
        .live-closure-page {
          width: 100%;
          max-width: 100%;
          padding-bottom: 26px;
          color-scheme: dark;
        }
        .live-closure-page .lc-hero {
          min-height: 218px;
          padding: clamp(22px, 3vw, 38px);
          border-radius: 24px;
          background:
            radial-gradient(circle at 78% 18%, rgba(168,85,247,.22), transparent 27%),
            radial-gradient(circle at 100% 100%, rgba(59,130,246,.13), transparent 35%),
            linear-gradient(118deg, #17132d 0%, #17172f 55%, #101b31 100%);
        }
        .live-closure-page .lc-hero h2 {
          font-size: clamp(28px, 3.3vw, 39px);
          letter-spacing: -1.1px;
        }
        .live-closure-page .lc-hero p {
          max-width: 560px;
          font-size: 13px;
          color: #c4bdd5;
        }
        .live-closure-page .lc-hero-art {
          width: 142px;
          height: 142px;
          flex-basis: 142px;
          border-radius: 36px;
          border-color: rgba(196,181,253,.28);
          background:
            radial-gradient(circle at 35% 25%, rgba(196,181,253,.2), transparent 48%),
            rgba(124,58,237,.12);
          box-shadow: 0 0 0 12px rgba(139,92,246,.035), 0 0 65px rgba(139,92,246,.2);
        }
        .live-closure-page .lc-toolbar {
          margin-top: 27px;
          margin-bottom: 13px;
        }
        .live-closure-page .lc-section-title,
        .live-closure-page .lc-section-heading h3 {
          letter-spacing: -.25px;
        }
        .live-closure-page .lc-upload-zone {
          min-height: 86px;
          padding: 17px 19px;
          border-style: dashed;
          border-width: 1.5px;
          background:
            linear-gradient(100deg, rgba(124,58,237,.09), rgba(30,64,175,.035)),
            rgba(15,13,29,.45);
        }
        .live-closure-page .lc-upload-zone.is-dragging {
          transform: translateY(-1px);
          box-shadow: 0 0 0 4px rgba(167,139,250,.08), 0 12px 30px rgba(0,0,0,.16);
        }
        .live-closure-page .lc-upload-icon {
          width: 47px;
          height: 47px;
          flex-basis: 47px;
          border: 1px solid rgba(196,181,253,.15);
        }
        .live-closure-page .lc-summary-grid {
          gap: 15px;
          margin-top: 17px;
        }
        .live-closure-page .lc-summary-card {
          min-height: 132px;
          padding: 19px;
          border-color: rgba(168,85,247,.19);
          background:
            linear-gradient(145deg, rgba(35,29,58,.88), rgba(18,18,36,.91));
          transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease;
        }
        .live-closure-page .lc-summary-card:hover {
          transform: translateY(-3px);
          border-color: rgba(196,181,253,.4);
          box-shadow: 0 12px 30px rgba(0,0,0,.17), inset 0 1px rgba(255,255,255,.05);
        }
        .live-closure-page .lc-summary-top>span {
          font-size: 11px;
          letter-spacing: .15px;
        }
        .live-closure-page .lc-summary-icon {
          width: 35px;
          height: 35px;
          border: 1px solid rgba(196,181,253,.1);
        }
        .live-closure-page .lc-summary-card strong {
          font-size: clamp(25px, 2.4vw, 31px);
          letter-spacing: -.8px;
        }
        .live-closure-page .lc-section-heading {
          margin-top: 29px;
          margin-bottom: 14px;
        }
        .live-closure-page .lc-section-heading h3 {
          font-size: 16px;
        }
        .live-closure-page .lc-overall-strip {
          border-radius: 16px;
          background: linear-gradient(110deg, rgba(25,22,46,.94), rgba(16,20,38,.92));
        }
        .live-closure-page .lc-overall-main {
          position: relative;
          background: linear-gradient(145deg, rgba(124,58,237,.17), rgba(139,92,246,.045));
        }
        .live-closure-page .lc-overall-main strong {
          font-size: 27px;
          letter-spacing: -.5px;
        }
        .live-closure-page .lc-overall-item strong {
          font-size: 20px;
          letter-spacing: -.3px;
        }
        .live-closure-page .lc-category-card {
          padding: 19px;
          border-radius: 17px;
          transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease;
        }
        .live-closure-page .lc-category-card:hover {
          transform: translateY(-2px);
          border-color: rgba(196,181,253,.34);
          box-shadow: 0 12px 28px rgba(0,0,0,.15);
        }
        .live-closure-page .lc-category-head {
          padding-bottom: 15px;
          margin-bottom: 15px;
        }
        .live-closure-page .lc-category-name h4 {
          font-size: 14px;
          letter-spacing: .45px;
        }
        .live-closure-page .lc-category-total {
          font-size: 10px;
          margin-top: 5px;
        }
        .live-closure-page .lc-rate {
          min-width: 69px;
          text-align: center;
          border: 1px solid rgba(74,222,128,.12);
        }
        .live-closure-page .lc-status-grid {
          gap: 9px;
        }
        .live-closure-page .lc-status-metric {
          padding: 11px 10px;
          border: 1px solid rgba(255,255,255,.035);
          background: rgba(255,255,255,.028);
        }
        .live-closure-page .lc-status-metric span {
          font-size: 9px;
          letter-spacing: .05px;
        }
        .live-closure-page .lc-status-metric strong {
          font-size: 19px;
          letter-spacing: -.3px;
        }
        .live-closure-page .lc-progress-track {
          height: 7px;
          margin-top: 15px;
          background: rgba(148,163,184,.15);
        }
        .live-closure-page .lc-progress-fill {
          box-shadow: 0 0 12px rgba(74,222,128,.25);
        }
        .live-closure-page .lc-unmatched {
          padding: 19px;
          border-radius: 16px;
          background: linear-gradient(120deg, rgba(37,29,31,.78), rgba(24,20,34,.8));
        }
        .live-closure-page .lc-awb-list {
          max-height: 210px;
          padding: 3px 2px 5px;
        }
        .live-closure-page .lc-awb-chip {
          transition: border-color .15s ease, background .15s ease;
        }
        .live-closure-page .lc-awb-chip:hover {
          border-color: rgba(251,191,36,.4);
          background: rgba(251,191,36,.09);
        }
        .live-closure-page .lc-btn:focus-visible,
        .live-closure-page .lc-search:focus-visible {
          outline: 2px solid #c4b5fd;
          outline-offset: 2px;
        }
        .live-closure-page .lc-empty {
          padding: 38px 20px;
          background:
            radial-gradient(circle at 50% 0%, rgba(139,92,246,.1), transparent 55%),
            rgba(139,92,246,.025);
        }
        @media(max-width:760px) {
          .live-closure-page .lc-hero { border-radius: 19px; }
          .live-closure-page .lc-summary-card { min-height: 124px; }
          .live-closure-page .lc-category-card { padding: 16px; }
        }
        @media(max-width:520px) {
          .live-closure-page .lc-hero { border-radius: 16px; }
          .live-closure-page .lc-hero h2 { font-size: 27px; }
          .live-closure-page .lc-summary-card { min-height: 116px; }
          .live-closure-page .lc-summary-card small { line-height: 1.4; }
          .live-closure-page .lc-overall-item strong { font-size: 18px; }
          .live-closure-page .lc-category-card:hover,
          .live-closure-page .lc-summary-card:hover { transform: none; }
        }
        /* LIGHT THEME — clean lavender surface, never black */
        .live-closure-page {
          --lc-panel: #ffffff;
          --lc-border: #e6e2f2;
          --lc-muted: #77738b;
          color: #27243a;
        }
        .live-closure-page .lc-hero {
          border-color: #e4dcf7;
          background:
            radial-gradient(ellipse at 88% 18%, rgba(167,139,250,.20), transparent 42%),
            linear-gradient(115deg, #ffffff 0%, #f4efff 58%, #f0f7ff 100%);
          box-shadow: 0 12px 35px rgba(75,55,125,.08), inset 0 1px #fff;
        }
        .live-closure-page .lc-eyebrow {
          color: #7045bd; background: #f1eaff; border-color: #e2d5ff;
        }
        .live-closure-page .lc-eyebrow-dot { background:#8b5cf6; box-shadow:0 0 10px #c4b5fd; }
        .live-closure-page .lc-hero h2 { color:#29233d; }
        .live-closure-page .lc-hero p,
        .live-closure-page .lc-hero-meta { color:#716b83; }
        .live-closure-page .lc-hero-art {
          color:#8056d6; border-color:#e5dcfa;
          background:linear-gradient(145deg,#fff,#eee7ff);
          box-shadow:0 8px 28px rgba(124,58,237,.10),inset 0 1px #fff;
        }
        .live-closure-page .lc-section-title,
        .live-closure-page .lc-section-heading h3 { color:#2c2840; }
        .live-closure-page .lc-section-sub,
        .live-closure-page .lc-section-heading p { color:#817b92; }
        .live-closure-page .lc-btn {
          color:#51466f; border-color:#e1d9f1; background:#fff;
          box-shadow:0 2px 8px rgba(54,38,92,.04);
        }
        .live-closure-page .lc-btn:hover:not(:disabled) {
          border-color:#bda8ed; background:#f8f5ff;
        }
        .live-closure-page .lc-btn-primary {
          color:#fff; border-color:transparent;
          background:linear-gradient(120deg,#8054d6,#9b70e8);
          box-shadow:0 7px 18px rgba(124,58,237,.18);
        }
        .live-closure-page .lc-upload-zone {
          border-color:#cfc1ed;
          background:linear-gradient(100deg,#faf7ff,#f5faff);
        }
        .live-closure-page .lc-upload-zone.is-dragging {
          border-color:#8b5cf6; background:#f1eaff;
        }
        .live-closure-page .lc-upload-icon {
          color:#8056d6; background:#eee7ff;
        }
        .live-closure-page .lc-upload-copy strong { color:#39334d; }
        .live-closure-page .lc-upload-copy span { color:#817b92; }
        .live-closure-page .lc-alert.error {
          color:#b42336; background:#fff1f2; border-color:#fecdd3;
        }
        .live-closure-page .lc-alert.success {
          color:#18794e; background:#effcf5; border-color:#bbf7d0;
        }
        .live-closure-page .lc-summary-card {
          border-color:#e7e2f0;
          background:linear-gradient(145deg,#fff,#faf8ff);
          box-shadow:0 5px 18px rgba(56,40,92,.045),inset 0 1px #fff;
        }
        .live-closure-page .lc-summary-top>span { color:#77718a; }
        .live-closure-page .lc-summary-icon { color:#8056d6; background:#f0eaff; }
        .live-closure-page .lc-summary-card strong { color:#2d2940; }
        .live-closure-page .lc-summary-card small { color:#858096; }
        .live-closure-page .lc-overall-strip {
          border-color:#e5e0ee; background:#fff;
          box-shadow:0 5px 18px rgba(56,40,92,.04);
        }
        .live-closure-page .lc-overall-main { background:#f5f0ff; }
        .live-closure-page .lc-overall-main span,
        .live-closure-page .lc-overall-item span { color:#77718a; }
        .live-closure-page .lc-overall-main strong { color:#342d4b; }
        .live-closure-page .lc-overall-item { border-left-color:#eee9f5; }
        .live-closure-page .lc-category-card {
          padding:20px;
          border:1px solid #e5e0ed;
          border-radius:17px;
          background:linear-gradient(145deg,#fff 0%,#fbfaff 100%);
          box-shadow:0 7px 22px rgba(55,42,88,.055);
          transition:transform .18s ease,box-shadow .18s ease,border-color .18s ease;
        }
        .live-closure-page .lc-category-card:hover {
          transform:translateY(-2px); border-color:#d4c7ef;
          box-shadow:0 12px 27px rgba(55,42,88,.085);
        }
        .live-closure-page .lc-category-head {
          border-bottom-color:#eeeaf4;
        }
        .live-closure-page .lc-category-name h4 { color:#302b43; font-size:14px; }
        .live-closure-page .lc-category-total { color:#827c92; font-size:11px; }
        .live-closure-page .lc-rate {
          color:#16834d; background:#e9f9ef; border:1px solid #c9f0d7;
          font-size:13px; padding:7px 11px;
        }
        .live-closure-page .lc-status-grid { gap:9px; }
        .live-closure-page .lc-status-metric {
          padding:12px 11px; border:1px solid #eeebf3;
          border-radius:12px; background:#f8f7fb;
        }
        .live-closure-page .lc-status-metric span {
          color:#77738a; font-size:10px;
        }
        .live-closure-page .lc-status-metric strong {
          color:#302b43; font-size:20px;
        }
        .live-closure-page .lc-progress-track {
          height:8px; margin-top:15px; background:#eceaf1;
        }
        .live-closure-page .lc-progress-fill {
          background:linear-gradient(90deg,#20a765,#75dfa1);
        }
        .live-closure-page .lc-unmatched {
          border-color:#f1dfb8; background:#fffdf7;
        }
        .live-closure-page .lc-unmatched-title h3 { color:#39334a; }
        .live-closure-page .lc-count-pill { color:#95620c; background:#fff2cf; }
        .live-closure-page .lc-search {
          color:#332e45; background:#fff; border-color:#e4deed;
        }
        .live-closure-page .lc-search::placeholder { color:#a09aac; }
        .live-closure-page .lc-awb-chip {
          color:#65552e; background:#fff9e9; border-color:#f2e4bf;
        }
        .live-closure-page .lc-empty {
          color:#77718a; background:#fbf9ff; border-color:#dcd2ef;
        }
        .live-closure-page .lc-empty h3 { color:#373149; }
        .live-closure-page .lc-empty p { color:#817b92; }
        .live-closure-page button:focus-visible,
        .live-closure-page input:focus-visible {
          outline:3px solid rgba(139,92,246,.22); outline-offset:2px;
        }
        @media(max-width:760px) {
          .live-closure-page .lc-category-card { padding:16px; }
          .live-closure-page .lc-status-metric { padding:10px 8px; }
          .live-closure-page .lc-status-metric strong { font-size:17px; }
        }
        @media(max-width:520px) {
          .live-closure-page .lc-status-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .live-closure-page .lc-category-head { align-items:flex-start; }
        }

        /* Detailed closure and attempt performance */
        .live-closure-page .lc-overall-performance {
          grid-template-columns:repeat(5,minmax(0,1fr));
          background:#fff;border-color:#e5e0ed;
          box-shadow:0 7px 22px rgba(55,42,88,.045);
        }
        .live-closure-page .lc-overall-performance .lc-overall-item {
          padding:16px 18px;border-left:1px solid #eeeaf4;
        }
        .live-closure-page .lc-overall-performance .lc-overall-item:first-child { border-left:0; }
        .live-closure-page .lc-overall-performance .lc-overall-item span {
          color:#77718a;font-size:11px;font-weight:650;
        }
        .live-closure-page .lc-overall-performance .lc-overall-item strong {
          display:block;margin-top:8px;font-size:23px;font-weight:850;
        }
        .live-closure-page .lc-overall-performance .lc-overall-item small {
          display:block;margin-top:4px;color:#8a8498;font-size:10px;
        }
        .live-closure-page .lc-performance-card { padding:20px; }
        .live-closure-page .lc-performance-grid {
          display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;
        }
        .live-closure-page .lc-performance-item {
          min-width:0;padding:13px;border:1px solid #ece8f2;
          border-radius:12px;background:#faf9fc;
        }
        .live-closure-page .lc-performance-label {
          display:flex;align-items:center;justify-content:space-between;gap:6px;
        }
        .live-closure-page .lc-performance-label span {
          display:flex;align-items:center;gap:6px;color:#716b80;
          font-size:11px;font-weight:650;min-width:0;
        }
        .live-closure-page .lc-performance-label i {
          display:inline-block;width:7px;height:7px;flex:0 0 7px;border-radius:50%;
        }
        .live-closure-page .lc-performance-label small {
          color:#6e687d;font-size:11px;font-weight:800;white-space:nowrap;
        }
        .live-closure-page .lc-performance-item>strong {
          display:block;margin-top:9px;color:#302b43;
          font-size:24px;line-height:1.1;font-weight:850;
        }
        .live-closure-page .lc-performance-hint {
          margin-top:5px;color:#8a8498;font-size:10px;
        }
        .live-closure-page .lc-performance-track,
        .live-closure-page .lc-attempt-track {
          height:6px;margin-top:11px;border-radius:99px;
          background:#eae7ef;overflow:hidden;
        }
        .live-closure-page .lc-performance-track span,
        .live-closure-page .lc-attempt-track span {
          display:block;height:100%;border-radius:99px;transition:width .3s ease;
        }
        .live-closure-page .lc-attempt-footer {
          display:grid;grid-template-columns:auto minmax(90px,1fr) auto;
          align-items:center;gap:14px;margin-top:14px;padding:13px 15px;
          border:1px solid #e5dcf5;border-radius:12px;
          background:linear-gradient(100deg,#f7f2ff,#f4fbff);
        }
        .live-closure-page .lc-attempt-footer>div:first-child span {
          display:block;color:#756d88;font-size:10px;font-weight:650;
        }
        .live-closure-page .lc-attempt-footer>div:first-child strong {
          display:block;margin-top:3px;color:#6844ad;font-size:20px;font-weight:850;
        }
        .live-closure-page .lc-attempt-track { margin:0;height:8px; }
        .live-closure-page .lc-attempt-track span {
          background:linear-gradient(90deg,#8056d6,#b08bea);
        }
        .live-closure-page .lc-attempt-footer>small {
          color:#77718a;font-size:10px;text-align:right;
        }
        @media(max-width:1000px) {
          .live-closure-page .lc-overall-performance { grid-template-columns:repeat(3,minmax(0,1fr)); }
          .live-closure-page .lc-performance-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
        }
        @media(max-width:620px) {
          .live-closure-page .lc-overall-performance { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .live-closure-page .lc-overall-performance .lc-overall-item:nth-child(odd) { border-left:0; }
          .live-closure-page .lc-attempt-footer { grid-template-columns:1fr auto; }
          .live-closure-page .lc-attempt-track { grid-column:1/-1;grid-row:2; }
          .live-closure-page .lc-attempt-footer>small { text-align:right; }
        }

        .live-closure-page .lc-category-table-wrap {
          width:100%; overflow:visible; border:1px solid #e4deed;
          border-radius:16px; background:#fff; box-shadow:0 7px 22px rgba(55,42,88,.045);
        }
        .live-closure-page .lc-category-table { width:100%; border-collapse:separate; border-spacing:0; color:#302b43; font-size:13px; }
        .live-closure-page .lc-category-table thead th {
          padding:15px 13px; text-align:left; white-space:nowrap; background:#f6f3fc;
          color:#69627d; font-size:11px; font-weight:750; letter-spacing:.025em; border-bottom:1px solid #e8e2f1;
        }
        .live-closure-page .lc-category-table tbody th,.live-closure-page .lc-category-table tbody td {
          padding:15px 13px; text-align:left; white-space:nowrap; border-bottom:1px solid #efecf4; background:#fff;
        }
        .live-closure-page .lc-category-table tbody tr:last-child th,.live-closure-page .lc-category-table tbody tr:last-child td { border-bottom:0; }
        .live-closure-page .lc-category-table tbody tr:hover th,.live-closure-page .lc-category-table tbody tr:hover td { background:#fbf9ff; }
        .live-closure-page .lc-table-category { display:inline-flex; align-items:center; gap:9px; color:#332d48; font-size:13px; font-weight:800; }
        .live-closure-page .lc-table-category i { width:9px; height:9px; border-radius:50%; }
        .live-closure-page .lc-category-table td strong { color:#302b43; font-size:15px; font-weight:800; }
        .live-closure-page .lc-table-value { display:block; font-size:15px; font-weight:800; line-height:1.25; }
        .live-closure-page .lc-table-value.delivered { color:#15945b; }
        .live-closure-page .lc-table-value.pending { color:#b77a08; }
        .live-closure-page .lc-table-value.not-attempt { color:#347dc6; }
        .live-closure-page .lc-table-value.attempted { color:#7952c7; }
        .live-closure-page .lc-category-table td small { display:block; margin-top:3px; color:#858096; font-size:11px; }
        .live-closure-page .lc-download-control { position:relative; display:inline-block; }
        .live-closure-page .lc-download-trigger { display:inline-flex; align-items:center; gap:7px; color:#fff; border:0; background:linear-gradient(120deg,#8054d6,#9b70e8); white-space:nowrap; }
        .live-closure-page .lc-download-menu {
          position:absolute; z-index:30; top:calc(100% + 8px); right:0; width:235px; padding:14px;
          border:1px solid #e4dcef; border-radius:13px; background:#fff; box-shadow:0 16px 38px rgba(42,31,70,.16);
        }
        .live-closure-page .lc-download-menu>strong { display:block; margin-bottom:11px; color:#342d49; font-size:12px; }
        .live-closure-page .lc-download-menu label { display:flex; align-items:center; gap:9px; padding:7px 2px; color:#625b73; font-size:12px; cursor:pointer; }
        .live-closure-page .lc-download-menu input[type="checkbox"] { width:15px; height:15px; accent-color:#8054d6; cursor:pointer; }
        .live-closure-page .lc-download-menu-actions { display:flex; justify-content:space-between; padding:8px 0 11px; border-top:1px solid #f0edf5; margin-top:5px; }
        .live-closure-page .lc-download-menu-actions button { border:0; background:none; color:#7952c7; font-size:11px; font-weight:700; cursor:pointer; }
        .live-closure-page .lc-download-now { width:100%; justify-content:center; }
        @media(max-width:1050px) { .live-closure-page .lc-category-table-wrap { overflow-x:auto; } .live-closure-page .lc-category-table { min-width:1000px; } }


        /* Emphasize closure percentages; keep shipment counts secondary */
        .live-closure-page .lc-category-table tbody td {
          padding:13px 12px;
          vertical-align:middle;
        }
        .live-closure-page .lc-category-table td strong {
          font-size:12px;
          font-weight:650;
          color:#77718a;
        }
        .live-closure-page .lc-table-value {
          font-size:12px;
          line-height:1.2;
          font-weight:650;
          opacity:.82;
        }
        .live-closure-page .lc-category-table td small {
          display:block;
          margin-top:2px;
          font-size:20px;
          line-height:1.15;
          font-weight:850;
          letter-spacing:-.035em;
          color:#2f2943;
        }
        .live-closure-page .lc-category-table td:nth-child(3) small { color:#15945b; }
        .live-closure-page .lc-category-table td:nth-child(4) small { color:#b77a08; }
        .live-closure-page .lc-category-table td:nth-child(5) small { color:#347dc6; }
        .live-closure-page .lc-category-table td:nth-child(6) small { color:#7952c7; }
        .live-closure-page .lc-table-category { font-size:13px; }
        @media(max-width:1050px) {
          .live-closure-page .lc-category-table td small { font-size:19px; }
        }


        /* Refined category table: restrained counts, clear percentage hierarchy */
        .live-closure-page .lc-category-table-wrap {
          overflow: visible;
          border: 1px solid #e8e4ef;
          border-radius: 14px;
          background: #fff;
          box-shadow: 0 4px 16px rgba(48, 35, 78, .035);
        }
        .live-closure-page .lc-category-table {
          width: 100%;
          border-collapse: separate;
          border-spacing: 0;
          table-layout: auto;
        }
        .live-closure-page .lc-category-table thead th {
          padding: 13px 16px;
          background: #f8f6fc;
          color: #716b80;
          font-size: 11px;
          font-weight: 750;
          letter-spacing: .015em;
          border-bottom: 1px solid #ebe7f1;
        }
        .live-closure-page .lc-category-table tbody th,
        .live-closure-page .lc-category-table tbody td {
          height: 76px;
          padding: 12px 16px;
          border-bottom: 1px solid #f0edf4;
          background: #fff;
          vertical-align: middle;
        }
        .live-closure-page .lc-category-table tbody tr:last-child th,
        .live-closure-page .lc-category-table tbody tr:last-child td {
          border-bottom: 0;
        }
        .live-closure-page .lc-category-table tbody tr:hover th,
        .live-closure-page .lc-category-table tbody tr:hover td {
          background: #fbfaff;
        }
        .live-closure-page .lc-table-category {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          color: #342e47;
          font-size: 13px;
          font-weight: 750;
          letter-spacing: .005em;
        }
        .live-closure-page .lc-table-category i {
          width: 8px;
          height: 8px;
          flex: 0 0 8px;
          border-radius: 50%;
          box-shadow: 0 0 0 4px rgba(126, 91, 190, .08);
        }
        .live-closure-page .lc-category-table td strong {
          color: #6f6980;
          font-size: 13px;
          font-weight: 650;
          font-variant-numeric: tabular-nums;
        }
        .live-closure-page .lc-table-value {
          display: block;
          margin-bottom: 4px;
          color: #7c768b;
          font-size: 11px;
          font-weight: 600;
          line-height: 1;
          opacity: 1;
          font-variant-numeric: tabular-nums;
        }
        .live-closure-page .lc-category-table td small {
          display: inline-flex;
          align-items: center;
          min-height: 25px;
          margin: 0;
          padding: 3px 8px;
          border-radius: 7px;
          background: #f0f8f3;
          color: #168653;
          font-size: 16px;
          line-height: 1;
          font-weight: 800;
          letter-spacing: -.025em;
          font-variant-numeric: tabular-nums;
        }
        .live-closure-page .lc-category-table td:nth-child(4) small {
          background: #fff7e8;
          color: #a8730a;
        }
        .live-closure-page .lc-category-table td:nth-child(5) small {
          background: #eef6ff;
          color: #347bc0;
        }
        .live-closure-page .lc-category-table td:nth-child(6) small {
          background: #f3effc;
          color: #7652b7;
        }
        .live-closure-page .lc-download-control {
          position: relative;
          display: inline-flex;
        }
        .live-closure-page .lc-btn.lc-download-trigger,
        .live-closure-page .lc-btn.lc-download-trigger:hover:not(:disabled),
        .live-closure-page .lc-btn.lc-download-trigger:focus,
        .live-closure-page .lc-btn.lc-download-trigger:active {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-width: 132px;
          min-height: 40px;
          padding: 0 15px;
          border: 1px solid #7950c7;
          border-radius: 9px;
          background: #8056cf;
          background-image: none;
          color: #fff;
          box-shadow: 0 3px 8px rgba(112, 75, 184, .13);
          font-size: 12px;
          font-weight: 700;
          opacity: 1;
          transform: none;
          transition: background .16s ease, box-shadow .16s ease;
        }
        .live-closure-page .lc-btn.lc-download-trigger:hover:not(:disabled) {
          background: #7045bd;
          border-color: #7045bd;
          color: #fff;
          box-shadow: 0 5px 12px rgba(112, 69, 189, .22);
        }
        .live-closure-page .lc-btn.lc-download-trigger:focus-visible {
          outline: 3px solid rgba(128, 86, 207, .22);
          outline-offset: 2px;
        }
        .live-closure-page .lc-btn.lc-download-trigger:disabled {
          background: #a99ac4;
          border-color: #a99ac4;
          color: #fff;
          opacity: .7;
        }
        .live-closure-page .lc-download-menu {
          min-width: 238px;
          border: 1px solid #e7e0f0;
          border-radius: 11px;
          box-shadow: 0 12px 30px rgba(48, 35, 78, .14);
        }
        @media (max-width: 1100px) {
          .live-closure-page .lc-category-table-wrap { overflow-x: auto; }
          .live-closure-page .lc-category-table { min-width: 980px; }
        }
        @media (max-width: 600px) {
          .live-closure-page .lc-category-table tbody th,
          .live-closure-page .lc-category-table tbody td {
            height: 68px;
            padding: 10px 12px;
          }
          .live-closure-page .lc-category-table td small { font-size: 15px; }
        }

      `}</style>

      <section className="lc-hero">
        <div className="lc-hero-content">
          <span className="lc-eyebrow"><i className="lc-eyebrow-dot" /> CLOSURE360 · LIVE MONITORING</span>
          <h2>Live Closure</h2>
          <p>
            Track shipment closure from the latest operational snapshot.
            Shipment categories are matched and classified using the selected Main Excel dataset.
          </p>
          <div className="lc-hero-meta">
            <span><Radio size={14} /> {activeDatasetId ? "Main Excel connected" : "Main Excel not selected"}</span>
            <span><Clock3 size={14} /> Last snapshot: {formatDate(snapshot.uploadedAt)}</span>
          </div>
        </div>
        <div className="lc-hero-art"><Activity size={78} strokeWidth={1.1} /></div>
      </section>

      <div className="lc-toolbar">
        <div>
          <h3 className="lc-section-title">Snapshot Control</h3>
          <p className="lc-section-sub">Upload a fresh CSV to replace the previous snapshot.</p>
        </div>
        <div className="lc-actions">
          <button className="lc-btn" onClick={loadSnapshot} disabled={loading || !activeDatasetId}>
            <RefreshCw size={15} className={loading ? "lc-spin" : ""} />
            {loading ? "Refreshing..." : "Refresh Data"}
          </button>
          <button className="lc-btn lc-btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading || !activeDatasetId}>
            <Upload size={15} /> {uploading ? "Processing..." : "Upload Snapshot"}
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={handleUpload} />
        </div>
      </div>

      <div
        className={`lc-upload-zone ${dragging ? "is-dragging" : ""}`}
        onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <div className="lc-upload-icon"><FileSpreadsheet size={21} /></div>
        <div className="lc-upload-copy">
          <strong>{uploading ? "Processing snapshot..." : "Drop your snapshot CSV here"}</strong>
          <span>Or use the upload button. Required columns: Waybill and Current Status. The new snapshot replaces the previous one.</span>
        </div>
        <button className="lc-btn" onClick={() => fileRef.current?.click()} disabled={uploading || !activeDatasetId}>
          <Upload size={14} /> Browse CSV
        </button>
      </div>

      {!activeDatasetId && (
        <div className="lc-alert error"><AlertCircle size={16} /> Upload/select the Main Excel dataset before adding a snapshot.</div>
      )}
      {error && <div className="lc-alert error"><AlertCircle size={16} /><span>{error}</span></div>}
      {success && <div className="lc-alert success"><CheckCircle2 size={16} /><span>{success}</span></div>}

      {!snapshot.available ? (
        <div className="lc-empty" style={{ marginTop: 18 }}>
          <FileSpreadsheet size={34} />
          <h3>No snapshot uploaded yet</h3>
          <p>Upload the latest CSV snapshot to see matched shipments, category-wise closure and status distribution.</p>
        </div>
      ) : (
        <>
          <div className="lc-section-heading">
            <div>
              <h3>Snapshot Overview</h3>
              <p>Latest uploaded file · {snapshot.fileName || "CSV snapshot"}</p>
            </div>
            <span className="lc-eyebrow"><i className="lc-eyebrow-dot" /> SNAPSHOT ACTIVE</span>
          </div>

          <section className="lc-summary-grid">
            <SummaryCard label="Total Snapshot AWBs" value={number(snapshot.totalSnapshotAwbs)} note="Unique AWBs in uploaded CSV" icon={Package} accent="#8b5cf6" />
            <SummaryCard label="Matched Shipments" value={number(snapshot.matchedCount)} note="Found in Main Excel master" icon={CheckCircle2} accent="#22c55e" />
            <SummaryCard label="Unmatched AWBs" value={number(snapshot.unmatchedCount)} note="Not found in Main Excel" icon={AlertCircle} accent="#f59e0b" />
            <SummaryCard label="Delivered Closure" value={`${overallClosure.toFixed(2)}%`} note={`${number(totals.delivered)} delivered out of ${number(totals.total)} matched`} icon={ChartNoAxesCombined} accent="#38bdf8" />
          </section>

          <div className="lc-section-heading">
            <div>
              <h3>Overall Status Distribution</h3>
              <p>Combined status counts across all matched categories</p>
            </div>
          </div>

          <section className="lc-overall-strip lc-overall-performance">
            {[
              { label: "Total Shipments", value: totals.total, pct: null, color: "#4b3b72" },
              { label: "Delivered", value: totals.delivered, pct: totals.total ? totals.delivered / totals.total * 100 : 0, color: "#16a36a" },
              { label: "Pending", value: totals.pending, pct: totals.total ? totals.pending / totals.total * 100 : 0, color: "#d99a13" },
              { label: "Awaiting Attempt", value: totals.dispatchMode, pct: totals.total ? totals.dispatchMode / totals.total * 100 : 0, color: "#3987d8" },
              { label: "Total Attempted", value: totals.delivered + totals.pending, pct: totals.total ? (totals.delivered + totals.pending) / totals.total * 100 : 0, color: "#8056d6" }
            ].map(item => (
              <div className="lc-overall-item" key={item.label}>
                <span>{item.label}</span>
                <strong style={{ color: item.color }}>{number(item.value)}</strong>
                <small>{item.pct === null ? "100.00% of snapshot" : `${item.pct.toFixed(2)}% of total`}</small>
              </div>
            ))}
          </section>

          <div className="lc-section-heading">
            <div>
              <h3>Category Performance</h3>
              <p>Shipment classification is derived from Main Excel, not the snapshot CSV.</p>
            </div>
          </div>

          <section className="lc-category-table-wrap">
            <table className="lc-category-table">
              <thead>
                <tr>
                  <th>Shipment Category</th>
                  <th>Total Shipments</th>
                  <th>Delivered Count &amp; %</th>
                  <th>Pending Count &amp; %</th>
                  <th>Yet to Attempt &amp; %</th>
                  <th>Total Attempted &amp; %</th>
                  <th>Download Data</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORY_ORDER.map(category => {
                  const metric = snapshot.categories?.[category] || {};
                  const total = Number(metric.total || 0);
                  const delivered = Number(metric.delivered || 0);
                  const pending = Number(metric.pending || 0);
                  const awaitingAttempt = Number(metric.dispatchMode || 0);
                  const attempted = delivered + pending;
                  const percent = value => total ? (value / total) * 100 : 0;
                  const meta = CATEGORY_META[category];
                  return (
                    <tr key={category}>
                      <th scope="row">
                        <span className="lc-table-category">
                          <i style={{ background: meta.color }} />{category}
                        </span>
                      </th>
                      <td><strong>{number(total)}</strong></td>
                      <td><span className="lc-table-value delivered">{number(delivered)}</span><small>{percent(delivered).toFixed(2)}%</small></td>
                      <td><span className="lc-table-value pending">{number(pending)}</span><small>{percent(pending).toFixed(2)}%</small></td>
                      <td><span className="lc-table-value not-attempt">{number(awaitingAttempt)}</span><small>{percent(awaitingAttempt).toFixed(2)}%</small></td>
                      <td><span className="lc-table-value attempted">{number(attempted)}</span><small>{percent(attempted).toFixed(2)}%</small></td>
                      <td>
                        <div className="lc-download-control">
                          <button type="button" className="lc-btn lc-download-trigger"
                            onClick={() => {
                              setDownloadMenuCategory(current => current === category ? null : category);
                              setSelectedExportStatuses(["delivered", "pending", "dispatchMode", "other"]);
                            }} disabled={exporting}>
                            <Download size={14} /> Download <span className="lc-chevron">▾</span>
                          </button>
                          {downloadMenuCategory === category && (
                            <div className="lc-download-menu">
                              <strong>Choose data to download</strong>
                              {[
                                { key: "delivered", label: "Delivered" },
                                { key: "pending", label: "Pending / Attempted" },
                                { key: "dispatchMode", label: "Not Attempted" },
                                { key: "other", label: "Other Status" }
                              ].map(option => (
                                <label key={option.key}>
                                  <input type="checkbox" checked={selectedExportStatuses.includes(option.key)}
                                    onChange={() => toggleExportStatus(option.key)} />
                                  <span>{option.label}</span>
                                </label>
                              ))}
                              <div className="lc-download-menu-actions">
                                <button type="button" onClick={() => setSelectedExportStatuses(["delivered", "pending", "dispatchMode", "other"])}>Select all</button>
                                <button type="button" onClick={() => setSelectedExportStatuses([])}>Clear</button>
                              </div>
                              <button type="button" className="lc-btn lc-btn-primary lc-download-now"
                                disabled={!selectedExportStatuses.length || exporting}
                                onClick={() => downloadCategoryData(category)}>
                                <Download size={13} /> {exporting ? "Preparing..." : "Download CSV"}
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {unmatched.length > 0 && (
            <section className="lc-unmatched">
              <div className="lc-unmatched-head">
                <div className="lc-unmatched-title">
                  <AlertCircle size={17} color="#fbbf24" />
                  <h3>Unmatched AWBs</h3>
                  <span className="lc-count-pill">{number(unmatched.length)}</span>
                </div>
                <div className="lc-unmatched-tools">
                  <div style={{ position: "relative" }}>
                    <Search size={13} style={{ position: "absolute", left: 10, top: 11, color: "#928ba5" }} />
                    <input className="lc-search" style={{ paddingLeft: 29 }} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search AWB..." />
                    {search && <button aria-label="Clear search" onClick={() => setSearch("")} style={{ position: "absolute", right: 7, top: 8, border: 0, background: "transparent", color: "#aaa", cursor: "pointer" }}><X size={14} /></button>}
                  </div>
                  <button className="lc-btn" onClick={copyUnmatched}><Copy size={13} /> {copied ? "Copied" : "Copy All"}</button>
                  <button className="lc-btn" onClick={downloadUnmatched}><Download size={13} /> Export</button>
                </div>
              </div>
              <div className="lc-awb-list">
                {filteredUnmatched.length ? filteredUnmatched.map((awb, index) => (
                  <span className="lc-awb-chip" key={`${awb}-${index}`}>{awb}</span>
                )) : <span style={{ color: "#aaa3ba", fontSize: 11 }}>No AWB matches your search.</span>}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
