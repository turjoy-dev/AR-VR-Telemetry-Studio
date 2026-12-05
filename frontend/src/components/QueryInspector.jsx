import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Code2,
  Copy,
  Info,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { generateData, getBenchmarks } from '../api.js';
import { SCHEMA_META, SCHEMA_ORDER } from '../constants/schemas.js';

const QUERY_MODES = [
  {
    id: 'funnel',
    label: '4-Step Ordered Funnel Query',
    description:
      'Counts unique sessions progressing chronologically (t1 < t2 < t3 < t4) from session_start → level_start → interaction (with level_id check) → level_complete.',
  },
  {
    id: 'retention',
    label: 'Day-1 & Day-7 Cohort Retention Query',
    description:
      'Computes each user’s first active UTC cohort date and measures eligible Day+1 and Day+7 returning users.',
  },
];

export default function QueryInspector({ benchmarkData, setBenchmarkData }) {
  const [queryType, setQueryType] = useState('funnel');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [copiedSchema, setCopiedSchema] = useState(null);

  const activeQueryMeta =
    QUERY_MODES.find((q) => q.id === queryType) || QUERY_MODES[0];

  const handleFetchQueries = async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await getBenchmarks(import.meta.env.DEV ? 3 : 2);
      setBenchmarkData(data);
    } catch (err) {
      setError(
        err?.message ||
          'Failed to fetch SQL queries and timings. Make sure the backend is running and has telemetry rows.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSeedAndFetch = async () => {
    setError(null);
    setLoading(true);
    try {
      await generateData(10000, true);
      const data = await getBenchmarks(import.meta.env.DEV ? 3 : 2);
      setBenchmarkData(data);
    } catch (err) {
      setError(
        err?.message ||
          'Failed to generate sample events and load queries. Please verify the backend API and database connection.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopySql = async (schemaKey, sqlText) => {
    try {
      await navigator.clipboard.writeText(sqlText);
      setCopiedSchema(schemaKey);
      setTimeout(() => {
        setCopiedSchema((current) => (current === schemaKey ? null : current));
      }, 1800);
    } catch {
      setError('Clipboard copy was blocked by the browser.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Query Toggle Card */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-6">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 mb-1">
              <Code2 className="w-3.5 h-3.5" />
              <span>PostgreSQL 16 Side-by-Side SQL Comparison</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              SQL Query Inspector
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {activeQueryMeta.description}
            </p>
          </div>

          <div
            className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl self-start xl:self-center shrink-0"
            role="tablist"
            aria-label="Benchmark query type"
          >
            {QUERY_MODES.map((mode) => {
              const isActive = mode.id === queryType;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setQueryType(mode.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dismissible Error Banner */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-rose-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to load live SQL queries</p>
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

      {/* Prompt Card when benchmarkData is not loaded yet */}
      {!benchmarkData ? (
        <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 sm:p-10 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-4">
            <Code2 className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Inspect Equivalent SQL Queries &amp; Live Timings
          </h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Fetch the live benchmark payload from PostgreSQL 16 to view the exact
            Wide, Normalized Event, and JSONB Document SQL statements alongside
            their measured latencies.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleFetchQueries}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm transition-colors cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {loading
                  ? 'Loading Queries...'
                  : 'Fetch Live Queries & Timings'}
              </span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleSeedAndFetch}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Generate 10k Demo &amp; Load SQL</span>
            </button>
          </div>
        </section>
      ) : (
        /* 3 Schema SQL Cards */
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {SCHEMA_ORDER.map((schemaKey) => {
            const meta = SCHEMA_META[schemaKey];
            const timing = benchmarkData.latency_ms?.[schemaKey]?.[queryType];
            const sqlText = benchmarkData.sql?.[queryType]?.[schemaKey] || '';
            const noteText = benchmarkData.notes?.[schemaKey] || '';
            const isCopied = copiedSchema === schemaKey;

            return (
              <article
                key={schemaKey}
                className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col overflow-hidden"
              >
                <div className={`h-1.5 w-full ${meta.accentBarClass}`} />

                {/* Card Header */}
                <div className="p-4 border-b border-slate-100 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span>{meta.label}</span>
                      </span>
                      <p className="text-[11px] font-mono text-slate-400 mt-1.5">
                        {meta.subtitle}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopySql(schemaKey, sqlText)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                        isCopied
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                          <span>Copy SQL</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Measured Latency Pill */}
                  {timing && (
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-900 font-bold">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span>{timing.avg_ms.toFixed(2)} ms avg</span>
                      </span>
                      <span className="text-[11px] text-slate-500">
                        (min {timing.min_ms.toFixed(2)} – max{' '}
                        {timing.max_ms.toFixed(2)} ms)
                      </span>
                    </div>
                  )}
                </div>

                {/* Dark Code Block */}
                <div className="p-4 flex-1 flex flex-col">
                  <pre className="bg-slate-900 text-slate-100 rounded-lg p-4 text-xs font-mono leading-relaxed overflow-x-auto max-h-[380px] flex-1">
                    <code>{sqlText}</code>
                  </pre>
                </div>

                {/* Performance Explanation Footer */}
                <div className="mt-auto border-t border-slate-100 bg-slate-50/70 px-4 py-3.5 flex items-start gap-2 text-xs text-slate-600 leading-relaxed">
                  <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <p>{noteText}</p>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
