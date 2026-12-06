import { useEffect, useMemo, useState } from "react";
import html2canvas from "html2canvas";
import {
  Download,
  RefreshCw,
  ChevronDown,
  UserRound,
  FileSpreadsheet,
  Building2,
  Package,
  CheckCircle2,
  TrendingUp,
  Activity,
  BarChart3,
  Target,
  AlertCircle,
  Search,
  X,
  SlidersHorizontal,
  Camera,
  Copy,
  Layers
} from "lucide-react";

import { apiFetch, EXCEL_API as API } from "../services/api.js";

const CATEGORIES = [
  { key: "B2C COD", label: "B2C COD", color: "#6366f1" },
  { key: "B2C PREPAID", label: "B2C PREPAID", color: "#0ea5e9" },
  { key: "B2B", label: "B2B", color: "#8b5cf6" },
  { key: "HEAVY", label: "HEAVY", color: "#f59e0b" }
];

const METRIC_OPTIONS = [
  { key: "dispatched", label: "Dispatched", csvLabel: "Dispatched" },
  { key: "delivered", label: "Delivered", csvLabel: "Delivered" },
  { key: "closure", label: "Closure %", csvLabel: "Closure %" },
  { key: "notAttempt", label: "Not Attempt", csvLabel: "Not Attempt" }
];

const METRICS = [
  "dispatched",
  "delivered",
  "notAttempt",
  "pending",
  "other"
];

const emptyMetric = () => ({
  dispatched: 0,
  delivered: 0,
  notAttempt: 0,
  pending: 0,
  other: 0
});

const emptyCategories = () =>
  Object.fromEntries(
    CATEGORIES.map(({ key }) => [key, emptyMetric()])
  );

const formatNumber = (value) =>
  Number(value || 0).toLocaleString("en-IN");

const getClosure = (metric) =>
  metric.dispatched
    ? (metric.delivered / metric.dispatched) * 100
    : 0;

const formatPercentage = (value) =>
  `${Number(value || 0).toFixed(2)}%`;

// Compare center names without depending on letter case, spaces or underscores.
const normalizeCenterName = (value) =>
  String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

