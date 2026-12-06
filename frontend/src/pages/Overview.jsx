import { useEffect, useState } from "react";

import {
  Package,
  CheckCircle2,
  Clock,
  TrendingUp,
  Building2,
  Users,
  Activity,
  ArrowUpRight,
  BarChart3,
  FileSpreadsheet,
  RefreshCw,
  AlertCircle
} from "lucide-react";

import { apiFetch, EXCEL_API as API } from "../services/api.js";

const defaultMetrics = [
  {
    title: "Total Dispatch",
    key: "todayDispatch",
    subtitle: "Today's dispatched shipments",
    icon: Package,
    color: "purple",
    trend: "Daily volume"
  },
  {
    title: "Delivered",
    key: "delivered",
    subtitle: "Successfully delivered",
    icon: CheckCircle2,
    color: "pink",
    trend: "Successful closures"
  },
  {
    title: "Pending Shipments",
    key: "pending",
    subtitle: "Pending + In Transit",
    icon: Clock,
    color: "orange",
    trend: "Requires attention"
  },
  {
    title: "Closure Percentage",
    key: "closureRate",
    subtitle: "Delivered ÷ Total Dispatch",
    icon: TrendingUp,
    color: "green",
    trend: "Daily performance",
    percentage: true
  }
];

const hierarchyItems = [
  {
    title: "Director-wise",
    subtitle: "Performance by Director",
    icon: Users,
    iconClass: "director-icon",
    page: "directors"
  },
  {
    title: "Senior Manager-wise",
    subtitle: "Performance by Senior Manager",
    icon: Users,
    iconClass: "manager-icon",
    page: "seniorManagers"
  },
  {
    title: "Center-wise",
    subtitle: "Individual center performance",
    icon: Building2,
    iconClass: "center-icon",
    page: "centers"
  },
  {
    title: "Shipment Details",
    subtitle: "AWB-level shipment tracking",
    icon: Package,
    iconClass: "shipment-icon",
    page: "shipments"
  }
];

function formatNumber(value) {
  return Number(value || 0).toLocaleString("en-IN");
}

