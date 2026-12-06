import { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';

import Sidebar from './components/Sidebar.jsx';
import Header from './components/Header.jsx';
import ExcelUpload from './components/ExcelUpload.jsx';

import Overview from './pages/Overview.jsx';
import DirectorReport from './pages/DirectorReport.jsx';
import SeniorManagerReport from './pages/SeniorManagerReport.jsx';
import CenterReport from './pages/CenterReport.jsx';
import ShipmentDetails from './pages/ShipmentDetails.jsx';
import TantraMantra from './pages/TantraMantra.jsx';
import LiveClosure from './pages/LiveClosure.jsx';
import { apiFetch, EXCEL_API as API } from './services/api.js';
import { deleteDatasetById } from './engine/idbStore.js';

const STORAGE_KEY = 'closure360-active-dataset-v1';

const pages = {
  overview: Overview,
  directors: DirectorReport,
  seniorManagers: SeniorManagerReport,
  centers: CenterReport,
  shipments: ShipmentDetails,
  tantraMantra: TantraMantra,
  liveClosure: LiveClosure,
};

export default function App() {
  const [active, setActive] = useState('overview');

  // Sidebar: Default Collapsed
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Restore Saved Dataset
  const [dataset, setDataset] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch (error) {
      console.error('Unable to restore saved dataset:', error);
      return null;
    }
  });

  const [checkingDataset, setCheckingDataset] = useState(true);

  const Page = pages[active] || Overview;

  // ==========================================
  // VERIFY SAVED DATASET
  // ==========================================

  useEffect(() => {
    let cancelled = false;

    async function verifyDataset() {
      if (!dataset?.datasetId) {
        setCheckingDataset(false);
        return;
      }

      try {
        const response = await apiFetch(
          `${API}/${dataset.datasetId}/hierarchy`
        );

        if (response.status === 404) {
          localStorage.removeItem(STORAGE_KEY);

          if (!cancelled) {
            setDataset(null);
          }

          return;
        }

        if (!response.ok) {
          throw new Error('Unable to verify saved dataset.');
        }

        const result = await response.json();

        if (!result.success) {
          throw new Error('Saved dataset verification failed.');
        }

      } catch (error) {
        console.error('Dataset verification failed:', error);

        // Network error par saved dataset remove nahi hoga.
      } finally {
        if (!cancelled) {
          setCheckingDataset(false);
        }
      }
    }

    verifyDataset();

    return () => {
      cancelled = true;
    };

    // Initial dataset verification only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ==========================================
  // UPLOAD SUCCESS
  // ==========================================

  const handleUploaded = (data) => {
    if (!data?.datasetId) {
      alert('Dataset ID missing. Please upload the Excel file again.');
      return;
    }

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(data)
      );

      setDataset(data);
      setActive('overview');

    } catch (error) {
      console.error('Unable to save dataset:', error);

      alert(
        'Dataset uploaded, but browser storage failed. Please check browser storage settings.'
      );

      setDataset(data);
      setActive('overview');
    }
  };

  // ==========================================
  // RESET DATASET
  // ==========================================

  const handleReset = () => {
    const confirmed = window.confirm(
      'Are you sure you want to reset the current Excel dataset? You will need to upload another file.'
    );

    if (!confirmed) return;

    const currentId = dataset?.datasetId;
    localStorage.removeItem(STORAGE_KEY);

    if (currentId) {
      deleteDatasetById(currentId).catch(() => {});
    }

    setDataset(null);
    setActive('overview');

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  // ==========================================
  // SIDEBAR TOGGLE
  // ==========================================

  const toggleSidebar = () => {
    setSidebarCollapsed((previous) => !previous);
  };

  const toggleMobileSidebar = () => {
    setMobileSidebarOpen((previous) => !previous);
  };

  const closeMobileSidebar = () => {
    setMobileSidebarOpen(false);
  };

  // ==========================================
  // NAVIGATION
  // ==========================================

  const handleNavigate = (page) => {
    setActive(page);
    closeMobileSidebar();
  };

  // ==========================================
  // RESTORE LOADING
  // ==========================================

  if (checkingDataset) {
    return (
      <div className="app-loading-screen">
        <div className="app-loading-spinner"></div>

        <h3>Restoring Closure360</h3>

        <p>Checking your saved Excel dataset...</p>
      </div>
    );
  }

  // ==========================================
  // MAIN APP
  // ==========================================

  return (
    <div
      className={`app-shell ${
        sidebarCollapsed
          ? 'sidebar-collapsed'
          : 'sidebar-expanded'
      }`}
    >

      {/* MOBILE OVERLAY */}

      {mobileSidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={closeMobileSidebar}
        />
      )}

      {/* SIDEBAR */}

      <Sidebar
        active={active}
        onNavigate={handleNavigate}
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        mobileOpen={mobileSidebarOpen}
        onMobileClose={closeMobileSidebar}
      />

      {/* MAIN CONTENT */}

      <main className="main-area">

        {/* MOBILE MENU BUTTON */}

        <button
          type="button"
          className="mobile-sidebar-toggle"
          onClick={toggleMobileSidebar}
          aria-label="Toggle navigation menu"
          title="Open navigation"
        >
          <Menu size={22} />
        </button>

        <Header />

        <div className="content">

          {!dataset ? (

            <ExcelUpload
              onUploaded={handleUploaded}
            />

          ) : (

            <>

              {/* DATASET TOOLBAR */}

              <div className="dataset-toolbar">

                <div className="dataset-info">

                  <span className="dataset-status-dot"></span>

                  <div>
                    <strong>Dataset Loaded</strong>

                    <small>
                      {dataset.fileName ||
                        'Excel file uploaded successfully'}
                    </small>
                  </div>

                </div>

                <button
                  className="dataset-reset-button"
                  onClick={handleReset}
                  title="Reset current Excel dataset"
                >
                  Reset Workbook
                </button>

              </div>

              {/* ACTIVE PAGE */}

              <Page
                dataset={dataset}
                datasetId={dataset.datasetId}
                uploadData={dataset}
                onNavigate={handleNavigate}
              />

            </>

          )}

        </div>

      </main>

    </div>
  );
}