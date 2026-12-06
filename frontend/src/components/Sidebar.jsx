import {
  Activity,
  LayoutDashboard,
  UserRound,
  Users,
  Building2,
  Package,
  GraduationCap,
  ChevronDown,
  CircleHelp,
  Calculator,
  Radio,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';

// ==========================================
// NAVIGATION ITEMS
// ==========================================

const mainItems = [
  ['overview', 'Overview', LayoutDashboard],
  ['directors', 'Director-wise Closure', UserRound],
  ['seniorManagers', 'Senior Manager-wise', Users],
  ['centers', 'Center-wise Closure', Building2],
  ['shipments', 'Shipment Details', Package],
];

const calculationItems = [
  ['tantraMantra', 'TANTRA MANTRA', Calculator],
  ['liveClosure', 'LIVE CLOSURE', Radio],
];

// ==========================================
// SIDEBAR COMPONENT
// ==========================================

export default function Sidebar({
  active,
  onNavigate,
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
}) {

  // Mobile drawer hamesha expanded rahega
  const isMini = collapsed && !mobileOpen;

  // ==========================================
  // RENDER NAVIGATION ITEMS
  // ==========================================

  const renderItems = (items) =>
    items.map(([key, label, Icon]) => (
      <button
        key={key}
        type="button"
        className={`nav ${active === key ? 'active' : ''}`}
        onClick={() => {
          onNavigate(key);

          if (mobileOpen) {
            onMobileClose?.();
          }
        }}
        data-tooltip={label}
        title=""
        aria-label={label}
        aria-current={active === key ? 'page' : undefined}
      >
        <Icon
          size={20}
          strokeWidth={1.9}
        />

        <span>{label}</span>

        {key === 'liveClosure' && (
          <span className="live-indicator" />
        )}
      </button>
    ));

  // ==========================================
  // COMPONENT UI
  // ==========================================

  return (
    <>
      <style>{`

        /* =====================================
           SIDEBAR BASE
        ===================================== */

        .sidebar {
          position: relative;
          z-index: 100;

          display: flex;
          flex-direction: column;

          flex-shrink: 0;

          transition:
            width .24s ease,
            min-width .24s ease,
            flex-basis .24s ease,
            padding .24s ease,
            transform .24s ease;

          overflow: visible;
        }

        .sidebar,
        .sidebar * {
          box-sizing: border-box;
        }

        /* =====================================
           BRAND
        ===================================== */

        .sidebar .brand {
          position: relative;

          display: flex;
          align-items: center;

          gap: 12px;

          min-width: 0;
          min-height: 46px;
        }

        .sidebar .brand-icon {
          display: flex;
          align-items: center;
          justify-content: center;

          flex-shrink: 0;
        }

        .sidebar .brand-text {
          flex: 1;
          min-width: 0;

          white-space: nowrap;
          overflow: hidden;
        }

        /* =====================================
           TOGGLE BUTTON
        ===================================== */

        .sidebar .sidebar-toggle {
          position: absolute;
          top: 5px;
          right: 0;

          display: grid;
          place-items: center;

          width: 34px;
          height: 34px;

          padding: 0;

          border: 1px solid rgba(255,255,255,.18);
          border-radius: 10px;

          background: rgba(255,255,255,.10);
          color: #ffffff;

          cursor: pointer;

          opacity: 1;
          visibility: visible;

          transition:
            background .15s ease,
            border-color .15s ease,
            transform .15s ease,
            opacity .15s ease;
        }

        .sidebar .sidebar-toggle:hover {
          background: rgba(255,255,255,.23);
          border-color: rgba(216,180,254,.7);
          transform: scale(1.06);
        }

        .sidebar .sidebar-toggle:active {
          transform: scale(.94);
        }

        /* =====================================
           COLLAPSED SIDEBAR
        ===================================== */

        .sidebar.sidebar-mini {
          width: 76px !important;
          min-width: 76px !important;
          max-width: 76px !important;

          flex: 0 0 76px !important;
        }

        .sidebar.sidebar-mini .brand {
          justify-content: center;
          padding-left: 0;
          padding-right: 0;
        }

        .sidebar.sidebar-mini .brand-text,
        .sidebar.sidebar-mini .school-info,
        .sidebar.sidebar-mini .workspace-arrow,
        .sidebar.sidebar-mini .menu-heading span,
        .sidebar.sidebar-mini .menu-heading > svg,
        .sidebar.sidebar-mini .nav > span:not(.live-indicator),
        .sidebar.sidebar-mini .help-info,
        .sidebar.sidebar-mini footer {
          display: none !important;
        }

        .sidebar.sidebar-mini .school-selector {
          justify-content: center;
          padding: 12px 0;
        }

        .sidebar.sidebar-mini .menu-heading {
          justify-content: center;
          padding: 12px 0 7px;
        }

        .sidebar.sidebar-mini .nav {
          position: relative;

          display: flex;
          align-items: center;
          justify-content: center;

          padding: 13px 0;

          margin-left: 0;
          margin-right: 0;

          gap: 0;
        }

        .sidebar.sidebar-mini .nav > span:not(.live-indicator) {
          display: none !important;
        }

        /* =====================================
           COLLAPSED TOGGLE BUTTON
        ===================================== */

        .sidebar.sidebar-mini .sidebar-toggle {
          top: 8px;
          right: -13px;

          width: 26px;
          height: 26px;

          border-radius: 9px;

          background: #6547bd;
          border: 1px solid rgba(255,255,255,.4);

          opacity: 0;
          visibility: hidden;
          pointer-events: none;

          z-index: 200;
        }

        .sidebar.sidebar-mini:hover .sidebar-toggle,
        .sidebar.sidebar-mini .sidebar-toggle:focus-visible {
          opacity: 1;
          visibility: visible;
          pointer-events: auto;
        }

        /* =====================================
           PREMIUM TOOLTIP
        ===================================== */

        .sidebar.sidebar-mini .nav::after {
          content: attr(data-tooltip);

          position: absolute;

          left: calc(100% + 12px);
          top: 50%;

          transform: translateY(-50%) translateX(-3px);

          padding: 9px 14px;

          background: #21183d;
          color: #ffffff;

          border: 1px solid rgba(192,132,252,.4);
          border-radius: 9px;

          font-size: 12px;
          font-weight: 600;
          letter-spacing: .2px;

          white-space: nowrap;

          opacity: 0;
          visibility: hidden;

          pointer-events: none;

          z-index: 99999;

          box-shadow:
            0 6px 20px rgba(0,0,0,.22),
            0 0 12px rgba(168,85,247,.12);

          transition:
            opacity .10s ease,
            transform .10s ease,
            visibility .10s ease;
        }

        .sidebar.sidebar-mini .nav:hover::after {
          opacity: 1;
          visibility: visible;

          transform: translateY(-50%) translateX(0);

          transition-delay: 0s;
        }

        /* =====================================
           LIVE INDICATOR
        ===================================== */

        .sidebar .live-indicator {
          width: 7px;
          height: 7px;

          flex-shrink: 0;

          border-radius: 50%;

          background: #4ade80;

          box-shadow: 0 0 10px rgba(74,222,128,.7);

          animation: sidebarLivePulse 1.8s infinite;
        }

        @keyframes sidebarLivePulse {
          0%, 100% {
            opacity: 1;
            box-shadow: 0 0 8px rgba(74,222,128,.7);
          }

          50% {
            opacity: .45;
            box-shadow: 0 0 2px rgba(74,222,128,.3);
          }
        }

        /* =====================================
           NAVIGATION
        ===================================== */

        .sidebar .nav {
          transition:
            background .18s ease,
            color .18s ease,
            transform .18s ease;
        }

        .sidebar .nav:hover {
          transform: translateX(3px);
        }

        .sidebar .nav.active {
          position: relative;
        }

        .sidebar .nav.active::before {
          content: "";

          position: absolute;

          left: 0;
          top: 20%;

          height: 60%;
          width: 3px;

          border-radius: 0 5px 5px 0;

          background: #c084fc;

          box-shadow: 0 0 12px rgba(192,132,252,.8);
        }

        .sidebar.sidebar-mini .nav:hover {
          transform: scale(1.06);
        }

        /* =====================================
           HELP SECTION
        ===================================== */

        .sidebar .sidebar-help {
          transition: all .2s ease;
        }

        .sidebar .help-info {
          min-width: 0;
          overflow: hidden;
        }

        /* =====================================
           MOBILE CLOSE BUTTON
        ===================================== */

        .sidebar-mobile-close {
          display: none;

          place-items: center;

          width: 34px;
          height: 34px;

          flex-shrink: 0;

          background: rgba(255,255,255,.07);

          border: 1px solid rgba(255,255,255,.12);

          color: inherit;

          border-radius: 9px;

          cursor: pointer;
        }

        .sidebar-mobile-close:hover {
          background: rgba(239,68,68,.15);
          border-color: rgba(239,68,68,.4);
        }

        /* =====================================
           MOBILE RESPONSIVE
        ===================================== */

        @media(max-width: 768px) {

          .sidebar {
            position: fixed !important;

            top: 0;
            left: 0;
            bottom: 0;

            height: 100dvh;

            width: min(290px, 86vw) !important;
            min-width: min(290px, 86vw) !important;
            max-width: min(290px, 86vw) !important;

            flex: 0 0 min(290px, 86vw) !important;

            transform: translateX(-105%);

            z-index: 1200;

            overflow-y: auto;
            overflow-x: hidden;

            transition: transform .28s ease;
          }

          .sidebar.sidebar-open {
            transform: translateX(0);
          }

          /* Mobile always expanded */

          .sidebar.sidebar-open .brand {
            justify-content: flex-start;
            padding-left: 15px;
            padding-right: 12px;
          }

          .sidebar.sidebar-open .brand-text,
          .sidebar.sidebar-open .school-info,
          .sidebar.sidebar-open .workspace-arrow,
          .sidebar.sidebar-open .menu-heading span,
          .sidebar.sidebar-open .menu-heading > svg,
          .sidebar.sidebar-open .nav > span:not(.live-indicator),
          .sidebar.sidebar-open .help-info,
          .sidebar.sidebar-open footer {
            display: block !important;
          }

          .sidebar.sidebar-open .school-selector {
            justify-content: flex-start;
            padding: 12px 14px;
          }

          .sidebar.sidebar-open .menu-heading {
            justify-content: space-between;
            padding: 12px 15px 7px;
          }

          .sidebar.sidebar-open .nav {
            justify-content: flex-start;

            padding: 12px 14px;

            margin-left: 0;
            margin-right: 0;

            gap: 12px;
          }

          .sidebar.sidebar-open .nav > span:not(.live-indicator) {
            display: block !important;
          }

          .sidebar.sidebar-open .nav::after {
            display: none;
          }

          .sidebar.sidebar-open .sidebar-toggle {
            display: none !important;
          }

          .sidebar.sidebar-open .sidebar-mobile-close {
            display: grid;
          }

          .sidebar.sidebar-open .sidebar-help {
            display: flex;
          }

          .sidebar.sidebar-open .live-indicator {
            margin-left: auto;
          }

          .sidebar.sidebar-open .nav:hover {
            transform: none;
          }

          .sidebar.sidebar-open .nav.active::before {
            display: block;
          }
        }

        /* =====================================
           REDUCED MOTION
        ===================================== */

        @media(prefers-reduced-motion: reduce) {
          .sidebar,
          .sidebar * {
            animation: none !important;
            transition: none !important;
          }
        }

      `}</style>

      <aside
        className={`sidebar ${
          isMini ? 'sidebar-mini' : ''
        } ${
          mobileOpen ? 'sidebar-open' : ''
        }`}
      >

        {/* BRAND */}

        <div className="brand">

          <div className="brand-icon">
            <Activity size={27} />
          </div>

          <div className="brand-text">
            <b>Closure360</b>
            <small>SHIPMENT ANALYTICS</small>
          </div>

          {/* DESKTOP TOGGLE */}

          <button
            type="button"
            className="sidebar-toggle"
            onClick={onToggle}
            title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>

          {/* MOBILE CLOSE */}

          <button
            type="button"
            className="sidebar-mobile-close"
            onClick={onMobileClose}
            aria-label="Close Sidebar"
          >
            <X size={21} />
          </button>

        </div>

        {/* WORKSPACE */}

        <div className="school-selector">

          <div className="school-icon">
            <GraduationCap size={25} />
          </div>

          <div className="school-info">
            <b>Operations</b>
            <small>Closure Management</small>
          </div>

          <ChevronDown
            size={17}
            className="workspace-arrow"
          />

        </div>

        {/* MAIN MENU */}

        <div className="menu-heading">
          <span>MAIN MENU</span>
          <ChevronDown size={15} />
        </div>

        <nav
          className="sidebar-nav"
          aria-label="Main Navigation"
        >
          {renderItems(mainItems)}
        </nav>

        {/* OPERATIONS TOOLS */}

        <div className="menu-heading tools-heading">
          <span>OPERATIONS TOOLS</span>
        </div>

        <nav
          className="sidebar-nav"
          aria-label="Operations Tools"
        >
          {renderItems(calculationItems)}
        </nav>

        {/* HELP */}

        <div className="sidebar-help">

          <div className="help-icon">
            <CircleHelp size={20} />
          </div>

          <div className="help-info">
            <b>Need Help?</b>
            <small>Shipment analytics support</small>
          </div>

        </div>

        {/* FOOTER */}

        <footer>
          <span>Closure360</span>

          <small>
            Shipment Closure & Performance Analytics
          </small>
        </footer>

      </aside>
    </>
  );
}