export default function CenterReport({ datasetId }) {
  const [centerNames, setCenterNames] = useState([]);
  const [allCenterRows, setAllCenterRows] = useState([]);
  const [selectedCenterNames, setSelectedCenterNames] = useState([]);
  const [centerSearch, setCenterSearch] = useState("");
  const [centerDropdownOpen, setCenterDropdownOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState(
    CATEGORIES.map(({ key }) => key)
  );
  const [selectedMetrics, setSelectedMetrics] = useState(
    METRIC_OPTIONS.map(({ key }) => key)
  );
  const [showViewOptions, setShowViewOptions] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [snapshotMessage, setSnapshotMessage] = useState("");
  const [downloadMenuCategory, setDownloadMenuCategory] = useState("");
  const [downloadFields, setDownloadFields] = useState(["pending"]);

  const filteredCenters = useMemo(() => {
    const query = centerSearch.trim().toLowerCase();
    return centerNames.filter((center) =>
      String(center).toLowerCase().includes(query)
    );
  }, [centerNames, centerSearch]);

  const visibleCategories = useMemo(
    () => CATEGORIES.filter(({ key }) => selectedCategories.includes(key)),
    [selectedCategories]
  );

  const visibleMetrics = useMemo(
    () => METRIC_OPTIONS.filter(({ key }) => selectedMetrics.includes(key)),
    [selectedMetrics]
  );

  const toggleCategory = (key) => {
    setSelectedCategories((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key]
    );
  };

  const toggleMetric = (key) => {
    setSelectedMetrics((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key]
    );
  };

  // LOAD CENTER REPORT
  const loadReport = async () => {
    if (!datasetId) {
      setError("No Excel dataset is loaded.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await apiFetch(
        `${API}/${datasetId}/director-report`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load Center report."
        );
      }

      const centers = Array.isArray(result.centerRows)
        ? result.centerRows
        : [];
      const names = [...new Set(
        centers
          .map((center) => String(center.name || center.center || "").trim())
          .filter(Boolean)
      )].sort((a, b) => a.localeCompare(b));

      setAllCenterRows(centers);
      setCenterNames(names);

      // Default to the actual center name, including its state suffix.
      // Prefix matching also supports the full label "Firozabad_Kakrau_D (Uttar Pradesh)".
      const defaultCenter = names.find((name) =>
        normalizeCenterName(name).startsWith("firozabadkakraud")
      );

      setSelectedCenterNames(
        defaultCenter ? [defaultCenter] : (names[0] ? [names[0]] : [])
      );
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetId]);

  // SELECTED CENTER
  const selectedCenters = useMemo(() => {
    if (!selectedCenterNames.length) return [];
    const selectedSet = new Set(selectedCenterNames.map(normalizeCenterName));
    return allCenterRows.filter((center) =>
      selectedSet.has(normalizeCenterName(center.name || center.center))
    );
  }, [allCenterRows, selectedCenterNames]);

  // CENTER TOTAL
  const centerTotal = useMemo(() => {
    const total = emptyCategories();
    selectedCenters.forEach((center) => {
      CATEGORIES.forEach(({ key }) => {
        METRICS.forEach((metric) => {
          total[key][metric] += Number(center.categories?.[key]?.[metric] || 0);
        });
      });
    });
    return total;
  }, [selectedCenters]);

  // OVERALL SUMMARY
  const summary = useMemo(() => {
    const result = {
      dispatched: 0,
      delivered: 0,
      notAttempt: 0,
      pending: 0
    };

    CATEGORIES.forEach(({ key }) => {
      result.dispatched += centerTotal[key].dispatched;
      result.delivered += centerTotal[key].delivered;
      result.notAttempt += centerTotal[key].notAttempt;
      result.pending += centerTotal[key].pending;
    });

    result.closure = result.dispatched
      ? (result.delivered / result.dispatched) * 100
      : 0;

    return result;
  }, [centerTotal]);

  // DOWNLOAD SELECTED CENTER DATA FIELDS
  const DOWNLOAD_FIELDS = [
    { key: "dispatched", label: "Total Shipments" },
    { key: "delivered", label: "Delivered" },
    { key: "pending", label: "Pending" },
    { key: "notAttempt", label: "Not Attempt" },
    { key: "attempted", label: "Total Attempted" }
  ];

  const toggleDownloadField = (key) => {
    setDownloadFields((current) =>
      current.includes(key)
        ? current.filter((field) => field !== key)
        : [...current, key]
    );
  };

  // Fetch every AWB for the selected center/category and build the requested lists.
  const getSelectedAwbs = async (categoryKey) => {
    if (!selectedCenterNames.length || !categoryKey || !downloadFields.length) {
      throw new Error("Select at least one center and one AWB status to continue.");
    }

    const pageSize = 250;
    const rowsByCenter = [];

    // Fetch selected centers separately because the existing rows API accepts one center per request.
    for (const centerName of selectedCenterNames) {
      let page = 1;
      let totalPages = 1;
      const centerRows = [];
      do {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          center: centerName,
          category: categoryKey,
          todayOnly: "true"
        });
        const response = await apiFetch(`${API}/${datasetId}/rows?${params.toString()}`);
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || `Unable to fetch AWBs for ${centerName}.`);
        }
        centerRows.push(...(Array.isArray(result.rows) ? result.rows : []));
        totalPages = Number(result.totalPages || 1);
        page += 1;
      } while (page <= totalPages);
      rowsByCenter.push({ centerName, rows: centerRows });
    }

    const awbGroups = DOWNLOAD_FIELDS
      .filter(({ key }) => downloadFields.includes(key))
      .map(({ key, label }) => {
        const entries = rowsByCenter.flatMap(({ centerName, rows }) => {
          const matchingRows = rows.filter((row) => {
            const bucket = row.statusBucket;
            if (key === "dispatched") return true;
            if (key === "delivered") return bucket === "delivered";
            if (key === "pending") return bucket === "pending";
            if (key === "notAttempt") return bucket === "dispatchMode";
            if (key === "attempted") return bucket !== "dispatchMode";
            return false;
          });
          return matchingRows
            .map((row) => ({
              centerName,
              awb: String(row.awb ?? "").replace(/^`/, "").trim()
            }))
            .filter((row) => row.awb);
        });
        return { key, label, entries };
      });

    return awbGroups;
  };

  const downloadAwbs = async (categoryKey) => {
    try {
      const groups = await getSelectedAwbs(categoryKey);
      const rows = [["Center", "Category", "Selection", "AWB Number"]];
      groups.forEach(({ label, entries }) => {
        entries.forEach(({ centerName, awb }) => rows.push([centerName, categoryKey, label, awb]));
      });
      const csv = rows
        .map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(","))
        .join("\n");
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const centerLabel = selectedCenterNames.length === 1
        ? selectedCenterNames[0]
        : `${selectedCenterNames.length}_Centers`;
      link.download = `${centerLabel.replace(/[^a-z0-9-_]+/gi, "_")}_${categoryKey.replaceAll(" ", "_")}_AWBs.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloadMenuCategory("");
    } catch (err) {
      window.alert(err.message || "AWB download failed.");
    }
  };

  const copyAwbs = async (categoryKey) => {
    try {
      const groups = await getSelectedAwbs(categoryKey);
      const uniqueAwbs = [...new Set(groups.flatMap(({ entries }) => entries.map(({ awb }) => awb)))];
      if (!uniqueAwbs.length) throw new Error("No AWB numbers found for the selected options.");
      await navigator.clipboard.writeText(uniqueAwbs.join("\n"));
      window.alert(`${uniqueAwbs.length.toLocaleString("en-IN")} AWB numbers copied to clipboard.`);
      setDownloadMenuCategory("");
    } catch (err) {
      window.alert(err.message || "Could not copy AWB numbers. Please allow clipboard access.");
    }
  };

  // Capture the complete table with html2canvas. Unlike SVG foreignObject,
  // this renders the DOM directly and avoids the blank-PNG/toBlob failure.
  const createTableSnapshot = async () => {
    const sourceCard = document.querySelector(
      ".center-report-page .dr-table-card"
    );
    if (!sourceCard) throw new Error("Table not found. Please try again.");

    const sourceTable = sourceCard.querySelector(".dr-report-table");
    const sourceScroll = sourceCard.querySelector(".dr-table-scroll");
    if (!sourceTable || !sourceScroll) {
      throw new Error("The report table is not ready for capture.");
    }

    const tableWidth = Math.ceil(Math.max(
      sourceTable.scrollWidth,
      sourceTable.getBoundingClientRect().width
    ));

    const clone = sourceCard.cloneNode(true);
    const sourceNodes = [sourceCard, ...sourceCard.querySelectorAll("*")];
    const cloneNodes = [clone, ...clone.querySelectorAll("*")];

    // Copy computed styles to preserve the currently selected category theme.
    sourceNodes.forEach((sourceNode, index) => {
      const cloneNode = cloneNodes[index];
      if (!cloneNode) return;
      const computed = window.getComputedStyle(sourceNode);
      let cssText = "";
      for (let i = 0; i < computed.length; i += 1) {
        const property = computed[i];
        cssText += `${property}:${computed.getPropertyValue(property)};`;
      }
      cloneNode.setAttribute(
        "style",
        `${cloneNode.getAttribute("style") || ""};${cssText}`
      );
    });

    // Snapshot should contain the report, not the interactive action buttons.
    clone.querySelectorAll(".dr-snapshot-button").forEach((button) => button.remove());

    clone.style.width = `${tableWidth}px`;
    clone.style.maxWidth = "none";
    clone.style.height = "auto";
    clone.style.maxHeight = "none";
    clone.style.overflow = "visible";
    clone.style.boxShadow = "none";

    const clonedScroll = clone.querySelector(".dr-table-scroll");
    if (clonedScroll) {
      clonedScroll.style.width = `${tableWidth}px`;
      clonedScroll.style.maxWidth = "none";
      clonedScroll.style.height = "auto";
      clonedScroll.style.maxHeight = "none";
      clonedScroll.style.overflow = "visible";
    }

    const clonedTable = clone.querySelector(".dr-report-table");
    if (clonedTable) {
      clonedTable.style.width = `${tableWidth}px`;
      clonedTable.style.minWidth = `${tableWidth}px`;
      clonedTable.style.maxWidth = "none";
    }

    clone.querySelectorAll("th").forEach((th) => {
      th.style.position = "static";
      th.style.top = "auto";
    });

    const staging = document.createElement("div");
    staging.style.position = "fixed";
    staging.style.left = "-100000px";
    staging.style.top = "0";
    staging.style.width = `${tableWidth}px`;
    staging.style.background = "#ffffff";
    staging.style.zIndex = "-1";
    staging.style.pointerEvents = "none";
    staging.appendChild(clone);
    document.body.appendChild(staging);

    try {
      // Wait for fonts before rasterizing to avoid missing glyphs/layout shifts.
      if (document.fonts?.ready) await document.fonts.ready;

      const canvas = await html2canvas(clone, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
        allowTaint: false,
        logging: false,
        width: tableWidth,
        windowWidth: Math.max(window.innerWidth, tableWidth),
        scrollX: 0,
        scrollY: 0
      });

      if (!canvas.width || !canvas.height) {
        throw new Error("Snapshot canvas is empty. Please try again.");
      }

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error("PNG image could not be generated by the browser."));
        }, "image/png");
      });

      return blob;
    } finally {
      staging.remove();
    }
  };

  const downloadTableSnapshot = async () => {
    if (snapshotBusy) return;
    setSnapshotBusy(true);
    setSnapshotMessage("");
    try {
      const blob = await createTableSnapshot();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeCenter = selectedCenterNames.length === 1
        ? selectedCenterNames[0].replace(/[^a-z0-9-_]+/gi, "_")
        : `${selectedCenterNames.length}_Centers`;
      link.href = url;
      link.download = `${safeCenter}_Closure_Table.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setSnapshotMessage("Complete table snapshot downloaded.");
    } catch (err) {
      setSnapshotMessage(err.message || "Snapshot download failed.");
    } finally {
      setSnapshotBusy(false);
    }
  };

  const copyTableSnapshot = async () => {
    if (snapshotBusy) return;
    setSnapshotBusy(true);
    setSnapshotMessage("");
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("Image copy is not supported in this browser. Open the app on localhost or HTTPS.");
      }
      // Start clipboard.write during the button's user gesture. The PNG is
      // generated asynchronously and supplied as a Promise to ClipboardItem.
      const pngPromise = createTableSnapshot();
      const clipboardItem = new ClipboardItem({ "image/png": pngPromise });
      await navigator.clipboard.write([clipboardItem]);
      setSnapshotMessage("Complete table image copied. You can paste it now.");
    } catch (err) {
      setSnapshotMessage(err.message || "Could not copy the table snapshot.");
    } finally {
      setSnapshotBusy(false);
    }
  };

  // TABLE CELLS - render only the selected metrics with category identity
  const renderMetricCells = (metric, categoryKey) => {
    const categoryClass = categoryKey.toLowerCase().replaceAll(" ", "-");

    return (
      <>
        {visibleMetrics.map(({ key }, index) => {
          const isLastVisibleMetric = index === visibleMetrics.length - 1;
          const cellClass = `dr-cell-${categoryClass}${isLastVisibleMetric ? " dr-category-end" : ""}`;

          if (key === "dispatched") {
            return (
              <td className={`dr-num ${cellClass}`} key={key}>
                {formatNumber(metric.dispatched)}
              </td>
            );
          }

          if (key === "delivered") {
            return (
              <td className={`dr-delivered ${cellClass}`} key={key}>
                {formatNumber(metric.delivered)}
              </td>
            );
          }

          if (key === "closure") {
            const closure = getClosure(metric);
            return (
              <td className={cellClass} key={key}>
                <span
                  className={`dr-closure ${
                    closure >= 95 ? "good" : closure >= 80 ? "medium" : "low"
                  }`}
                >
                  {formatPercentage(closure)}
                </span>
              </td>
            );
          }

          if (key === "notAttempt") {
            return (
              <td className={`dr-not-attempt ${cellClass}`} key={key}>
                {formatNumber(metric.notAttempt)}
              </td>
            );
          }

          return null;
        })}
      </>
    );
  };

  // LOADING
  if (loading) {
    return (
      <div className="dr-state">
        <style>{styles}</style>

        <RefreshCw size={30} className="dr-spin" />

        <h3>Loading Center Report</h3>
        <p>Preparing center-wise closure data...</p>
      </div>
    );
  }

  // ERROR
  if (error) {
    return (
      <div className="dr-state dr-error">
        <style>{styles}</style>

        <AlertCircle size={35} />

        <h3>Unable to Load Center Report</h3>
        <p>{error}</p>

        <button onClick={loadReport} className="dr-primary-button">
          <RefreshCw size={16} />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="center-report-page">
      <style>{styles}</style>

      {/* PAGE HEADER */}
      <div className="dr-topbar">
        <div>
          <div className="dr-breadcrumb">
            <span>Analytics</span>
            <span>/</span>
            <strong>Center Performance</strong>
          </div>

          <h1>Center-wise Closure</h1>

          <p>
            Monitor dispatch, delivery and closure performance
            for the selected centers.
          </p>
        </div>

        <div className="dr-header-actions">
          <button
            className="dr-refresh-button"
            onClick={loadReport}
            title="Refresh report"
          >
            <RefreshCw size={16} />
          </button>


        </div>
      </div>

      {/* SEARCHABLE CENTER FILTER */}
      <div className="dr-filter-card">
        <div className="dr-filter-left">
          <div className="dr-filter-icon">
            <UserRound size={20} />
          </div>

          <div>
            <strong>Center Selection</strong>
            <span>Search and select one or multiple centers</span>
          </div>
        </div>

        <div className="dr-search-dropdown">
          <div className={`dr-search-input ${centerDropdownOpen ? "active" : ""}`}>
            <Search size={18} />

            <input
              type="text"
              value={centerSearch}
              placeholder={selectedCenterNames.length ? `${selectedCenterNames.length} center(s) selected` : "Search centers..."}
              aria-label="Search Center"
              aria-expanded={centerDropdownOpen}
              onFocus={() => setCenterDropdownOpen(true)}
              onChange={(event) => {
                setCenterSearch(event.target.value);
                setCenterDropdownOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setCenterDropdownOpen(false);
                }

                if (event.key === "Enter" && filteredCenters.length > 0) {
                  const firstMatch = filteredCenters[0];
                  setSelectedCenterNames((current) => current.includes(firstMatch) ? current : [...current, firstMatch]);
                  setCenterSearch("");
                }
              }}
            />

            {centerSearch && (
              <button
                type="button"
                className="dr-search-clear"
                aria-label="Clear search"
                onClick={() => setCenterSearch("")}
              >
                <X size={15} />
              </button>
            )}

            <ChevronDown
              size={17}
              className={centerDropdownOpen ? "rotated" : ""}
            />
          </div>

          {centerDropdownOpen && (
            <>
              <button
                type="button"
                className="dr-dropdown-overlay"
                aria-label="Close Center list"
                onClick={() => setCenterDropdownOpen(false)}
              />

              <div className="dr-search-options">
                <div className="dr-options-heading">
                  <span>AVAILABLE CENTERS · SELECT MULTIPLE</span>
                  <span>{selectedCenterNames.length} Selected / {filteredCenters.length} Results</span>
                </div>
                <div className="dr-center-multi-actions">
                  <button type="button" onClick={() => setSelectedCenterNames(centerNames)}>Select all</button>
                  <button type="button" onClick={() => setSelectedCenterNames([])}>Clear all</button>
                  <button type="button" className="dr-center-done" onClick={() => { setCenterDropdownOpen(false); setCenterSearch(""); }}>Done</button>
                </div>

                {filteredCenters.length > 0 ? (
                  filteredCenters.map((center) => (
                    <button
                      type="button"
                      key={center}
                      className={`dr-center-option ${
                        selectedCenterNames.includes(center) ? "selected" : ""
                      }`}
                      onClick={() => {
                        setSelectedCenterNames((current) => current.includes(center)
                          ? current.filter((name) => name !== center)
                          : [...current, center]
                        );
                      }}
                    >
                      <span className="dr-option-avatar">
                        <UserRound size={16} />
                      </span>

                      <span className="dr-option-name">{center}</span>

                      <input
                        className="dr-center-option-checkbox"
                        type="checkbox"
                        checked={selectedCenterNames.includes(center)}
                        onChange={() => {}}
                        tabIndex={-1}
                        aria-label={`Select ${center}`}
                      />
                    </button>
                  ))
                ) : (
                  <div className="dr-no-results">
                    <Search size={22} />
                    <strong>No Center Found</strong>
                    <span>Try another search keyword.</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* CUSTOMIZE REPORT VIEW */}
      <div className="dr-view-settings">
        <button
          type="button"
          className="dr-view-settings-toggle"
          onClick={() => setShowViewOptions((value) => !value)}
          aria-expanded={showViewOptions}
        >
          <span className="dr-view-settings-title">
            <SlidersHorizontal size={17} />
            Customize what you want to see
          </span>
          <span className="dr-view-settings-action">
            {showViewOptions ? "Hide options" : "Show options"}
            <ChevronDown className={showViewOptions ? "rotated" : ""} size={16} />
          </span>
        </button>

        {showViewOptions && (
          <div className="dr-view-settings-content">
            <div className="dr-check-group">
              <div className="dr-check-group-heading">
                <strong>Categories</strong>
                <div className="dr-check-shortcuts">
                  <button type="button" onClick={() => setSelectedCategories(CATEGORIES.map(({ key }) => key))}>Select all</button>
                  <button type="button" onClick={() => setSelectedCategories([])}>Clear</button>
                </div>
              </div>
              <div className="dr-check-options">
                {CATEGORIES.map(({ key, label, color }) => (
                  <label className={`dr-check-chip ${selectedCategories.includes(key) ? "checked" : ""}`} key={key} style={{ "--check-color": color }}>
                    <input type="checkbox" checked={selectedCategories.includes(key)} onChange={() => toggleCategory(key)} />
                    <span className="dr-custom-check" />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="dr-check-group">
              <div className="dr-check-group-heading">
                <strong>Data to display</strong>
                <div className="dr-check-shortcuts">
                  <button type="button" onClick={() => setSelectedMetrics(METRIC_OPTIONS.map(({ key }) => key))}>Select all</button>
                  <button type="button" onClick={() => setSelectedMetrics([])}>Clear</button>
                </div>
              </div>
              <div className="dr-check-options">
                {METRIC_OPTIONS.map(({ key, label }) => (
                  <label className={`dr-check-chip metric-chip ${selectedMetrics.includes(key) ? "checked" : ""}`} key={key}>
                    <input type="checkbox" checked={selectedMetrics.includes(key)} onChange={() => toggleMetric(key)} />
                    <span className="dr-custom-check" />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="dr-view-selection-summary">
              Showing {visibleCategories.length} of {CATEGORIES.length} categories and {visibleMetrics.length} of {METRIC_OPTIONS.length} data fields.
              <button type="button" onClick={() => { setSelectedCategories(CATEGORIES.map(({ key }) => key)); setSelectedMetrics(METRIC_OPTIONS.map(({ key }) => key)); }}>Reset view</button>
            </div>
          </div>
        )}
      </div>

      {/* SELECTED CENTER */}
      <div className="dr-selected-info">
        <div className="dr-selected-avatar">
          <UserRound size={23} />
        </div>

        <div>
          <span>Currently viewing</span>
          <h3>{selectedCenterNames.length === 1 ? selectedCenterNames[0] : selectedCenterNames.length > 1 ? `${selectedCenterNames.length} Centers Selected` : "No Center Selected"}</h3>
        </div>

        <div className="dr-center-count">
          <Building2 size={17} />
          <strong>{formatNumber(selectedCenters.length)}</strong>
          <span>{selectedCenters.length === 1 ? "Center" : "Centers"}</span>
        </div>
      </div>

      {/* CATEGORY PERFORMANCE */}
      <div className="dr-section-heading">
        <div>
          <h2>Category Performance</h2>
          <p>Overall performance breakdown by shipment category</p>
        </div>

        <div className="dr-section-badge">
          <BarChart3 size={15} />
          Performance Overview
        </div>
      </div>

      <div className="dr-category-grid">
        {visibleCategories.map(({ key, label, color }) => {
          const metric = centerTotal[key];
          const dispatched = Number(metric.dispatched || 0);
          const delivered = Number(metric.delivered || 0);
          const pending = Number(metric.pending || 0);
          const notAttempt = Number(metric.notAttempt || 0);
          const attempted = Math.max(0, dispatched - notAttempt);
          const closure = getClosure(metric);
          const percent = (value) => dispatched > 0 ? (value / dispatched) * 100 : 0;
          const deliveredPct = percent(delivered);
          const pendingPct = percent(pending);
          const notAttemptPct = percent(notAttempt);
          const attemptedPct = percent(attempted);
          const donutStyle = {
            background: `conic-gradient(#6ee7b7 0 ${deliveredPct}%, #fca5a5 ${deliveredPct}% ${deliveredPct + pendingPct}%, #e5e7eb ${deliveredPct + pendingPct}% ${Math.min(100, deliveredPct + pendingPct + notAttemptPct)}%, #f1f0f7 ${Math.min(100, deliveredPct + pendingPct + notAttemptPct)}% 100%)`
          };

          const metricTile = (title, value, count, tone, icon) => (
            <div className={`dr-kpi-tile ${tone}`}>
              <div className="dr-kpi-title">{icon}<span>{title}</span></div>
              <strong>{value}</strong>
              <small>{formatNumber(count)} shipments</small>
            </div>
          );

          return (
            <div
              className={`dr-category-card dr-category-card-premium ${downloadMenuCategory === key ? "dr-category-card-menu-open" : ""}`}
              key={key}
              style={{ "--category-color": color }}
            >
              <div className="dr-category-top dr-premium-header">
                <div className="dr-category-name dr-premium-name">
                  <span className="dr-category-dot" />
                  <strong>{label}</strong>
                </div>
                <div className="dr-category-card-actions">
                  <span className="dr-category-tag dr-premium-closure">Closure&nbsp; {formatPercentage(closure)}</span>
                  <div className="dr-download-wrap dr-card-download-wrap">
                    <button
                      type="button"
                      className="dr-card-download-button"
                      title={`Download ${label} AWBs`}
                      aria-label={`Download ${label} AWBs`}
                      aria-expanded={downloadMenuCategory === key}
                      onClick={() => setDownloadMenuCategory((current) => current === key ? "" : key)}
                    >
                      <Download size={16} />
                    </button>
                    {downloadMenuCategory === key && (
                      <div className="dr-download-menu dr-card-download-menu">
                        <div className="dr-download-menu-head">
                          <strong>{label} · AWB Download</strong>
                          <button type="button" onClick={() => setDownloadMenuCategory("")} aria-label="Close download menu"><X size={14} /></button>
                        </div>
                        <div className="dr-download-options">
                          {DOWNLOAD_FIELDS.map(({ key: optionKey, label: optionLabel }) => (
                            <label key={optionKey} className="dr-download-option">
                              <input type="checkbox" checked={downloadFields.includes(optionKey)} onChange={() => toggleDownloadField(optionKey)} />
                              <span>{optionLabel}</span>
                            </label>
                          ))}
                        </div>
                        <div className="dr-download-menu-footer">
                          <button type="button" className="dr-download-all" onClick={() => setDownloadFields(DOWNLOAD_FIELDS.map(({ key: optionKey }) => optionKey))}>Select all</button>
                          <button type="button" className="dr-download-confirm" onClick={() => downloadAwbs(key)} disabled={!downloadFields.length}><Download size={13} /> Download AWBs</button>
                          <button type="button" className="dr-download-confirm dr-copy-awbs-button" onClick={() => copyAwbs(key)} disabled={!downloadFields.length}><Copy size={13} /> Copy AWBs</button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="dr-kpi-row">
                {metricTile("Total Shipments", formatNumber(dispatched), dispatched, "total", <Package size={18} />)}
                {metricTile("Delivered", formatPercentage(deliveredPct), delivered, "delivered", <CheckCircle2 size={18} />)}
                {metricTile("Pending", formatPercentage(pendingPct), pending, "pending", <AlertCircle size={18} />)}
                {metricTile("Not Attempt", formatPercentage(notAttemptPct), notAttempt, "not-attempt", <Target size={18} />)}
                {metricTile("Total Attempted", formatPercentage(attemptedPct), attempted, "attempted", <Layers size={18} />)}
              </div>

              <div className="dr-category-visual">
                <div className="dr-donut-wrap">
                  <div className="dr-donut" style={donutStyle}>
                    <div className="dr-donut-hole" aria-hidden="true" />
                  </div>
                </div>
                <div className="dr-legend-list">
                  <div className="dr-legend-row"><i className="delivered"/><span>Delivered</span><strong>{formatNumber(delivered)}</strong><b>{formatPercentage(deliveredPct)}</b></div>
                  <div className="dr-legend-row"><i className="pending"/><span>Pending</span><strong>{formatNumber(pending)}</strong><b>{formatPercentage(pendingPct)}</b></div>
                  <div className="dr-legend-row"><i className="not-attempt"/><span>Not Attempt</span><strong>{formatNumber(notAttempt)}</strong><b>{formatPercentage(notAttemptPct)}</b></div>
                  <div className="dr-legend-row dr-legend-total"><i className="attempted"/><span>Total Attempted</span><strong>{formatNumber(attempted)}</strong><b>{formatPercentage(attemptedPct)}</b></div>
                </div>
              </div>

              <div className="dr-category-bottom dr-premium-bottom">
                <span><Target size={17} />Closure Performance</span>
                <strong>{formatPercentage(closure)}</strong>
              </div>
            </div>
          );
        })}
      </div>

      {/* CENTER TABLE */}
      <div className="dr-table-card">

        <div className="dr-table-heading">
          <div className="dr-table-title-icon">
            <FileSpreadsheet size={21} />
          </div>

          <div className="dr-table-title">
            <h2>Center-wise Closure Report</h2>
            <p>
              Detailed shipment performance for selected centers · {visibleCategories.length} categories · {visibleMetrics.length} fields
            </p>
          </div>

          <div className="dr-table-actions">
            <div className="dr-table-count">
              {selectedCenters.length} {selectedCenters.length === 1 ? "Center" : "Centers"}
            </div>
            <button
              type="button"
              className="dr-snapshot-button dr-snapshot-download"
              onClick={downloadTableSnapshot}
              disabled={!selectedCenters.length || snapshotBusy}
              title="Download the complete table as PNG"
            >
              <Camera size={15} />
              Download Snapshot
            </button>
            <button
              type="button"
              className="dr-snapshot-button dr-snapshot-copy"
              onClick={copyTableSnapshot}
              disabled={!selectedCenters.length || snapshotBusy}
              title="Copy the complete table image"
            >
              <Copy size={15} />
              Copy Snapshot
            </button>
          </div>
        </div>

        <div className="dr-table-scroll">
          <table className="dr-report-table">
            <thead>
              <tr className="dr-category-header">
                <th rowSpan="2" className="dr-center-header">
                  CENTER NAME
                </th>

                {visibleCategories.map(({ key, label }) => (
                  <th
                    key={key}
                    colSpan={visibleMetrics.length}
                    className={`dr-cat-${key
                      .replaceAll(" ", "-")
                      .toLowerCase()}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>

              <tr className="dr-sub-header">
                {visibleCategories.map(({ key }) => (
                  <FragmentForCategory key={key} categoryKey={key} metrics={visibleMetrics} />
                ))}
              </tr>
            </thead>

            <tbody>
              {selectedCenters.map((center) => (
                <tr key={`${center.center}-${center.name}`}>
                  <td className="dr-center-name">
                    <div className="dr-center-cell">
                      <div className="dr-center-avatar">
                        <Building2 size={15} />
                      </div>
                      <strong>{center.name}</strong>
                    </div>
                  </td>

                  {visibleCategories.map(({ key }) => {
                    const metric =
                      center.categories?.[key] || emptyMetric();

                    return (
                      <FragmentForCategoryCells
                        key={key}
                        metric={metric}
                        categoryKey={key}
                        renderMetricCells={renderMetricCells}
                      />
                    );
                  })}
                </tr>
              ))}

              {selectedCenters.length > 0 && (
                <tr className="dr-total-row">
                  <td>
                    <strong>CENTER TOTAL</strong>
                  </td>

                  {visibleCategories.map(({ key }) => (
                    <FragmentForCategoryCells
                      key={key}
                      metric={centerTotal[key]}
                      categoryKey={key}
                      renderMetricCells={renderMetricCells}
                    />
                  ))}
                </tr>
              )}

              {selectedCenters.length === 0 && (
                <tr>
                  <td colSpan={1 + visibleCategories.length * visibleMetrics.length} className="dr-empty">
                    No data found for the selected centers.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="dr-table-footer">
          <span>
            Showing {selectedCenters.length} selected {selectedCenters.length === 1 ? "center" : "centers"}
          </span>

          <span>
            Closure = Delivered ÷ Dispatched × 100
          </span>
        </div>
        {snapshotMessage && (
          <div className="dr-snapshot-feedback" role="status">
            {snapshotMessage}
          </div>
        )}
      </div>

      {/* FOOTNOTE */}
      <div className="dr-report-note">
        <Activity size={16} />
        <span>
          Report reflects the currently loaded Excel dataset.
        </span>
      </div>
    </div>
  );
}

function FragmentForCategory({ metrics, categoryKey }) {
  const categoryClass = categoryKey.toLowerCase().replaceAll(" ", "-");

  return (
    <>
      {metrics.map(({ key, label }, index) => (
        <th
          key={key}
          className={`dr-sub-${categoryClass}${
            index === metrics.length - 1 ? " dr-category-end" : ""
          }`}
        >
          {label.toUpperCase()}
        </th>
      ))}
    </>
  );
}

function FragmentForCategoryCells({
  metric,
  categoryKey,
  renderMetricCells
}) {
  return renderMetricCells(metric, categoryKey);
}

// ALL STYLES ARE INCLUDED IN THIS FILE
const styles = `
.center-report-page {
  width: 100%;
  padding: 4px 2px 30px;
  color: #24243b;
  font-family: inherit;
  box-sizing: border-box;
}

.center-report-page *,
.dr-state * {
  box-sizing: border-box;
}

/* HEADER */

.dr-topbar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
  margin-bottom: 24px;
}

.dr-breadcrumb {
  display: flex;
  align-items: center;
  gap: 9px;
  color: #9292a9;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 11px;
}

.dr-breadcrumb strong {
  color: #6255c7;
}

.dr-topbar h1 {
  margin: 0;
  color: #25243d;
  font-size: 27px;
  font-weight: 750;
  letter-spacing: -0.8px;
}

.dr-topbar p {
  color: #85859d;
  font-size: 13px;
  margin: 8px 0 0;
}

.dr-header-actions {
  display: flex;
  gap: 10px;
}

.dr-refresh-button,
.dr-export-button,
.dr-primary-button {
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  font-weight: 650;
  transition: 0.2s ease;
}

.dr-refresh-button {
  height: 42px;
  width: 42px;
  border: 1px solid #e8e6f3;
  border-radius: 11px;
  color: #6558c9;
  background: white;
}

.dr-refresh-button:hover {
  background: #f4f2ff;
  transform: translateY(-1px);
}

.dr-export-button {
  height: 42px;
  padding: 0 17px;
  border-radius: 11px;
  color: white;
  background: linear-gradient(135deg, #6558d7, #8069e8);
  box-shadow: 0 5px 13px rgba(101, 88, 215, 0.19);
  font-size: 12px;
}

.dr-export-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 18px rgba(101, 88, 215, 0.25);
}

.dr-export-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* FILTER */

.dr-filter-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  background: white;
  border: 1px solid #eceaf5;
  border-radius: 15px;
  padding: 16px 19px;
  margin-bottom: 18px;
  box-shadow: 0 3px 15px rgba(39, 35, 90, 0.035);
}

.dr-filter-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.dr-filter-icon {
  height: 43px;
  width: 43px;
  border-radius: 12px;
  background: #f0edff;
  color: #6657ce;
  display: grid;
  place-items: center;
}

.dr-filter-left strong {
  display: block;
  font-size: 13px;
  color: #34334e;
}

.dr-filter-left span {
  display: block;
  font-size: 11px;
  color: #9695a9;
  margin-top: 4px;
}

.dr-select-box {
  width: min(320px, 48%);
  position: relative;
}

.dr-select-box select {
  appearance: none;
  width: 100%;
  height: 43px;
  padding: 0 42px 0 14px;
  border: 1px solid #e5e2f1;
  background: #faf9ff;
  border-radius: 10px;
  color: #48445f;
  font-size: 12px;
  font-weight: 650;
  outline: none;
  cursor: pointer;
}

.dr-select-box select:focus {
  border-color: #8172e0;
  box-shadow: 0 0 0 3px rgba(129, 114, 224, 0.1);
}

.dr-select-box svg {
  position: absolute;
  right: 14px;
  top: 13px;
  color: #77728f;
  pointer-events: none;
}

/* SELECTED CENTER */

.dr-selected-info {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 17px 20px;
  margin-bottom: 18px;
  color: white;
  border-radius: 15px;
  background: linear-gradient(110deg, #5145a9 0%, #7062d0 58%, #8874e5 100%);
  box-shadow: 0 8px 22px rgba(83, 69, 174, 0.15);
}

.dr-selected-avatar {
  height: 44px;
  width: 44px;
  border-radius: 13px;
  background: rgba(255,255,255,0.16);
  border: 1px solid rgba(255,255,255,0.18);
  display: grid;
  place-items: center;
}

.dr-selected-info span {
  display: block;
  font-size: 10px;
  color: rgba(255,255,255,0.72);
  margin-bottom: 4px;
}

.dr-selected-info h3 {
  font-size: 15px;
  margin: 0;
  font-weight: 700;
}

.dr-center-count {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 13px;
  border-radius: 10px;
  background: rgba(255,255,255,0.13);
}

.dr-center-count strong {
  font-size: 17px;
}

.dr-center-count span {
  margin: 0;
  color: rgba(255,255,255,0.8);
  font-size: 11px;
}

/* KPI CARDS */

.dr-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 27px;
}

.dr-kpi-card {
  min-width: 0;
  background: white;
  padding: 17px 18px;
  border: 1px solid #eeecf5;
  border-radius: 15px;
  box-shadow: 0 4px 16px rgba(39, 35, 90, 0.035);
  transition: 0.2s ease;
}

.dr-kpi-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 22px rgba(39, 35, 90, 0.07);
}

.dr-kpi-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.dr-kpi-icon {
  height: 39px;
  width: 39px;
  border-radius: 11px;
  display: grid;
  place-items: center;
}

.dr-kpi-icon.purple {
  color: #6858d4;
  background: #f0edff;
}

.dr-kpi-icon.green {
  color: #159c70;
  background: #e7f8f0;
}

.dr-kpi-icon.blue {
  color: #1689cf;
  background: #e9f5ff;
}

.dr-kpi-icon.orange {
  color: #e58b28;
  background: #fff3e4;
}

.dr-kpi-label {
  color: #77768e;
  font-size: 11px;
  font-weight: 650;
}

.dr-kpi-card h2 {
  margin: 17px 0 10px;
  font-size: 27px;
  letter-spacing: -0.8px;
  color: #292842;
  font-weight: 750;
}

.dr-kpi-percentage {
  color: #198c6b !important;
}

.dr-kpi-footer {
  padding-top: 9px;
  border-top: 1px solid #f1eff6;
  color: #9a99aa;
  font-size: 10px;
}

.dr-progress-track {
  height: 5px;
  background: #e8f2ed;
  border-radius: 20px;
  overflow: hidden;
  margin: 12px 0 10px;
}

.dr-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #13a77a, #45c79a);
  border-radius: 20px;
}

/* SECTION HEADING */

.dr-section-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 15px;
  margin-bottom: 14px;
}

