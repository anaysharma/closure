import {
  Search,
  Bell,
  Palette,
  ChevronDown,
  UserRound,
  Command
} from "lucide-react";

export default function Header() {
  return (
    <header className="header">

      {/* LEFT SECTION */}
      <div className="header-left">
        <div className="breadcrumb">
          <span>Closure360</span>
          <span className="breadcrumb-separator">/</span>
          <span>Workspace</span>
        </div>

        <h1>Shipment Closure Dashboard</h1>
      </div>

      {/* RIGHT SECTION */}
      <div className="header-actions">

        {/* CUSTOMIZE BUTTON */}
        <button className="customize-btn">
          <Palette size={17} />
          <span>Customize</span>
        </button>

        {/* SEARCH */}
        <div className="header-search">
          <Search size={18} />

          <input
            type="text"
            placeholder="Search anything..."
          />

          <span className="search-shortcut">
            <Command size={12} /> K
          </span>
        </div>

        {/* NOTIFICATIONS */}
        <button
          className="notification-btn"
          aria-label="Notifications"
        >
          <Bell size={19} />
          <span className="notification-dot"></span>
        </button>

        {/* PROFILE */}
        <button className="profile-section">

          <div className="profile-avatar">
            <UserRound size={19} />
          </div>

          <div className="profile-info">
            <b>Administrator</b>
            <small>Operations Manager</small>
          </div>

          <ChevronDown size={17} />

        </button>

      </div>

    </header>
  );
}