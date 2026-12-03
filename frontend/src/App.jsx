import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Box,
  Code2,
  Database,
  Layers,
} from 'lucide-react';
import { getHealth } from './api.js';
import BenchmarkStudio from './components/BenchmarkStudio.jsx';
import QueryInspector from './components/QueryInspector.jsx';
import SchemaExplorer from './components/SchemaExplorer.jsx';
import VRSimulator from './components/VRSimulator.jsx';

const TABS = [
  { id: 'explorer', label: '1. Schema Explorer', icon: Layers },
  { id: 'simulator', label: '2. 3D VR Simulator', icon: Box },
  { id: 'benchmarks', label: '3. Benchmark Studio', icon: BarChart3 },
  { id: 'inspector', label: '4. Query Inspector', icon: Code2 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('explorer');
  const [benchmarkData, setBenchmarkData] = useState(null);
  const [health, setHealth] = useState({
    online: false,
    loading: true,
    eventCount: 0,
  });

  const refreshHealth = useCallback(async () => {
    try {
      const data = await getHealth();
      const count = Number(data?.counts?.telemetry_wide ?? 0);
      setHealth({
        online: data?.status === 'ok' && data?.database === 'connected',
        loading: false,
        eventCount: count,
      });
    } catch {
      setHealth((prev) => ({
        ...prev,
        online: false,
        loading: false,
      }));
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    const timer = setInterval(refreshHealth, 5000);
    return () => {
      clearInterval(timer);
    };
  }, [refreshHealth]);

  return (
    <div className="bg-slate-50 min-h-screen text-slate-900 flex flex-col">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="min-h-16 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Left: Brand */}
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                <Database className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <div className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                  SpatialPulse
                </div>
                <div className="text-[11px] font-medium text-slate-500">
                  AR/VR Telemetry Studio
                </div>
              </div>
            </div>

            {/* Center: 4 Navigation Tabs */}
            <nav
              className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 order-3 xl:order-2 w-full xl:w-auto justify-center"
              aria-label="Primary sections"
            >
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                      isActive
                        ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        isActive ? 'text-indigo-600' : 'text-slate-400'
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right: Live Backend Status Pill */}
            <div className="order-2 xl:order-3">
              {health.online ? (
                <div
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                  title="Live status polled from GET /api/health every 5s"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span>
                    Connected · {health.eventCount.toLocaleString()} events
                  </span>
                </div>
              ) : (
                <div
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold"
                  title="Waiting for FastAPI backend on port 8001"
                >
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  <span>
                    {health.loading ? 'Checking Backend...' : 'Backend Offline'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {activeTab === 'explorer' && <SchemaExplorer />}
        {activeTab === 'simulator' && (
          <VRSimulator onEventsSynced={refreshHealth} />
        )}
        {activeTab === 'benchmarks' && (
          <BenchmarkStudio
            benchmarkData={benchmarkData}
            setBenchmarkData={setBenchmarkData}
            onDataUpdated={refreshHealth}
          />
        )}
        {activeTab === 'inspector' && (
          <QueryInspector
            benchmarkData={benchmarkData}
            setBenchmarkData={setBenchmarkData}
          />
        )}
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-indigo-600" />
            <span>
              SpatialPulse &middot; AR/VR &amp; Game Telemetry Schema Benchmark
              (PostgreSQL 16)
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-600" />
              Wide
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Event
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Document
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