.dr-section-heading h2 {
  margin: 0;
  font-size: 17px;
  color: #302f49;
  font-weight: 750;
}

.dr-section-heading p {
  margin: 5px 0 0;
  color: #9493a8;
  font-size: 11px;
}

.dr-section-badge {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 11px;
  border-radius: 9px;
  color: #6859cc;
  background: #f0edff;
  font-size: 10px;
  font-weight: 700;
}

/* DOWNLOAD FIELD PICKER */
.dr-download-wrap { position: relative; }
.dr-category-card-actions { display: flex; align-items: center; gap: 6px; }
.dr-card-download-wrap { display: flex; align-items: center; }
.dr-card-download-button { width: 25px; height: 25px; display: grid; place-items: center; border: 1px solid #e8e6f0; border-radius: 7px; background: #fff; color: #68627f; cursor: pointer; padding: 0; }
.dr-card-download-button:hover, .dr-card-download-button[aria-expanded="true"] { color: #6558cf; border-color: #c9c2f4; background: #f5f3ff; }
.dr-card-download-menu { top: calc(100% + 6px); right: 0; width: 218px; }
.dr-download-menu {
  position: absolute; right: 0; top: calc(100% + 8px); z-index: 50;
  width: 250px; padding: 12px; background: #fff; border: 1px solid #e9e7f1;
  border-radius: 12px; box-shadow: 0 14px 35px rgba(35, 31, 75, .16);
}
.dr-download-menu-head, .dr-download-menu-footer {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.dr-download-menu-head { padding-bottom: 9px; border-bottom: 1px solid #f0eff5; color: #34324d; font-size: 12px; }
.dr-download-menu-head button { border: 0; background: transparent; color: #77758a; cursor: pointer; display: grid; place-items: center; }
.dr-download-options { display: grid; gap: 2px; padding: 8px 0; }
.dr-download-option { display: flex; align-items: center; gap: 9px; padding: 7px 5px; border-radius: 7px; color: #55536b; font-size: 12px; cursor: pointer; }
.dr-download-option:hover { background: #f7f6fc; }
.dr-download-option input { accent-color: #6558cf; width: 14px; height: 14px; cursor: pointer; }
.dr-download-menu-footer { border-top: 1px solid #f0eff5; padding-top: 9px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 7px; }
.dr-download-all { border: 0; background: transparent; color: #6558cf; font-size: 11px; font-weight: 700; cursor: pointer; }
.dr-download-confirm { display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 7px; padding: 8px 10px; background: #6558cf; color: white; font-size: 11px; font-weight: 700; cursor: pointer; }
.dr-download-confirm:disabled { opacity: .45; cursor: not-allowed; }
.dr-copy-awbs-button { background: #16836a; }
@media (max-width: 700px) { .dr-card-download-menu { width: min(218px, calc(100vw - 40px)); left: auto; right: 0; } }

/* COMPACT CATEGORY PERFORMANCE CARDS */
.dr-category-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
  align-items: start;
}
.dr-category-card {
  min-width: 0;
  overflow: visible;
  position: relative;
  background: #fff;
  border: 1px solid #e9e7f3;
  border-top: 3px solid var(--category-color);
  border-radius: 13px;
  padding: 12px;
  box-shadow: 0 4px 14px rgba(45, 39, 100, .055);
  transition: box-shadow .2s ease, transform .2s ease;
}
.dr-category-card:hover { transform: translateY(-1px); box-shadow: 0 7px 18px rgba(45,39,100,.08); }
.dr-category-card-menu-open { z-index: 120; transform: none !important; }
.dr-category-top { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.dr-category-name { display:flex; align-items:center; gap:7px; }
.dr-category-name strong { color:#18234a; font-size:15px; font-weight:800; letter-spacing:-.25px; }
.dr-category-dot { width:8px; height:8px; flex:0 0 8px; border-radius:50%; background:var(--category-color); }
.dr-category-card-actions { display:flex; align-items:center; gap:6px; }
.dr-category-tag { color:#4432c4; background:#eeeaff; padding:5px 8px; border-radius:8px; font-size:11px; font-weight:800; }
.dr-card-download-button { width:30px; height:30px; display:grid; place-items:center; border:1px solid #e4e2ed; border-radius:8px; background:#fff; color:#34324f; cursor:pointer; }
.dr-card-download-button:hover,.dr-card-download-button[aria-expanded="true"] { color:#5946d2; border-color:#bdb3f4; background:#f6f3ff; }
.dr-card-download-menu { top:calc(100% + 8px); right:0; width:250px; }
.dr-download-menu { position:absolute; z-index:150; width:250px; padding:12px; background:#fff; border:1px solid #e9e7f1; border-radius:12px; box-shadow:0 14px 35px rgba(35,31,75,.18); }
.dr-download-menu-head,.dr-download-menu-footer { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.dr-download-menu-head { padding-bottom:9px; border-bottom:1px solid #f0eff5; color:#34324d; font-size:12px; }
.dr-download-menu-head button { border:0; background:transparent; color:#77758a; cursor:pointer; display:grid; place-items:center; }
.dr-download-options { display:grid; gap:2px; padding:8px 0; }
.dr-download-option { display:flex; align-items:center; gap:9px; padding:7px 5px; border-radius:7px; color:#55536b; font-size:12px; cursor:pointer; }
.dr-download-option:hover { background:#f7f6fc; }
.dr-download-option input { accent-color:#6558cf; width:15px; height:15px; cursor:pointer; }
.dr-download-menu-footer { border-top:1px solid #f0eff5; padding-top:9px; display:flex; flex-wrap:wrap; justify-content:space-between; gap:7px; }
.dr-download-all { border:0; background:transparent; color:#6558cf; font-size:11px; font-weight:700; cursor:pointer; }
.dr-download-confirm { display:inline-flex; align-items:center; gap:6px; border:0; border-radius:7px; padding:8px 10px; background:#6558cf; color:white; font-size:11px; font-weight:700; cursor:pointer; }
.dr-download-confirm:disabled { opacity:.45; cursor:not-allowed; }
.dr-copy-awbs-button { background:#16836a; }
.dr-kpi-row { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:6px; margin:12px 0 13px; }
.dr-kpi-tile { min-width:0; padding:8px 7px 7px; border:1px solid #e9eaf2; border-radius:9px; background:#fcfcff; box-shadow:0 2px 6px rgba(30,40,80,.025); }
.dr-kpi-title { display:flex; align-items:center; gap:4px; color:#18234a; font-size:10px; font-weight:750; white-space:nowrap; }
.dr-kpi-tile strong { display:block; margin-top:7px; color:#17234b; font-size:clamp(16px,1.45vw,22px); line-height:1; letter-spacing:-.5px; font-weight:850; white-space:nowrap; }
.dr-kpi-tile small { display:block; margin-top:4px; color:#8b8da3; font-size:9px; }
.dr-kpi-tile.total { background:#f2f7ff; border-color:#d7e6ff; }
.dr-kpi-tile.total .dr-kpi-title,.dr-kpi-tile.total strong { color:#1556b5; }
.dr-kpi-tile.delivered { background:#f5fdf8; border-color:#dcfce7; }
.dr-kpi-tile.delivered .dr-kpi-title,.dr-kpi-tile.delivered strong { color:#159765; }
.dr-kpi-tile.pending { background:#fff8f8; border-color:#fee2e2; }
.dr-kpi-tile.pending .dr-kpi-title,.dr-kpi-tile.pending strong { color:#e56b73; }
.dr-kpi-tile.not-attempt { background:#fcfcfd; border-color:#f0f1f3; }
.dr-kpi-tile.not-attempt .dr-kpi-title,.dr-kpi-tile.not-attempt strong { color:#aeb4bd; }
.dr-kpi-tile.attempted { background:#f0f7ff; border-color:#d7e9ff; }
.dr-kpi-tile.attempted .dr-kpi-title,.dr-kpi-tile.attempted strong { color:#1768c4; }
.dr-category-visual { display:grid; grid-template-columns:105px minmax(0,1fr); align-items:center; gap:12px; padding:0 3px 10px; }
.dr-donut-wrap { display:flex; justify-content:center; align-items:center; }
.dr-donut { width:clamp(82px,8vw,112px); aspect-ratio:1; border-radius:50%; display:grid; place-items:center; filter:drop-shadow(0 5px 8px rgba(42,48,90,.12)); }
.dr-donut-hole { width:58%; height:58%; border-radius:50%; background:#fff; display:flex; flex-direction:column; align-items:center; justify-content:center; box-shadow:inset 0 0 0 1px #f0eff6; }
.dr-donut-hole strong { color:#18234a; font-size:clamp(15px,1.5vw,21px); font-weight:850; letter-spacing:-1px; }
.dr-donut-hole span { margin-top:1px; color:#666982; font-size:9px; }
.dr-legend-list { min-width:0; display:grid; }
.dr-legend-row { display:grid; grid-template-columns:10px minmax(65px,1fr) auto auto; align-items:center; gap:7px; min-height:31px; border-bottom:1px solid #e9e8f0; color:#18234a; }
.dr-legend-row i { width:9px; height:9px; border-radius:4px; background:#6ee7b7; }
.dr-legend-row i.pending { background:#fca5a5; }
.dr-legend-row i.not-attempt { background:#e5e7eb; border:1px solid #dfe2e7; }
.dr-legend-row i.attempted { background:#5141cf; }
.dr-legend-row span { font-size:10px; font-weight:700; }
.dr-legend-row strong,.dr-legend-row b { font-size:10px; font-weight:800; white-space:nowrap; }
.dr-legend-row b { min-width:52px; text-align:right; }
.dr-legend-total { margin-top:5px; padding:0 7px; min-height:34px; border:1px solid #e4ddff; border-radius:12px; background:#f1edff; }
.dr-category-bottom { display:flex; justify-content:space-between; align-items:center; color:#777991; font-size:10px; }
.dr-category-bottom span { display:flex; align-items:center; gap:9px; }
.dr-category-bottom strong { color:#fff; background:#4c36d5; border-radius:8px; padding:5px 10px; font-size:15px; font-weight:850; }
.dr-premium-bottom { padding:7px 9px; border-radius:13px; background:#eeeaff; color:#211b68; }
.dr-premium-bottom span { font-size:11px; font-weight:800; }
.dr-premium-bottom span svg { color:#4c36d5; width:16px; height:16px; }
@media (max-width:1100px) { .dr-kpi-row { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@media (max-width:760px) { .dr-category-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px; } .dr-kpi-row { grid-template-columns:repeat(3,minmax(0,1fr)); } .dr-category-visual { grid-template-columns:76px minmax(0,1fr); gap:8px; } .dr-donut { width:76px; } }
@media (max-width:420px) { .dr-kpi-row { grid-template-columns:repeat(2,minmax(0,1fr)); } .dr-category-card { padding:9px; } .dr-category-name strong { font-size:13px; } .dr-legend-row { gap:5px; grid-template-columns:8px minmax(45px,1fr) auto auto; } .dr-legend-row span { font-size:9px; } .dr-legend-row strong,.dr-legend-row b { font-size:9px; } .dr-category-visual { grid-template-columns:1fr; } .dr-donut-wrap { display:none; } }

/* TABLE */

.dr-table-card {
  background: white;
  border: 1px solid #ebe9f3;
  border-radius: 15px;
  overflow: hidden;
  box-shadow: 0 4px 17px rgba(39, 35, 90, 0.04);
}

.dr-table-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid #efedf5;
}

.dr-table-title-icon {
  height: 42px;
  width: 42px;
  display: grid;
  place-items: center;
  border-radius: 11px;
  background: #f0edff;
  color: #6859ce;
}

.dr-table-title h2 {
  margin: 0;
  font-size: 14px;
  color: #302f49;
  font-weight: 750;
}

.dr-table-title p {
  margin: 5px 0 0;
  font-size: 10px;
  color: #9695a9;
}

.dr-table-count {
  margin-left: auto;
  background: #f2f0ff;
  color: #6558c7;
  border-radius: 8px;
  padding: 7px 11px;
  font-size: 10px;
  font-weight: 750;
}

.dr-table-scroll {
  width: 100%;
  overflow: auto;
}

.dr-report-table {
  width: 100%;
  min-width: 1450px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 11px;
}

.dr-report-table th,
.dr-report-table td {
  padding: 12px 10px;
  text-align: center;
  white-space: nowrap;
  border-bottom: 1px solid #f0eef5;
  border-right: 1px solid #f0eef5;
}

.dr-report-table th:last-child,
.dr-report-table td:last-child {
  border-right: none;
}

.dr-report-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
}

.dr-category-header th {
  color: white;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.35px;
  padding: 14px 10px;
}

.dr-category-header .dr-center-header {
  background: #49456c;
}

.dr-cat-b2c-cod {
  background: #6256c7;
}

.dr-cat-b2c-prepaid {
  background: #1689c8;
}

.dr-cat-b2b {
  background: #8060c9;
}

.dr-cat-heavy {
  background: #d18a32;
}

.dr-sub-header th {
  background: #f6f5fa;
  color: #77758e;
  font-size: 9px;
  font-weight: 750;
  padding: 11px 9px;
}

.dr-report-table tbody tr {
  background: white;
  transition: background 0.15s ease;
}

.dr-report-table tbody tr:hover:not(.dr-total-row) {
  background: #f9f8ff;
}

.dr-report-table tbody td {
  color: #55546c;
  font-size: 11px;
}

.dr-report-table .dr-center-name {
  text-align: left;
  min-width: 185px;
  font-weight: 650;
  color: #3f3d59;
}

.dr-center-cell {
  display: flex;
  align-items: center;
  gap: 9px;
}

.dr-center-avatar {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: #f0edff;
  color: #6b5bcf;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.dr-num {
  font-weight: 650;
  color: #55536d !important;
}

.dr-delivered {
  color: #15956c !important;
  font-weight: 700;
}

.dr-not-attempt {
  color: #d88a32 !important;
  font-weight: 650;
}

.dr-closure {
  display: inline-flex;
  min-width: 65px;
  justify-content: center;
  padding: 5px 8px;
  border-radius: 7px;
  font-size: 10px;
  font-weight: 750;
}

.dr-closure.good {
  background: #e8f8f0;
  color: #13875f;
}

.dr-closure.medium {
  background: #fff5df;
  color: #b7791f;
}

.dr-closure.low {
  background: #ffeded;
  color: #d44d4d;
}

/* TOTAL ROW */

.dr-report-table .dr-total-row td {
  background: #eeecff;
  color: #5146a9;
  font-weight: 800;
  border-bottom: none;
  border-top: 2px solid #d9d4ff;
}

.dr-total-row td:first-child {
  text-align: left;
  padding-left: 17px;
}

.dr-total-row .dr-closure.good {
  background: #d7f3e5;
}

.dr-total-row .dr-closure.medium {
  background: #ffedc9;
}

.dr-total-row .dr-closure.low {
  background: #ffdddd;
}

.dr-empty {
  text-align: center !important;
  padding: 45px !important;
  color: #9998aa !important;
}

.dr-table-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 13px 19px;
  background: #fcfbff;
  border-top: 1px solid #efedf5;
  color: #9695a9;
  font-size: 10px;
}

.dr-report-note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 15px;
  color: #9291a7;
  font-size: 10px;
}

/* LOADING AND ERROR */

.dr-state {
  min-height: 350px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #6859cc;
  text-align: center;
  gap: 10px;
}

.dr-state h3 {
  margin: 8px 0 0;
  font-size: 17px;
  color: #34334d;
}

.dr-state p {
  color: #9291a5;
  font-size: 12px;
  margin: 0;
}

.dr-spin {
  animation: dr-spin 1s linear infinite;
}

@keyframes dr-spin {
  to {
    transform: rotate(360deg);
  }
}

.dr-error {
  color: #d64c4c;
}

.dr-primary-button {
  background: #6859cc;
  color: white;
  padding: 10px 17px;
  border-radius: 9px;
  margin-top: 8px;
}

/* RESPONSIVE */

@media (max-width: 1150px) {
  .dr-kpi-grid,
  .dr-category-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .dr-topbar {
    flex-direction: column;
  }

  .dr-topbar h1 {
    font-size: 23px;
  }

  .dr-header-actions {
    width: 100%;
  }

  .dr-export-button {
    flex: 1;
  }

  .dr-filter-card {
    align-items: stretch;
    flex-direction: column;
  }

  .dr-select-box {
    width: 100%;
  }

  .dr-selected-info {
    padding: 14px;
  }

  .dr-kpi-grid,
  .dr-category-grid {
    grid-template-columns: 1fr 1fr;
    gap: 9px;
  }

  .dr-kpi-card {
    padding: 13px;
  }

  .dr-kpi-card h2 {
    font-size: 22px;
  }

  .dr-kpi-label {
    font-size: 10px;
  }

  .dr-section-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .dr-table-footer {
    align-items: flex-start;
    flex-direction: column;
  }
}

@media (max-width: 420px) {
  .dr-kpi-grid,
  .dr-category-grid {
    grid-template-columns: 1fr;
  }
}


/* SEARCHABLE CENTER DROPDOWN */
.dr-filter-card {
  position: relative;
  z-index: 30;
}

.dr-search-dropdown {
  width: min(350px, 50%);
  position: relative;
  z-index: 31;
}

.dr-search-input {
  height: 46px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 13px;
  border: 1px solid #e7e4f1;
  border-radius: 11px;
  background: #faf9ff;
  color: #77728f;
  transition: 0.2s ease;
}

.dr-search-input.active {
  background: #ffffff;
  border-color: #7667d9;
  box-shadow: 0 0 0 3px rgba(118, 103, 217, 0.10);
}

.dr-search-input input {
  width: 100%;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: #393750;
  font-size: 12px;
  font-weight: 600;
}

.dr-search-input input::placeholder {
  color: #817d98;
  font-weight: 500;
  opacity: 1;
}

.dr-search-input > svg:last-child {
  flex-shrink: 0;
  transition: transform 0.2s ease;
}

.dr-search-input > svg.rotated {
  transform: rotate(180deg);
}

.dr-search-clear {
  border: none;
  background: #eeecf7;
  color: #77728f;
  width: 25px;
  height: 25px;
  border-radius: 7px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
}

.dr-search-clear:hover {
  background: #e2def8;
  color: #5d50bd;
}

.dr-dropdown-overlay {
  position: fixed;
  inset: 0;
  z-index: 29;
  width: 100%;
  height: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: default;
}


.dr-center-multi-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 13px;
  border-bottom: 1px solid #f0eef7;
  background: #fbfaff;
}
.dr-center-multi-actions button {
  border: 1px solid #e6e2f5;
  background: #fff;
  color: #6255c7;
  border-radius: 7px;
  padding: 6px 10px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.dr-center-multi-actions .dr-center-done {
  margin-left: auto;
  color: #fff;
  border-color: #6658cf;
  background: #6658cf;
}
.dr-center-option-checkbox {
  width: 17px;
  height: 17px;
  accent-color: #6658cf;
  margin-left: auto;
  pointer-events: none;
}

.dr-search-options {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  z-index: 32;
  max-height: 310px;
  overflow-y: auto;
  padding: 7px;
  background: #ffffff;
  border: 1px solid #eae7f3;
  border-radius: 13px;
  box-shadow: 0 12px 35px rgba(43, 36, 91, 0.16);
  animation: dr-dropdown-show 0.18s ease;
}

@keyframes dr-dropdown-show {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.dr-options-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 11px;
  color: #9995ad;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.6px;
  border-bottom: 1px solid #f0eef5;
  margin-bottom: 5px;
}

.dr-center-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px;
  border: none;
  border-radius: 9px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: 0.15s ease;
}

.dr-center-option:hover {
  background: #f6f4ff;
}

.dr-center-option.selected {
  background: #efedff;
}

.dr-option-avatar {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: #f0edff;
  color: #6959cf;
  flex-shrink: 0;
}

.dr-option-name {
  flex: 1;
  color: #45425f;
  font-size: 12px;
  font-weight: 650;
}

.dr-center-option.selected .dr-option-name {
  color: #5e50c2;
}

.dr-option-check {
  color: #6859ce;
  flex-shrink: 0;
}

.dr-no-results {
  min-height: 140px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #aaa6bc;
}

.dr-no-results strong {
  color: #55516f;
  font-size: 12px;
}

.dr-no-results span {
  font-size: 10px;
}

/* CATEGORY-SPECIFIC TABLE COLOR THEMES */

/* Group headers */
.dr-category-header .dr-cat-b2c-cod {
  background: #5549b9 !important;
  color: #ffffff;
}

.dr-category-header .dr-cat-b2c-prepaid {
  background: #087e9e !important;
  color: #ffffff;
}

.dr-category-header .dr-cat-b2b {
  background: #7550b5 !important;
  color: #ffffff;
}

.dr-category-header .dr-cat-heavy {
  background: #c47a20 !important;
  color: #ffffff;
}

/* Subheaders use category classes, not column positions.
   This keeps the theme correct when categories/metrics are hidden. */
.dr-report-table .dr-sub-b2c-cod {
  background: #efedff;
  color: #5549b9;
}

.dr-report-table .dr-sub-b2c-prepaid {
  background: #e5f6fa;
  color: #087e9e;
}

.dr-report-table .dr-sub-b2b {
  background: #f2ebfc;
  color: #7550b5;
}

.dr-report-table .dr-sub-heavy {
  background: #fff3e3;
  color: #b87319;
}

/* Body cells are styled by their category identity.
   No nth-child dependency: hiding one field won't shift colors. */
.dr-report-table tbody td.dr-cell-b2c-cod {
  background-color: #faf9ff;
}

.dr-report-table tbody td.dr-cell-b2c-prepaid {
  background-color: #f1fafc;
}

.dr-report-table tbody td.dr-cell-b2b {
  background-color: #faf7ff;
}

.dr-report-table tbody td.dr-cell-heavy {
  background-color: #fffbf5;
}

/* Separator follows the last visible field of each category */
.dr-report-table .dr-category-end {
  border-right: 2px solid #dedbea !important;
}

/* Keep the total row visually distinct */
.dr-report-table tbody .dr-total-row td {
  background: #eeecff !important;
  border-top: 2px solid #c9c1fa;
}

/* Hover without losing category identity */
.dr-report-table tbody tr:hover:not(.dr-total-row) td {
  filter: brightness(0.975);
}

@media (max-width: 700px) {
  .dr-search-dropdown {
    width: 100%;
  }
}


/* CUSTOM REPORT VIEW CHECKBOXES */
.dr-view-settings {
  margin: 0 0 18px;
  border: 1px solid #e9e6f3;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 14px rgba(39, 35, 90, 0.035);
  overflow: visible;
}

.dr-view-settings-toggle {
  width: 100%;
  min-height: 54px;
  padding: 13px 17px;
  border: 0;
  border-radius: 14px;
  background: linear-gradient(100deg, #fbfaff, #f7f8ff);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  color: #494568;
}

.dr-view-settings-title,
.dr-view-settings-action {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  font-size: 12px;
  font-weight: 750;
}

.dr-view-settings-title svg { color: #6c5bd0; }
.dr-view-settings-action { color: #77728f; font-size: 10px; }
.dr-view-settings-action svg { transition: transform .2s ease; }
.dr-view-settings-action svg.rotated { transform: rotate(180deg); }

.dr-view-settings-content {
  padding: 17px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px 25px;
  border-top: 1px solid #efedf6;
}

.dr-check-group { min-width: 0; }
.dr-check-group-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}
.dr-check-group-heading strong {
  color: #45425f;
  font-size: 11px;
  font-weight: 800;
}
.dr-check-shortcuts { display: flex; gap: 10px; }
.dr-check-shortcuts button,
.dr-view-selection-summary button {
  padding: 0;
  border: 0;
  background: transparent;
  color: #6859cc;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}
.dr-check-shortcuts button:hover,
.dr-view-selection-summary button:hover { text-decoration: underline; }

.dr-check-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.dr-check-chip {
  --check-color: #6859cc;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 7px 11px;
  border: 1px solid #e9e6f1;
  border-radius: 9px;
  background: #fff;
  color: #77748c;
  cursor: pointer;
  user-select: none;
  font-size: 10px;
  font-weight: 650;
  transition: .15s ease;
}
.dr-check-chip:hover { border-color: var(--check-color); background: #fbfaff; }
.dr-check-chip.checked {
  border-color: color-mix(in srgb, var(--check-color) 38%, white);
  background: color-mix(in srgb, var(--check-color) 9%, white);
  color: var(--check-color);
}
.dr-check-chip input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.dr-custom-check {
  width: 15px;
  height: 15px;
  border: 1.5px solid #c9c5d8;
  border-radius: 4px;
  display: inline-grid;
  place-items: center;
  flex: 0 0 15px;
  background: #fff;
}
.dr-check-chip.checked .dr-custom-check {
  border-color: var(--check-color);
  background: var(--check-color);
}
.dr-check-chip.checked .dr-custom-check::after {
  content: "";
  width: 7px;
  height: 4px;
  border-left: 1.5px solid white;
  border-bottom: 1.5px solid white;
  transform: rotate(-45deg) translateY(-1px);
}
.metric-chip { --check-color: #168b83; }

.dr-view-selection-summary {
  grid-column: 1 / -1;
  padding-top: 12px;
  border-top: 1px solid #f0eef5;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  color: #9693a8;
  font-size: 10px;
}

@media (max-width: 700px) {
  .dr-view-settings-content { grid-template-columns: 1fr; }
  .dr-view-selection-summary { align-items: flex-start; flex-direction: column; }
  .dr-view-settings-toggle { align-items: flex-start; }
}


/* Dynamic category cell colors (remain correct when columns are unchecked) */
.dr-report-table tbody td.dr-cell-b2c-cod { background-color: #faf9ff; }
.dr-report-table tbody td.dr-cell-b2c-prepaid { background-color: #f2fafc; }
.dr-report-table tbody td.dr-cell-b2b { background-color: #faf7ff; }
.dr-report-table tbody td.dr-cell-heavy { background-color: #fffbf4; }
.dr-report-table tbody tr.dr-total-row td { background: #eeecff !important; }

/* COMPACT TABLE: width follows the fields currently selected */
.dr-table-scroll {
  width: 100%;
  max-width: 100%;
  overflow: auto;
}

.dr-report-table {
  width: max-content;
  min-width: 0;
  max-width: none;
  table-layout: auto;
  border-collapse: separate;
  border-spacing: 0;
}

.dr-report-table th,
.dr-report-table td {
  padding: 8px 10px;
  line-height: 1.25;
  font-size: 10px;
}

.dr-report-table .dr-center-header,
.dr-report-table .dr-center-name {
  width: 1%;
  min-width: 190px;
  max-width: 260px;
}

.dr-report-table .dr-center-name {
  white-space: normal;
  overflow-wrap: anywhere;
}

.dr-report-table .dr-center-cell {
  gap: 7px;
}

.dr-report-table .dr-center-avatar {
  width: 25px;
  height: 25px;
}

.dr-report-table thead th {
  padding: 9px 8px;
}

.dr-report-table .dr-sub-header th {
  padding: 8px 8px;
  font-size: 9px;
}

.dr-report-table tbody td {
  min-width: 68px;
  padding: 9px 9px;
}

.dr-report-table tbody td.dr-center-name {
  min-width: 190px;
}

.dr-report-table .dr-closure {
  min-width: 58px;
  padding: 4px 6px;
  font-size: 9px;
}

.dr-table-heading {
  padding: 14px 17px;
}

.dr-table-title-icon {
  width: 36px;
  height: 36px;
}

.dr-table-footer {
  padding: 10px 16px;
}

@media (max-width: 700px) {
  .dr-report-table .dr-center-header,
  .dr-report-table .dr-center-name,
  .dr-report-table tbody td.dr-center-name {
    min-width: 155px;
  }

  .dr-report-table th,
  .dr-report-table td {
    padding: 7px 7px;
  }
}


/* TABLE SNAPSHOT ACTIONS */
.dr-table-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

.dr-snapshot-button {
  min-height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 11px;
  border: 1px solid #e7e3f4;
  border-radius: 8px;
  background: #ffffff;
  color: #5d54ae;
  font-size: 10px;
  font-weight: 750;
  cursor: pointer;
  transition: 0.18s ease;
  white-space: nowrap;
}

.dr-snapshot-button:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: #bcb3f0;
  background: #f6f4ff;
}

.dr-snapshot-copy {
  color: #087e75;
  border-color: #d8eeeb;
}

.dr-snapshot-copy:hover:not(:disabled) {
  background: #effaf8;
  border-color: #a9ddd5;
}

.dr-snapshot-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.dr-snapshot-feedback {
  padding: 9px 18px;
  border-top: 1px solid #efedf5;
  background: #f8f7ff;
  color: #6558c7;
  font-size: 11px;
  font-weight: 650;
}

@media (max-width: 760px) {
  .dr-table-heading { flex-wrap: wrap; }
  .dr-table-actions {
    width: 100%;
    margin-left: 0;
    justify-content: flex-start;
  }
}


/* FOUR CATEGORIES IN ONE ROW — KEEP THE ORIGINAL PREMIUM CARD DESIGN */
.dr-category-grid {
  display: grid !important;
  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
  gap: 10px !important;
  width: 100%;
  margin-bottom: 16px;
  overflow: visible;
  align-items: stretch;
}
.dr-category-card {
  min-width: 0;
  padding: 10px !important;
  border-radius: 12px !important;
}
.dr-category-name strong { font-size: 13px !important; }
.dr-category-tag { padding: 4px 7px !important; font-size: 10px !important; }
.dr-card-download-button { width: 28px !important; height: 28px !important; }
.dr-kpi-row {
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 6px !important;
  margin: 10px 0 11px !important;
}
.dr-kpi-tile { padding: 7px !important; }
.dr-kpi-title { font-size: 9px !important; gap: 4px !important; }
.dr-kpi-title svg { width: 13px; height: 13px; }
.dr-kpi-tile strong { font-size: clamp(14px, 1.2vw, 18px) !important; }
.dr-kpi-tile small { font-size: 8px !important; }
.dr-category-visual {
  display: grid !important;
  grid-template-columns: 70px minmax(0, 1fr) !important;
  gap: 7px !important;
  padding-bottom: 8px !important;
}
.dr-donut { width: 68px !important; }
.dr-legend-row {
  grid-template-columns: 8px minmax(0, 1fr) auto !important;
  gap: 4px !important;
  min-height: 27px !important;
}
.dr-legend-row span { font-size: 9px !important; }
.dr-legend-row strong { font-size: 9px !important; }
.dr-legend-row b { display: none; }
.dr-premium-bottom { padding: 6px 8px !important; }
.dr-premium-bottom span { font-size: 9px !important; }
.dr-premium-bottom span svg { width: 14px !important; height: 14px !important; }
.dr-premium-bottom strong { font-size: 12px !important; padding: 4px 7px !important; }
@media (max-width: 1180px) {
  .dr-category-grid {
    grid-template-columns: repeat(4, minmax(250px, 1fr)) !important;
    overflow-x: auto;
    padding-bottom: 8px;
  }
}
@media (max-width: 600px) {
  .dr-category-grid {
    grid-template-columns: repeat(4, minmax(240px, 1fr)) !important;
    overflow-x: auto;
  }
}

/* KPI layout: first row has Total Shipments + Delivered; second row has three status tiles */
.dr-kpi-row {
  display: grid !important;
  grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
  gap: 6px !important;
}
.dr-kpi-row > .dr-kpi-tile:nth-child(1),
.dr-kpi-row > .dr-kpi-tile:nth-child(2) {
  grid-column: span 3 !important;
}
.dr-kpi-row > .dr-kpi-tile:nth-child(3),
.dr-kpi-row > .dr-kpi-tile:nth-child(4),
.dr-kpi-row > .dr-kpi-tile:nth-child(5) {
  grid-column: span 2 !important;
}
.dr-kpi-tile { min-width: 0; }
.dr-kpi-title { white-space: nowrap; }

`;
