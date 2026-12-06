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
  Copy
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

export default function SeniorManagerReport({ datasetId }) {
  const [seniorManagers, setSeniorManagers] = useState([]);
  const [centerRows, setCenterRows] = useState([]);
  const [selectedSeniorManager, setSelectedSeniorManager] = useState("Rajoo");
  const [seniorManagerSearch, setSeniorManagerSearch] = useState("");
  const [seniorManagerDropdownOpen, setSeniorManagerDropdownOpen] = useState(false);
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

  const filteredSeniorManagers = useMemo(() => {
    const query = seniorManagerSearch.trim().toLowerCase();

    return seniorManagers.filter((seniorManager) =>
      String(seniorManager).toLowerCase().includes(query)
    );
  }, [seniorManagers, seniorManagerSearch]);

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

  // LOAD SENIOR MANAGER REPORT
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
        `${API}/${datasetId}/senior-manager-report`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load Senior Manager report."
        );
      }

      const seniorManagerList = Array.isArray(result.seniorManagers)
        ? result.seniorManagers
        : [];

      const centers = Array.isArray(result.centerRows)
        ? result.centerRows
        : [];

      setSeniorManagers(seniorManagerList);
      setCenterRows(centers);

      setSelectedSeniorManager((previous) => {
        if (previous && seniorManagerList.includes(previous)) {
          return previous;
        }

        // Prefer Rajoo on the first load; otherwise use the first available Senior Manager.
        const preferredSeniorManager = seniorManagerList.find(
          (seniorManager) => String(seniorManager).trim().toLowerCase() === "rajoo"
        );

        return preferredSeniorManager || seniorManagerList[0] || "";
      });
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

  // SELECTED SENIOR MANAGER CENTERS
  const selectedCenters = useMemo(() => {
    if (!selectedSeniorManager) return [];

    return centerRows
      .filter((center) => center.seniorManager === selectedSeniorManager)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [centerRows, selectedSeniorManager]);

  // SENIOR MANAGER TOTAL
  const seniorManagerTotal = useMemo(() => {
    const total = emptyCategories();

    selectedCenters.forEach((center) => {
      CATEGORIES.forEach(({ key }) => {
        METRICS.forEach((metric) => {
          total[key][metric] += Number(
            center.categories?.[key]?.[metric] || 0
          );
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
      result.dispatched += seniorManagerTotal[key].dispatched;
      result.delivered += seniorManagerTotal[key].delivered;
      result.notAttempt += seniorManagerTotal[key].notAttempt;
      result.pending += seniorManagerTotal[key].pending;
    });

    result.closure = result.dispatched
      ? (result.delivered / result.dispatched) * 100
      : 0;

    return result;
  }, [seniorManagerTotal]);

  // EXPORT CSV - exports only the selected categories and metrics
  const exportCSV = () => {
    const headers = [
      "Center",
      ...visibleCategories.flatMap(({ label }) =>
        visibleMetrics.map(({ csvLabel }) => `${label} ${csvLabel}`)
      )
    ];

    const rows = selectedCenters.map((center) => [
      center.name,
      ...visibleCategories.flatMap(({ key }) => {
        const metric = center.categories?.[key] || emptyMetric();
        return visibleMetrics.map(({ key: metricKey }) =>
          metricKey === "closure"
            ? formatPercentage(getClosure(metric))
            : metric[metricKey]
        );
      })
    ]);

    const totalRow = [
      "SENIOR MANAGER TOTAL",
      ...visibleCategories.flatMap(({ key }) => {
        const metric = seniorManagerTotal[key];
        return visibleMetrics.map(({ key: metricKey }) =>
          metricKey === "closure"
            ? formatPercentage(getClosure(metric))
            : metric[metricKey]
        );
      })
    ];

    const csv = [headers, ...rows, totalRow]
      .map((row) =>
        row
          .map((value) =>
            `"${String(value ?? "").replace(/"/g, '""')}"`
          )
          .join(",")
      )
      .join("\n");

    const blob = new Blob(
      ["\uFEFF" + csv],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedSeniorManager || "Senior_Manager"}_Closure_Report.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Capture the complete table with html2canvas. Unlike SVG foreignObject,
  // this renders the DOM directly and avoids the blank-PNG/toBlob failure.
  const createTableSnapshot = async () => {
    const sourceCard = document.querySelector(
      ".director-report-page .dr-table-card"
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
      const safeSeniorManager = (selectedSeniorManager || "Senior_Manager").replace(/[^a-z0-9-_]+/gi, "_");
      link.href = url;
      link.download = `${safeSeniorManager}_Closure_Table.png`;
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

        <h3>Loading Senior Manager Report</h3>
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

        <h3>Unable to Load Senior Manager Report</h3>
        <p>{error}</p>

        <button onClick={loadReport} className="dr-primary-button">
          <RefreshCw size={16} />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="director-report-page">
      <style>{styles}</style>

      {/* PAGE HEADER */}
      <div className="dr-topbar">
        <div>
          <div className="dr-breadcrumb">
            <span>Analytics</span>
            <span>/</span>
            <strong>Senior Manager Performance</strong>
          </div>

          <h1>Senior Manager-wise Closure</h1>

          <p>
            Monitor dispatch, delivery and closure performance
            across all assigned centers.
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

          <button
            className="dr-export-button"
            onClick={exportCSV}
            disabled={!selectedCenters.length}
          >
            <Download size={17} />
            Export Report
          </button>
        </div>
      </div>

      {/* SEARCHABLE SENIOR MANAGER FILTER */}
      <div className="dr-filter-card">
        <div className="dr-filter-left">
          <div className="dr-filter-icon">
            <UserRound size={20} />
          </div>

          <div>
            <strong>Senior Manager Selection</strong>
            <span>Search and select a Senior Manager</span>
          </div>
        </div>

        <div className="dr-search-dropdown">
          <div className={`dr-search-input ${seniorManagerDropdownOpen ? "active" : ""}`}>
            <Search size={18} />

            <input
              type="text"
              value={seniorManagerSearch}
              placeholder={selectedSeniorManager || "Search Senior Manager..."}
              aria-label="Search Senior Manager"
              aria-expanded={seniorManagerDropdownOpen}
              onFocus={() => setSeniorManagerDropdownOpen(true)}
              onChange={(event) => {
                setSeniorManagerSearch(event.target.value);
                setSeniorManagerDropdownOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSeniorManagerDropdownOpen(false);
                }

                if (event.key === "Enter" && filteredSeniorManagers.length > 0) {
                  setSelectedSeniorManager(filteredSeniorManagers[0]);
                  setSeniorManagerSearch("");
                  setSeniorManagerDropdownOpen(false);
                }
              }}
            />

            {seniorManagerSearch && (
              <button
                type="button"
                className="dr-search-clear"
                aria-label="Clear search"
                onClick={() => setSeniorManagerSearch("")}
              >
                <X size={15} />
              </button>
            )}

            <ChevronDown
              size={17}
              className={seniorManagerDropdownOpen ? "rotated" : ""}
            />
          </div>

          {seniorManagerDropdownOpen && (
            <>
              <button
                type="button"
                className="dr-dropdown-overlay"
                aria-label="Close Senior Manager list"
                onClick={() => setSeniorManagerDropdownOpen(false)}
              />

              <div className="dr-search-options">
                <div className="dr-options-heading">
                  <span>AVAILABLE SENIOR MANAGERS</span>
                  <span>{filteredSeniorManagers.length} Results</span>
                </div>

                {filteredSeniorManagers.length > 0 ? (
                  filteredSeniorManagers.map((seniorManager) => (
                    <button
                      type="button"
                      key={seniorManager}
                      className={`dr-director-option ${
                        selectedSeniorManager === seniorManager ? "selected" : ""
                      }`}
                      onClick={() => {
                        setSelectedSeniorManager(seniorManager);
                        setSeniorManagerSearch("");
                        setSeniorManagerDropdownOpen(false);
                      }}
                    >
                      <span className="dr-option-avatar">
                        <UserRound size={16} />
                      </span>

                      <span className="dr-option-name">{seniorManager}</span>

                      {selectedSeniorManager === seniorManager && (
                        <CheckCircle2 size={17} className="dr-option-check" />
                      )}
                    </button>
                  ))
                ) : (
                  <div className="dr-no-results">
                    <Search size={22} />
                    <strong>No Senior Manager Found</strong>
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

      {/* SELECTED SENIOR MANAGER */}
      <div className="dr-selected-info">
        <div className="dr-selected-avatar">
          <UserRound size={23} />
        </div>

        <div>
          <span>Currently viewing</span>
          <h3>{selectedSeniorManager || "No Senior Manager Selected"}</h3>
        </div>

        <div className="dr-center-count">
          <Building2 size={17} />
          <strong>{formatNumber(selectedCenters.length)}</strong>
          <span>Centers</span>
        </div>
      </div>

      {/* KPI CARDS */}
      <div className="dr-kpi-grid">

        <div className="dr-kpi-card">
          <div className="dr-kpi-top">
            <div className="dr-kpi-icon purple">
              <Package size={21} />
            </div>
            <span className="dr-kpi-label">Total Dispatched</span>
          </div>

          <h2>{formatNumber(summary.dispatched)}</h2>

          <div className="dr-kpi-footer">
            <span>All categories combined</span>
          </div>
        </div>

        <div className="dr-kpi-card">
          <div className="dr-kpi-top">
            <div className="dr-kpi-icon green">
              <CheckCircle2 size={21} />
            </div>
            <span className="dr-kpi-label">Total Delivered</span>
          </div>

          <h2>{formatNumber(summary.delivered)}</h2>

          <div className="dr-kpi-footer">
            <span>Successfully delivered</span>
          </div>
        </div>

        <div className="dr-kpi-card">
          <div className="dr-kpi-top">
            <div className="dr-kpi-icon blue">
              <TrendingUp size={21} />
            </div>
            <span className="dr-kpi-label">Overall Closure</span>
          </div>

          <h2 className="dr-kpi-percentage">
            {formatPercentage(summary.closure)}
          </h2>

          <div className="dr-progress-track">
            <div
              className="dr-progress-fill"
              style={{
                width: `${Math.min(summary.closure, 100)}%`
              }}
            />
          </div>
        </div>

        <div className="dr-kpi-card">
          <div className="dr-kpi-top">
            <div className="dr-kpi-icon orange">
              <Activity size={21} />
            </div>
            <span className="dr-kpi-label">Not Attempt</span>
          </div>

          <h2>{formatNumber(summary.notAttempt)}</h2>

          <div className="dr-kpi-footer">
            <span>Dispatch mode shipments</span>
          </div>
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
          const metric = seniorManagerTotal[key];
          const closure = getClosure(metric);

          return (
            <div
              className="dr-category-card"
              key={key}
              style={{ "--category-color": color }}
            >
              <div className="dr-category-top">
                <div className="dr-category-name">
                  <span className="dr-category-dot" />
                  <strong>{label}</strong>
                </div>

                <span className="dr-category-tag">
                  {formatPercentage(closure)}
                </span>
              </div>

              <div className="dr-category-main">
                <div>
                  <span>Total Dispatched</span>
                  <h3>{formatNumber(metric.dispatched)}</h3>
                </div>

                <div className="dr-category-delivered">
                  <span>Delivered</span>
                  <strong>{formatNumber(metric.delivered)}</strong>
                </div>
              </div>

              <div className="dr-category-progress">
                <div
                  style={{
                    width: `${Math.min(closure, 100)}%`
                  }}
                />
              </div>

              <div className="dr-category-bottom">
                <span>
                  <Target size={14} />
                  Closure Performance
                </span>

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
              Detailed shipment performance for each center · {visibleCategories.length} categories · {visibleMetrics.length} fields
            </p>
          </div>

          <div className="dr-table-actions">
            <div className="dr-table-count">
              {selectedCenters.length} Centers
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
                <tr key={`${center.seniorManager}-${center.name}`}>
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
                    <strong>SENIOR MANAGER TOTAL</strong>
                  </td>

                  {visibleCategories.map(({ key }) => (
                    <FragmentForCategoryCells
                      key={key}
                      metric={seniorManagerTotal[key]}
                      categoryKey={key}
                      renderMetricCells={renderMetricCells}
                    />
                  ))}
                </tr>
              )}

              {selectedCenters.length === 0 && (
                <tr>
                  <td colSpan={1 + visibleCategories.length * visibleMetrics.length} className="dr-empty">
                    No center data found for this Senior Manager.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="dr-table-footer">
          <span>
            Showing {selectedCenters.length} centers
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
.director-report-page {
  width: 100%;
  padding: 4px 2px 30px;
  color: #24243b;
  font-family: inherit;
  box-sizing: border-box;
}

.director-report-page *,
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

/* SELECTED SENIOR MANAGER */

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

/* CATEGORY CARDS */

.dr-category-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 27px;
}

.dr-category-card {
  min-width: 0;
  background: white;
  border: 1px solid #eeecf5;
  border-radius: 14px;
  padding: 16px;
  box-shadow: 0 3px 13px rgba(39, 35, 90, 0.035);
  border-top: 3px solid var(--category-color);
  transition: 0.2s ease;
}

.dr-category-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 20px rgba(39, 35, 90, 0.065);
}

.dr-category-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
}

.dr-category-name {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dr-category-name strong {
  font-size: 12px;
  color: #44425d;
}

.dr-category-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--category-color);
}

.dr-category-tag {
  color: var(--category-color);
  background: color-mix(in srgb, var(--category-color) 10%, white);
  padding: 5px 8px;
  border-radius: 7px;
  font-size: 10px;
  font-weight: 750;
}

.dr-category-main {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 10px;
  margin-top: 22px;
}

.dr-category-main span {
  display: block;
  color: #9897aa;
  font-size: 10px;
  margin-bottom: 5px;
}

.dr-category-main h3 {
  font-size: 23px;
  letter-spacing: -0.5px;
  margin: 0;
  color: #302f49;
}

.dr-category-delivered {
  text-align: right;
}

.dr-category-delivered strong {
  color: #159b70;
  font-size: 16px;
}

.dr-category-progress {
  width: 100%;
  height: 5px;
  background: #efedf5;
  border-radius: 20px;
  margin: 16px 0 11px;
  overflow: hidden;
}

.dr-category-progress div {
  height: 100%;
  background: var(--category-color);
  border-radius: 20px;
}

.dr-category-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: #9998aa;
  font-size: 10px;
}

.dr-category-bottom span {
  display: flex;
  align-items: center;
  gap: 5px;
}

.dr-category-bottom strong {
  color: #55536c;
}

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


/* SEARCHABLE DIRECTOR DROPDOWN */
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

.dr-director-option {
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

.dr-director-option:hover {
  background: #f6f4ff;
}

.dr-director-option.selected {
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

.dr-director-option.selected .dr-option-name {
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

`;
