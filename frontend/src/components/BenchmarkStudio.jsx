import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  Gauge,
  HardDrive,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { generateData, getBenchmarks } from '../api.js';
import { SCHEMA_META, SCHEMA_ORDER } from '../constants/schemas.js';

const DATASET_SIZES = [
  { label: '10k', value: 10000 },
  { label: '25k', value: 25000 },
  { label: '50k', value: 50000 },
  { label: '100k', value: 100000 },
];

const BENCHMARK_RUNS = import.meta.env.DEV ? 3 : 2;

const PROGRESS_STEPS = [
  { id: 1, label: '1. Generating & Bulk Loading' },
  { id: 2, label: '2. Running Funnel & Retention Queries' },
  { id: 3, label: '3. Measuring Storage Footprint' },
];

function formatNumber(val, decimals = 0) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function SchemaBadge({ schemaKey }) {
  const meta = SCHEMA_META[schemaKey];
  if (!meta) return null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
    >
      <span
        className="w-2 h-2 rounded-full"
        style={{ backgroundColor: meta.color }}
      />
      <span>{meta.label}</span>
    </span>
  );
}

function CustomIngestionTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs">
      <p className="font-semibold text-slate-900 mb-1">{item.label}</p>
      <p className="font-mono text-slate-700">
        Throughput:{' '}
        <strong className="text-slate-900">
          {formatNumber(item.events_per_sec, 0)} events/sec
        </strong>
      </p>
      {item.seconds !== null && (
        <p className="font-mono text-slate-500 mt-0.5">
          Load time: {item.seconds.toFixed(3)} s
        </p>
      )}
    </div>
  );
}

function CustomLatencyTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs">
      <p className="font-semibold text-slate-900 mb-1.5">{label}</p>
      <div className="space-y-1 font-mono">
        <p className="text-indigo-700">
          Funnel: <strong>{row.funnelAvg.toFixed(2)} ms</strong>{' '}
          <span className="text-slate-400">
            ({row.funnelMin.toFixed(1)}–{row.funnelMax.toFixed(1)})
          </span>
        </p>
        <p className="text-emerald-700">
          Retention: <strong>{row.retentionAvg.toFixed(2)} ms</strong>{' '}
          <span className="text-slate-400">
            ({row.retentionMin.toFixed(1)}–{row.retentionMax.toFixed(1)})
          </span>
        </p>
      </div>
    </div>
  );
}

function CustomStorageTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs">
      <p className="font-semibold text-slate-900 mb-1.5">{label}</p>
      <div className="space-y-1 font-mono">
        <p className="text-slate-700">
          Table Size: <strong>{row.table_mb.toFixed(3)} MB</strong>
        </p>
        <p className="text-slate-700">
          Index Size: <strong>{row.index_mb.toFixed(3)} MB</strong>
        </p>
        <p className="text-slate-900 pt-1 border-t border-slate-100">
          Total: <strong>{row.total_mb.toFixed(3)} MB</strong>
        </p>
      </div>
    </div>
  );
}