export default function Overview({ datasetId, onNavigate }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!datasetId) {
      setSummary(null);
      return;
    }

    const controller = new AbortController();

    async function loadSummary() {
      setLoading(true);
      setError("");

      try {
        const response = await apiFetch(
          `${API}/${datasetId}/summary?level=center&name=ALL`,
          { signal: controller.signal }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load dashboard data."
          );
        }

        setSummary(data);

      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message);
          setSummary(null);
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadSummary();

    return () => controller.abort();

  }, [datasetId]);

  const metrics = summary?.metrics || {};

  const cards = defaultMetrics.map((item) => {
    const Icon = item.icon;
    const rawValue = metrics[item.key];

    const value = item.percentage
      ? `${Number(rawValue || 0).toFixed(2)}%`
      : formatNumber(rawValue);

    return {
      ...item,
      Icon,
      value
    };
  });

  const delivered = Number(metrics.delivered || 0);
  const pending = Number(metrics.pending || 0);
  const dispatchMode = Number(metrics.dispatchMode || 0);
  const totalDispatch = Number(metrics.todayDispatch || 0);
  const closureRate = Number(metrics.closureRate || 0);

  const remaining = Math.max(
    0,
    totalDispatch - delivered
  );

  return (
    <div className="overview-page">

      {/* WELCOME BANNER */}

      <section className="hero overview-hero">

        <div className="hero-content">

          <span className="hero-badge">
            CLOSURE360 · OPERATIONS DASHBOARD
          </span>

          <h2>Welcome to Closure360!</h2>

          <p>
            Monitor shipment performance, track closures and
            manage operations across every level.
          </p>

        </div>

        <div className="hero-decoration">
          <Activity size={110} strokeWidth={0.8} />
        </div>

      </section>

      {/* ERROR MESSAGE */}

      {error && (
        <div className="overview-error">
          <AlertCircle size={19} />
          <span>{error}</span>

          <button
            onClick={() => window.location.reload()}
            title="Refresh page"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      )}

      {/* KPI CARDS */}

      <section className="overview-metrics">

        {cards.map((metric) => {
          const Icon = metric.Icon;

          return (
            <article
              className={`metric-card metric-${metric.color}`}
              key={metric.title}
            >

              <div className="metric-top">

                <div className="metric-icon">
                  <Icon size={23} />
                </div>

                <span className="metric-tag">
                  {metric.trend}
                </span>

              </div>

              <div className="metric-info">

                <span>{metric.title}</span>

                <h3>
                  {loading ? "..." : metric.value}
                </h3>

                <small>
                  {loading
                    ? "Loading data..."
                    : datasetId
                      ? metric.subtitle
                      : "Awaiting Excel data"}
                </small>

              </div>

              <div className="metric-decoration"></div>

            </article>
          );
        })}

      </section>

      {/* MAIN DASHBOARD GRID */}

      <section className="overview-grid">

        {/* CLOSURE SNAPSHOT */}

        <article className="overview-panel closure-panel">

          <div className="panel-heading">

            <div>
              <h3>Shipment Closure Snapshot</h3>
              <p>Daily shipment performance overview</p>
            </div>

            <div className="panel-heading-icon">
              <BarChart3 size={21} />
            </div>

          </div>

          {!datasetId ? (

            <div className="snapshot-content">

              <div className="snapshot-empty-icon">
                <FileSpreadsheet size={35} />
              </div>

              <h4>Waiting for shipment data</h4>

              <p>
                Upload and process your Excel report to view
                delivered, pending and dispatch performance.
              </p>

            </div>

          ) : loading ? (

            <div className="snapshot-content">
              <RefreshCw size={30} className="loading-icon" />
              <h4>Processing dashboard data</h4>
              <p>Please wait while we load your shipment metrics.</p>
            </div>

          ) : error ? (

            <div className="snapshot-content">
              <AlertCircle size={32} />
              <h4>Unable to load data</h4>
              <p>{error}</p>
            </div>

          ) : (

            <div className="snapshot-data">

              <div className="snapshot-total">
                <span>Total Dispatch</span>
                <strong>{formatNumber(totalDispatch)}</strong>
              </div>

              <div className="snapshot-progress">

                <div
                  className="snapshot-progress-delivered"
                  style={{
                    width: `${Math.min(100, Math.max(0, closureRate))}%`
                  }}
                />

              </div>

              <div className="snapshot-legend">

                <div>
                  <i className="legend-green"></i>
                  <span>Delivered</span>
                  <b>{formatNumber(delivered)}</b>
                </div>

                <div>
                  <i className="legend-orange"></i>
                  <span>Pending</span>
                  <b>{formatNumber(pending)}</b>
                </div>

                <div>
                  <i className="legend-purple"></i>
                  <span>Dispatch Mode</span>
                  <b>{formatNumber(dispatchMode)}</b>
                </div>

              </div>

              <div className="snapshot-closure">
                <span>Overall Closure</span>
                <strong>{closureRate.toFixed(2)}%</strong>
              </div>

              <div className="snapshot-remaining">
                {formatNumber(remaining)} shipments remaining
                for complete closure
              </div>

            </div>

          )}

          <div className="snapshot-footer">

            <span>Data Status</span>

            <span className="data-status">
              <i></i>
              {datasetId && summary ? "Live Data" : "Awaiting Excel"}
            </span>

          </div>

        </article>

        {/* REPORTING HIERARCHY */}

        <article className="overview-panel hierarchy-panel">

          <div className="panel-heading">

            <div>
              <h3>Reporting Hierarchy</h3>
              <p>Monitor performance at every operational level</p>
            </div>

            <div className="panel-heading-icon">
              <Building2 size={21} />
            </div>

          </div>

          <div className="hierarchy-list">

            {hierarchyItems.map((item) => {
              const Icon = item.icon;

              return (
                <button
                  type="button"
                  className="hierarchy-item"
                  key={item.page}
                  onClick={() => onNavigate?.(item.page)}
                >

                  <div className={`hierarchy-icon ${item.iconClass}`}>
                    <Icon size={19} />
                  </div>

                  <div className="hierarchy-info">
                    <b>{item.title}</b>
                    <small>{item.subtitle}</small>
                  </div>

                  <ArrowUpRight size={18} />

                </button>
              );
            })}

          </div>

        </article>

      </section>

    </div>
  );
}