export default function BenchmarkStudio({
  benchmarkData,
  setBenchmarkData,
  onDataUpdated,
}) {
  const [selectedSize, setSelectedSize] = useState(10000);
  const [isRunning, setIsRunning] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [skipGenerateStep, setSkipGenerateStep] = useState(false);
  const [error, setError] = useState(null);

  const runFullPipeline = async (countOverride) => {
    const targetCount = countOverride ?? selectedSize;
    setError(null);
    setSkipGenerateStep(false);
    setIsRunning(true);
    setActiveStep(1);

    try {
      const genData = await generateData(targetCount, true);
      if (typeof onDataUpdated === 'function') {
        onDataUpdated();
      }

      setActiveStep(2);
      const data = await getBenchmarks(BENCHMARK_RUNS);

      setActiveStep(3);
      await new Promise((resolve) => setTimeout(resolve, 220));
      setBenchmarkData({
        ...data,
        ingestion: data.ingestion || genData?.ingestion || null,
      });
    } catch (err) {
      if (err?.status === 504) {
        setError(
          'Request timed out (504) on the 60s serverless limit. Try a smaller dataset size (10k–25k) or click "Run Queries on Current DB".'
        );
      } else {
        setError(
          err?.message ||
            'Failed to generate data or execute benchmarks. Please verify the backend API and database connection.'
        );
      }
    } finally {
      setIsRunning(false);
      setActiveStep(0);
    }
  };

  const runQueriesOnly = async () => {
    setError(null);
    setSkipGenerateStep(true);
    setIsRunning(true);
    setActiveStep(2);

    try {
      const data = await getBenchmarks(BENCHMARK_RUNS);
      setActiveStep(3);
      await new Promise((resolve) => setTimeout(resolve, 220));
      setBenchmarkData(data);
    } catch (err) {
      if (err?.status === 504) {
        setError(
          'Benchmark query timed out (504). Try again or generate a 10k dataset for faster cloud benchmarks.'
        );
      } else {
        setError(
          err?.message ||
            'Unable to run benchmarks. Make sure the backend is online and telemetry data is loaded.'
        );
      }
    } finally {
      setIsRunning(false);
      setActiveStep(0);
    }
  };

  const computed = useMemo(() => {
    if (!benchmarkData) return null;

    const { ingestion, latency_ms: latency, storage_mb: storage } = benchmarkData;

    // 1. Ingestion Winner
    let ingestionWinner = null;
    if (ingestion) {
      const entries = SCHEMA_ORDER.map((key) => ({
        key,
        rate: Number(ingestion[key]?.events_per_sec ?? 0),
        seconds: Number(ingestion[key]?.seconds ?? 0),
      })).filter((e) => e.rate > 0);

      if (entries.length > 0) {
        const fastest = entries.reduce((a, b) => (b.rate > a.rate ? b : a));
        const slowest = entries.reduce((a, b) => (b.rate < a.rate ? b : a));
        const pctFaster =
          slowest.rate > 0
            ? Math.round(((fastest.rate - slowest.rate) / slowest.rate) * 100)
            : 0;
        ingestionWinner = { fastest, slowest, pctFaster };
      }
    }

    // 2. Analytics Winner (lowest combined Funnel + Retention avg_ms)
    const analyticsEntries = SCHEMA_ORDER.map((key) => {
      const f = Number(latency[key]?.funnel?.avg_ms ?? 0);
      const r = Number(latency[key]?.retention?.avg_ms ?? 0);
      return { key, funnel: f, retention: r, combined: f + r };
    });
    const fastestAnalytics = analyticsEntries.reduce((a, b) =>
      b.combined < a.combined ? b : a
    );
    const slowestAnalytics = analyticsEntries.reduce((a, b) =>
      b.combined > a.combined ? b : a
    );
    const analyticsPctFaster =
      slowestAnalytics.combined > 0
        ? Math.round(
            ((slowestAnalytics.combined - fastestAnalytics.combined) /
              slowestAnalytics.combined) *
              100
          )
        : 0;

    // 3. Storage Winner (smallest total_mb)
    const storageEntries = SCHEMA_ORDER.map((key) => ({
      key,
      table_mb: Number(storage[key]?.table_mb ?? 0),
      index_mb: Number(storage[key]?.index_mb ?? 0),
      total_mb: Number(storage[key]?.total_mb ?? 0),
    }));
    const smallestStorage = storageEntries.reduce((a, b) =>
      b.total_mb < a.total_mb ? b : a
    );
    const largestStorage = storageEntries.reduce((a, b) =>
      b.total_mb > a.total_mb ? b : a
    );
    const storagePctSmaller =
      largestStorage.total_mb > 0
        ? Math.round(
            ((largestStorage.total_mb - smallestStorage.total_mb) /
              largestStorage.total_mb) *
              100
          )
        : 0;

    // Chart datasets
    const ingestionChartData = SCHEMA_ORDER.map((key) => ({
      key,
      label: SCHEMA_META[key].label,
      color: SCHEMA_META[key].color,
      events_per_sec: Number(ingestion?.[key]?.events_per_sec ?? 0),
      seconds: ingestion?.[key]?.seconds ?? null,
    }));

    const latencyChartData = SCHEMA_ORDER.map((key) => ({
      key,
      label: SCHEMA_META[key].label,
      funnelAvg: Number(latency[key]?.funnel?.avg_ms ?? 0),
      funnelMin: Number(latency[key]?.funnel?.min_ms ?? 0),
      funnelMax: Number(latency[key]?.funnel?.max_ms ?? 0),
      retentionAvg: Number(latency[key]?.retention?.avg_ms ?? 0),
      retentionMin: Number(latency[key]?.retention?.min_ms ?? 0),
      retentionMax: Number(latency[key]?.retention?.max_ms ?? 0),
    }));

    const storageChartData = SCHEMA_ORDER.map((key) => ({
      key,
      label: SCHEMA_META[key].label,
      color: SCHEMA_META[key].color,
      table_mb: Number(storage[key]?.table_mb ?? 0),
      index_mb: Number(storage[key]?.index_mb ?? 0),
      total_mb: Number(storage[key]?.total_mb ?? 0),
    }));

    return {
      ingestionWinner,
      analyticsWinner: {
        fastest: fastestAnalytics,
        slowest: slowestAnalytics,
        pctFaster: analyticsPctFaster,
      },
      storageWinner: {
        smallest: smallestStorage,
        largest: largestStorage,
        pctSmaller: storagePctSmaller,
      },
      ingestionChartData,
      latencyChartData,
      storageChartData,
    };
  }, [benchmarkData]);

  const handleExportCsv = () => {
    if (!benchmarkData) return;

    const headers = [
      'Schema',
      'Total Events',
      'Ingestion (events/sec)',
      'Funnel Avg (ms)',
      'Retention Avg (ms)',
      'Table (MB)',
      'Index (MB)',
      'Total (MB)',
    ];

    const rows = SCHEMA_ORDER.map((key) => {
      const rate = benchmarkData.ingestion?.[key]?.events_per_sec ?? '';
      const fAvg = benchmarkData.latency_ms[key]?.funnel?.avg_ms ?? '';
      const rAvg = benchmarkData.latency_ms[key]?.retention?.avg_ms ?? '';
      const st = benchmarkData.storage_mb[key] || {};
      return [
        `"${SCHEMA_META[key].label}"`,
        benchmarkData.total_events,
        rate,
        fAvg,
        rAvg,
        st.table_mb ?? '',
        st.index_mb ?? '',
        st.total_mb ?? '',
      ].join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n') + '\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'spatialpulse_benchmark_results.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top Control Bar */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* Left: Dataset Size Segmented Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Database className="w-3.5 h-3.5 text-indigo-600" />
              <span>Synthetic Dataset Size (14-Day AR/VR Stream)</span>
            </div>
            <div
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl"
              role="radiogroup"
              aria-label="Synthetic dataset size"
            >
              {DATASET_SIZES.map((item) => {
                const isSelected = selectedSize === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setSelectedSize(item.value)}
                    className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-mono font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                      isSelected
                        ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => runFullPipeline(selectedSize)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors cursor-pointer"
            >
              {isRunning && !skipGenerateStep ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>Generate &amp; Run Benchmark</span>
            </button>

            <button
              type="button"
              disabled={isRunning}
              onClick={runQueriesOnly}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isRunning && skipGenerateStep ? (
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              ) : (
                <RefreshCw className="w-4 h-4 text-slate-500" />
              )}
              <span>Run Queries on Current DB</span>
            </button>
          </div>
        </div>

        {/* Inline Animated 3-Step Progress Stepper */}
        {isRunning && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PROGRESS_STEPS.map((step) => {
                const isDone =
                  activeStep > step.id || (skipGenerateStep && step.id === 1);
                const isCurrent = activeStep === step.id;
                return (
                  <div
                    key={step.id}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-all ${
                      isCurrent
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                        : isDone
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    {isCurrent ? (
                      <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                    ) : isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
                    )}
                    <span className="truncate">
                      {skipGenerateStep && step.id === 1
                        ? '1. Using Existing DB Dataset'
                        : step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Dismissible Error Banner */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-rose-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Benchmark request failed</p>
              <p className="text-xs text-rose-700 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="text-rose-500 hover:text-rose-700 p-1 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Friendly Empty State */}
      {!benchmarkData && !isRunning && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 sm:p-10 text-center max-w-3xl mx-auto">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-4">
            <BarChart3 className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Ready to Benchmark All Three PostgreSQL 16 Schemas
          </h2>
          <p className="text-sm text-slate-600 mt-2 max-w-xl mx-auto leading-relaxed">
            Compare <strong className="text-indigo-700">Wide Table</strong>,{' '}
            <strong className="text-emerald-700">Event Table</strong>, and{' '}
            <strong className="text-amber-700">Document (JSONB)</strong> head-to-head
            across bulk COPY ingestion throughput, 4-step Funnel &amp; Day-1/Day-7
            Retention query latency, and real PostgreSQL disk storage footprint.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={runQueriesOnly}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Load Current DB Benchmarks</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedSize(10000);
                runFullPipeline(10000);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Run Quick 10k Demo</span>
            </button>
          </div>
        </section>
      )}

      {/* Results View */}
      {benchmarkData && computed && (
        <>
          {/* Query Equivalence Verification Strip */}
          <section
            className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
              benchmarkData.results.equivalent_across_schemas
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {benchmarkData.results.equivalent_across_schemas ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span>
                {benchmarkData.results.equivalent_across_schemas
                  ? '✓ Query Equivalence Verified across all 3 schemas'
                  : 'Warning: Query outputs differed across schemas'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/80 border border-emerald-200 font-mono text-[11px] text-slate-800">
                {formatNumber(benchmarkData.total_events)} events
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-slate-700">
              <span>
                <strong className="text-slate-900">Funnel:</strong>{' '}
                {formatNumber(benchmarkData.results.funnel.step1_session_start)} →{' '}
                {formatNumber(benchmarkData.results.funnel.step2_level_start)} →{' '}
                {formatNumber(benchmarkData.results.funnel.step3_interaction)} →{' '}
                {formatNumber(benchmarkData.results.funnel.step4_level_complete)}
              </span>
              <span className="text-emerald-300 hidden sm:inline">|</span>
              <span>
                <strong className="text-slate-900">Retention:</strong> Day-1:{' '}
                <strong>{benchmarkData.results.retention.d1_retention_pct}%</strong> ·
                Day-7:{' '}
                <strong>{benchmarkData.results.retention.d7_retention_pct}%</strong>
              </span>
            </div>
          </section>

          {/* Row 1: 3 Winner KPI Summary Cards */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Winner 1: Fastest Ingestion */}
            <article className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Zap className="w-3.5 h-3.5 text-indigo-600" />
                  Fastest Ingestion
                </span>
                {computed.ingestionWinner ? (
                  <SchemaBadge schemaKey={computed.ingestionWinner.fastest.key} />
                ) : (
                  <span className="text-xs font-mono text-slate-400">N/A</span>
                )}
              </div>
              {computed.ingestionWinner ? (
                <>
                  <div className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 tracking-tight">
                    {formatNumber(computed.ingestionWinner.fastest.rate, 0)}{' '}
                    <span className="text-sm font-sans font-medium text-slate-500">
                      events/sec
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>
                      <strong className="text-emerald-700">
                        {computed.ingestionWinner.pctFaster}% faster
                      </strong>{' '}
                      than slowest (
                      {SCHEMA_META[computed.ingestionWinner.slowest.key].label})
                    </span>
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-500 mt-1">
                  Run <strong>Generate &amp; Run Benchmark</strong> to record bulk
                  COPY throughput.
                </p>
              )}
            </article>

            {/* Winner 2: Fastest Analytics */}
            <article className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Gauge className="w-3.5 h-3.5 text-emerald-600" />
                  Fastest Analytics
                </span>
                <SchemaBadge schemaKey={computed.analyticsWinner.fastest.key} />
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 tracking-tight">
                {computed.analyticsWinner.fastest.combined.toFixed(2)}{' '}
                <span className="text-sm font-sans font-medium text-slate-500">
                  ms combined
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-600 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>
                  <strong className="text-emerald-700">
                    {computed.analyticsWinner.pctFaster}% faster
                  </strong>{' '}
                  than slowest (
                  {SCHEMA_META[computed.analyticsWinner.slowest.key].label})
                </span>
              </p>
            </article>

            {/* Winner 3: Smallest Storage */}
            <article className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <HardDrive className="w-3.5 h-3.5 text-amber-600" />
                  Smallest Storage
                </span>
                <SchemaBadge schemaKey={computed.storageWinner.smallest.key} />
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 tracking-tight">
                {computed.storageWinner.smallest.total_mb.toFixed(3)}{' '}
                <span className="text-sm font-sans font-medium text-slate-500">
                  MB total
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-600 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>
                  <strong className="text-emerald-700">
                    {computed.storageWinner.pctSmaller}% smaller
                  </strong>{' '}
                  than largest (
                  {SCHEMA_META[computed.storageWinner.largest.key].label})
                </span>
              </p>
            </article>
          </section>

          {/* Row 2: 3 Recharts Comparison Charts */}
          <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Chart 1: Ingestion Throughput */}
            <article className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
              <div className="mb-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Ingestion Throughput (events/sec)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Higher is better · PostgreSQL COPY FROM STDIN
                </p>
              </div>
              {computed.ingestionWinner ? (
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart
                      data={computed.ingestionChartData}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) =>
                          v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                        }
                      />
                      <Tooltip content={<CustomIngestionTooltip />} />
                      <Bar dataKey="events_per_sec" radius={[6, 6, 0, 0]} maxBarSize={56}>
                        {computed.ingestionChartData.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[280px] flex items-center justify-center text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg p-4">
                  No bulk ingestion metrics yet. Run Generate &amp; Run Benchmark to
                  measure COPY throughput.
                </div>
              )}
            </article>

            {/* Chart 2: Analytics Query Latency */}
            <article className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
              <div className="mb-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Analytics Query Latency (ms)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lower is better · Avg over {BENCHMARK_RUNS} timed runs
                </p>
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart
                    data={computed.latencyChartData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      unit="ms"
                    />
                    <Tooltip content={<CustomLatencyTooltip />} />
                    <Legend
                      wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                    />
                    <Bar
                      dataKey="funnelAvg"
                      name="Funnel Query"
                      fill="#4F46E5"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={32}
                    />
                    <Bar
                      dataKey="retentionAvg"
                      name="Retention Query"
                      fill="#10B981"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>

            {/* Chart 3: Storage Footprint */}
            <article className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
              <div className="mb-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Storage Footprint (MB)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lower is better · Heap table + B-tree/GIN indexes
                </p>
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart
                    data={computed.storageChartData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      unit="MB"
                    />
                    <Tooltip content={<CustomStorageTooltip />} />
                    <Legend
                      wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                    />
                    <Bar
                      dataKey="table_mb"
                      name="Table Size (MB)"
                      stackId="storage"
                      fill="#4F46E5"
                      maxBarSize={52}
                    />
                    <Bar
                      dataKey="index_mb"
                      name="Index Size (MB)"
                      stackId="storage"
                      fill="#F59E0B"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={52}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>
          </section>

          {/* Bottom: Summary Comparison Table & CSV Export */}
          <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Schema Benchmark Summary Table
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Side-by-side ingestion, analytical latency, and PostgreSQL 16 storage
                  footprint
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Results CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-5">Schema</th>
                    <th className="py-3 px-4 text-right">Ingestion (events/sec)</th>
                    <th className="py-3 px-4 text-right">Funnel Avg (ms)</th>
                    <th className="py-3 px-4 text-right">Retention Avg (ms)</th>
                    <th className="py-3 px-4 text-right">Table (MB)</th>
                    <th className="py-3 px-4 text-right">Index (MB)</th>
                    <th className="py-3 px-5 text-right">Total (MB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SCHEMA_ORDER.map((key) => {
                    const meta = SCHEMA_META[key];
                    const ing = benchmarkData.ingestion?.[key];
                    const lat = benchmarkData.latency_ms[key];
                    const st = benchmarkData.storage_mb[key];

                    return (
                      <tr
                        key={key}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <div>
                              <div className="font-semibold text-slate-900">
                                {meta.label}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {meta.subtitle}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-800">
                          {ing ? formatNumber(ing.events_per_sec, 0) : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-800">
                          {lat.funnel.avg_ms.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-800">
                          {lat.retention.avg_ms.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                          {st.table_mb.toFixed(3)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                          {st.index_mb.toFixed(3)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono font-bold text-slate-900">
                          {st.total_mb.toFixed(3)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
