import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Box,
  CheckCircle2,
  Database,
  FileJson,
  GitBranch,
  Hand,
  Move3d,
  PlayCircle,
  Table2,
  XCircle,
} from 'lucide-react';
import { SCHEMA_META } from '../constants/schemas.js';

const SAMPLE_EVENTS = [
  {
    id: 'session_start',
    label: 'Session Start',
    icon: PlayCircle,
    description:
      'Lifecycle envelope only — captures user, session, timestamp, and headset metadata.',
    wideRow: [
      ['event_id', '9f4a2c10-7b1e-4d8a-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'session_start'],
      ['ts', '2026-11-29T07:12:04Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
      ['level_id', null],
      ['target_id', null],
      ['interaction_type', null],
      ['score', null],
      ['pos_x', null],
      ['pos_y', null],
      ['pos_z', null],
      ['rot_x', null],
      ['rot_y', null],
      ['rot_z', null],
      ['fps', null],
      ['error_code', null],
      ['stack_trace', null],
    ],
    coreRow: [
      ['event_id', '9f4a2c10-7b1e-4d8a-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'session_start'],
      ['ts', '2026-11-29T07:12:04Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
    ],
    subtypeTable: null,
    subtypeRow: null,
    docMeta: {
      event_id: '9f4a2c10-7b1e-4d8a-9c31-e8f10a224b01',
      ts: '2026-11-29T07:12:04Z',
    },
    docPayload: {
      user_id: 'user_000142',
      session_id: 'sess_0000819',
      event_type: 'session_start',
      device: {
        model: 'Meta Quest 3',
        app_version: '1.3.1',
      },
    },
  },
  {
    id: 'interaction',
    label: 'Object Interaction',
    icon: Hand,
    description:
      'Discrete gameplay action — records level context, target object, action verb, and score.',
    wideRow: [
      ['event_id', '3c81d4f2-2e6a-4f19-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'interaction'],
      ['ts', '2026-11-29T07:12:19Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
      ['level_id', 'lvl_2'],
      ['target_id', 'relic_cube'],
      ['interaction_type', 'grab'],
      ['score', 180],
      ['pos_x', null],
      ['pos_y', null],
      ['pos_z', null],
      ['rot_x', null],
      ['rot_y', null],
      ['rot_z', null],
      ['fps', null],
      ['error_code', null],
      ['stack_trace', null],
    ],
    coreRow: [
      ['event_id', '3c81d4f2-2e6a-4f19-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'interaction'],
      ['ts', '2026-11-29T07:12:19Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
    ],
    subtypeTable: 'event_interactions',
    subtypeRow: [
      ['event_id', '3c81d4f2-2e6a-4f19-...'],
      ['level_id', 'lvl_2'],
      ['target_id', 'relic_cube'],
      ['interaction_type', 'grab'],
      ['score', 180],
    ],
    docMeta: {
      event_id: '3c81d4f2-2e6a-4f19-a417-019bc922d10a',
      ts: '2026-11-29T07:12:19Z',
    },
    docPayload: {
      user_id: 'user_000142',
      session_id: 'sess_0000819',
      event_type: 'interaction',
      device: {
        model: 'Meta Quest 3',
        app_version: '1.3.1',
      },
      interaction: {
        level_id: 'lvl_2',
        target_id: 'relic_cube',
        interaction_type: 'grab',
        score: 180,
      },
    },
  },
  {
    id: 'pose',
    label: 'Pose Sample',
    icon: Move3d,
    description:
      'High-frequency 6-DoF headset/controller tracking (~47% of total stream volume) plus frame rate.',
    wideRow: [
      ['event_id', '7a19e80b-91cd-4a02-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'pose'],
      ['ts', '2026-11-29T07:12:20Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
      ['level_id', null],
      ['target_id', null],
      ['interaction_type', null],
      ['score', null],
      ['pos_x', 1.245],
      ['pos_y', 1.672],
      ['pos_z', -2.318],
      ['rot_x', 0.042],
      ['rot_y', 0.815],
      ['rot_z', -0.014],
      ['fps', 90.0],
      ['error_code', null],
      ['stack_trace', null],
    ],
    coreRow: [
      ['event_id', '7a19e80b-91cd-4a02-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'pose'],
      ['ts', '2026-11-29T07:12:20Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
    ],
    subtypeTable: 'event_poses',
    subtypeRow: [
      ['event_id', '7a19e80b-91cd-4a02-...'],
      ['pos_x', 1.245],
      ['pos_y', 1.672],
      ['pos_z', -2.318],
      ['rot_x', 0.042],
      ['rot_y', 0.815],
      ['rot_z', -0.014],
      ['fps', 90.0],
    ],
    docMeta: {
      event_id: '7a19e80b-91cd-4a02-b851-4d029e55f712',
      ts: '2026-11-29T07:12:20Z',
    },
    docPayload: {
      user_id: 'user_000142',
      session_id: 'sess_0000819',
      event_type: 'pose',
      device: {
        model: 'Meta Quest 3',
        app_version: '1.3.1',
      },
      pose: {
        pos_x: 1.245,
        pos_y: 1.672,
        pos_z: -2.318,
        rot_x: 0.042,
        rot_y: 0.815,
        rot_z: -0.014,
        fps: 90.0,
      },
    },
  },
  {
    id: 'crash',
    label: 'Crash Event',
    icon: AlertTriangle,
    description:
      'Rare fatal fault (~5% of sessions) capturing GPU/tracking error code, low FPS, and stack trace.',
    wideRow: [
      ['event_id', 'e204b18f-65da-4c91-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'crash'],
      ['ts', '2026-11-29T07:12:41Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
      ['level_id', null],
      ['target_id', null],
      ['interaction_type', null],
      ['score', null],
      ['pos_x', null],
      ['pos_y', null],
      ['pos_z', null],
      ['rot_x', null],
      ['rot_y', null],
      ['rot_z', null],
      ['fps', 11.4],
      ['error_code', 'GPU_OOM'],
      ['stack_trace', 'VulkanMemoryAllocator::Alloc(512MB) at vk_heap.cpp:318'],
    ],
    coreRow: [
      ['event_id', 'e204b18f-65da-4c91-...'],
      ['user_id', 'user_000142'],
      ['session_id', 'sess_0000819'],
      ['event_type', 'crash'],
      ['ts', '2026-11-29T07:12:41Z'],
      ['device_model', 'Meta Quest 3'],
      ['app_version', '1.3.1'],
    ],
    subtypeTable: 'event_crashes',
    subtypeRow: [
      ['event_id', 'e204b18f-65da-4c91-...'],
      ['error_code', 'GPU_OOM'],
      ['stack_trace', 'VulkanMemoryAllocator::Alloc(512MB) at vk_heap.cpp:318'],
      ['fps', 11.4],
    ],
    docMeta: {
      event_id: 'e204b18f-65da-4c91-81a3-99ab3d01c450',
      ts: '2026-11-29T07:12:41Z',
    },
    docPayload: {
      user_id: 'user_000142',
      session_id: 'sess_0000819',
      event_type: 'crash',
      device: {
        model: 'Meta Quest 3',
        app_version: '1.3.1',
      },
      crash: {
        error_code: 'GPU_OOM',
        stack_trace: 'VulkanMemoryAllocator::Alloc(512MB) at vk_heap.cpp:318',
        fps: 11.4,
      },
    },
  },
];

function countJsonKeys(obj) {
  let count = 0;
  for (const val of Object.values(obj)) {
    count += 1;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      count += countJsonKeys(val);
    }
  }
  return count;
}

function ProsTradeoffsFooter({ schema }) {
  return (
    <div className="mt-auto border-t border-slate-100 bg-slate-50/70 px-5 py-4 rounded-b-xl">
      <div className="grid grid-cols-1 gap-3 text-xs">
        <div>
          <p className="font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Strengths
          </p>
          <ul className="space-y-1">
            {schema.strengths.map((item) => (
              <li key={item} className="flex items-start gap-1.5 text-slate-700">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Trade-offs
          </p>
          <ul className="space-y-1">
            {schema.tradeoffs.map((item) => (
              <li key={item} className="flex items-start gap-1.5 text-slate-600">
                <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default function SchemaExplorer() {
  const [selectedId, setSelectedId] = useState('interaction');
  const activeEvent =
    SAMPLE_EVENTS.find((ev) => ev.id === selectedId) || SAMPLE_EVENTS[0];

  const totalWideCols = activeEvent.wideRow.length;
  const nullWideCols = activeEvent.wideRow.filter(([, val]) => val === null).length;
  const sparsityPct = Math.round((nullWideCols / totalWideCols) * 100);

  const jsonFormatted = JSON.stringify(activeEvent.docPayload, null, 2);
  const jsonKeyCount = countJsonKeys(activeEvent.docPayload);
  const jsonByteSize = new TextEncoder().encode(
    JSON.stringify(activeEvent.docPayload)
  ).length;

  return (
    <div className="space-y-6">
      {/* Intro & Event Switcher Card */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-6">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 mb-1">
              <Database className="w-3.5 h-3.5" />
              <span>PostgreSQL 16 Physical Schema Comparison</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              How One AR/VR Telemetry Event Maps Across Three Schemas
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Select a canonical AR/VR event below to inspect how Wide, Normalized
              Event, and JSONB Document designs trade off NULL sparsity, JOIN
              complexity, and payload flexibility.
            </p>
          </div>

          {/* Segmented Event Type Switcher */}
          <div
            className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl self-start xl:self-center shrink-0"
            role="tablist"
            aria-label="Canonical AR/VR event selector"
          >
            {SAMPLE_EVENTS.map((ev) => {
              const Icon = ev.icon;
              const isActive = ev.id === activeEvent.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedId(ev.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      isActive ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                  <span>{ev.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              event_type = &apos;{activeEvent.id}&apos;
            </span>
            <span>{activeEvent.description}</span>
          </div>
          <span className="font-mono text-slate-400">
            7 canonical types modeled identically in PostgreSQL 16
          </span>
        </div>
      </section>

      {/* 3-Column Schema Comparison Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Card 1: Schema A — Wide Table (Indigo) */}
        <article className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col overflow-hidden">
          <div className={`h-1.5 w-full ${SCHEMA_META.wide.accentBarClass}`} />
          <div className="p-5 flex-1 flex flex-col">
            <div className="flex items-start justify-between gap-2 mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Table2 className="w-4 h-4 text-indigo-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    {SCHEMA_META.wide.label}
                  </h2>
                </div>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {SCHEMA_META.wide.subtitle} · 20 columns
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                {sparsityPct}% NULLs on this event
              </span>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden text-xs">
              <div className="grid grid-cols-12 bg-slate-50 border-b border-slate-200 px-3 py-1.5 font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
                <span className="col-span-5">Column</span>
                <span className="col-span-7 text-right">Stored Value</span>
              </div>
              <div className="divide-y divide-slate-100 max-h-[395px] overflow-y-auto">
                {activeEvent.wideRow.map(([col, val]) => {
                  const isNull = val === null;
                  return (
                    <div
                      key={col}
                      className={`grid grid-cols-12 items-center px-3 py-1.5 gap-2 ${
                        isNull ? 'bg-rose-50/75' : 'bg-white'
                      }`}
                    >
                      <span
                        className={`col-span-5 font-mono truncate ${
                          isNull
                            ? 'text-rose-700 font-medium'
                            : 'text-slate-600'
                        }`}
                      >
                        {col}
                      </span>
                      <span className="col-span-7 text-right font-mono truncate">
                        {isNull ? (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-rose-100/90 text-rose-600 font-semibold text-[10px]">
                            NULL
                          </span>
                        ) : (
                          <span className="text-slate-900">{String(val)}</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-3 text-[11px] text-slate-500 flex items-center justify-between">
              <span>
                Populated:{' '}
                <strong className="text-slate-700">
                  {totalWideCols - nullWideCols}/{totalWideCols}
                </strong>{' '}
                columns
              </span>
              <span className="font-mono text-rose-600 font-medium">
                {nullWideCols} unused NULL cells
              </span>
            </p>
          </div>
          <ProsTradeoffsFooter schema={SCHEMA_META.wide} />
        </article>

        {/* Card 2: Schema B — Normalized Event Table (Emerald) */}
        <article className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col overflow-hidden">
          <div className={`h-1.5 w-full ${SCHEMA_META.event.accentBarClass}`} />
          <div className="p-5 flex-1 flex flex-col">
            <div className="flex items-start justify-between gap-2 mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    {SCHEMA_META.event.label}
                  </h2>
                </div>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {SCHEMA_META.event.subtitle}
                </p>
              </div>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                0% NULLs · Normalized
              </span>
            </div>

            {/* Parent Core Table */}
            <div className="border border-emerald-200 rounded-lg overflow-hidden text-xs">
              <div className="flex items-center justify-between bg-emerald-50/80 border-b border-emerald-200 px-3 py-1.5">
                <span className="font-mono font-semibold text-emerald-900">
                  events_core
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                  Parent Envelope
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {activeEvent.coreRow.map(([col, val]) => (
                  <div
                    key={col}
                    className="grid grid-cols-12 items-center px-3 py-1.5 gap-2 bg-white"
                  >
                    <span className="col-span-5 font-mono text-slate-600 flex items-center gap-1.5 truncate">
                      <span>{col}</span>
                      {col === 'event_id' && (
                        <span className="px-1 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                          PK
                        </span>
                      )}
                    </span>
                    <span className="col-span-7 text-right font-mono text-slate-900 truncate">
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Visual FK Linker */}
            <div className="my-3 flex flex-col items-center justify-center">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-600">
                <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {activeEvent.subtypeTable
                    ? '1:1 FK event_id → ON DELETE CASCADE'
                    : 'Core-only lifecycle event'}
                </span>
              </div>
            </div>

            {/* Child Subtype Table or Empty State */}
            {activeEvent.subtypeTable ? (
              <div className="border border-emerald-200 rounded-lg overflow-hidden text-xs">
                <div className="flex items-center justify-between bg-emerald-50/80 border-b border-emerald-200 px-3 py-1.5">
                  <span className="font-mono font-semibold text-emerald-900">
                    {activeEvent.subtypeTable}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                    Subtype Table
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {activeEvent.subtypeRow.map(([col, val]) => (
                    <div
                      key={col}
                      className="grid grid-cols-12 items-center px-3 py-1.5 gap-2 bg-white"
                    >
                      <span className="col-span-5 font-mono text-slate-600 flex items-center gap-1.5 truncate">
                        <span>{col}</span>
                        {col === 'event_id' && (
                          <span className="px-1 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                            PK/FK
                          </span>
                        )}
                      </span>
                      <span className="col-span-7 text-right font-mono text-slate-900 truncate">
                        {String(val)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center border border-dashed border-emerald-300 bg-emerald-50/40 rounded-lg p-5">
                <Box className="w-6 h-6 text-emerald-600 mb-2" />
                <p className="text-xs font-semibold text-emerald-900">
                  No subtype row required
                </p>
                <p className="text-xs text-slate-600 mt-1 max-w-xs">
                  <span className="font-mono text-emerald-800">
                    session_start
                  </span>{' '}
                  only writes 1 narrow row to{' '}
                  <span className="font-mono">events_core</span> — skipping{' '}
                  <span className="font-mono">event_interactions</span>,{' '}
                  <span className="font-mono">event_poses</span>, and{' '}
                  <span className="font-mono">event_crashes</span> completely.
                </p>
              </div>
            )}

            <p className="mt-3 text-[11px] text-slate-500 flex items-center justify-between">
              <span>
                Tables written:{' '}
                <strong className="text-slate-700">
                  {activeEvent.subtypeTable ? '2 tables' : '1 table'}
                </strong>
              </span>
              <span className="font-mono text-emerald-700 font-medium">
                0 NULL columns stored
              </span>
            </p>
          </div>
          <ProsTradeoffsFooter schema={SCHEMA_META.event} />
        </article>

        {/* Card 3: Schema C — Document JSONB (Amber) */}
        <article className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col overflow-hidden">
          <div className={`h-1.5 w-full ${SCHEMA_META.document.accentBarClass}`} />
          <div className="p-5 flex-1 flex flex-col">
            <div className="flex items-start justify-between gap-2 mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <FileJson className="w-4 h-4 text-amber-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    {SCHEMA_META.document.label}
                  </h2>
                </div>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {SCHEMA_META.document.subtitle} · 3 columns + GIN
                </p>
              </div>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                Flexible · {jsonKeyCount} keys/row
              </span>
            </div>

            {/* Scalar relational columns */}
            <div className="border border-amber-200 rounded-lg overflow-hidden text-xs mb-3">
              <div className="bg-amber-50/80 border-b border-amber-200 px-3 py-1.5 flex items-center justify-between">
                <span className="font-mono font-semibold text-amber-900">
                  Indexed Envelope Columns
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                  Relational
                </span>
              </div>
              <div className="divide-y divide-slate-100 bg-white">
                <div className="grid grid-cols-12 items-center px-3 py-1.5 gap-2">
                  <span className="col-span-4 font-mono text-slate-600 flex items-center gap-1.5">
                    <span>event_id</span>
                    <span className="px-1 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                      PK
                    </span>
                  </span>
                  <span className="col-span-8 text-right font-mono text-slate-900 truncate">
                    {activeEvent.docMeta.event_id}
                  </span>
                </div>
                <div className="grid grid-cols-12 items-center px-3 py-1.5 gap-2">
                  <span className="col-span-4 font-mono text-slate-600">ts</span>
                  <span className="col-span-8 text-right font-mono text-slate-900 truncate">
                    {activeEvent.docMeta.ts}
                  </span>
                </div>
              </div>
            </div>

            {/* JSONB Payload Preview */}
            <div className="flex-1 flex flex-col border border-slate-200 rounded-lg overflow-hidden bg-slate-900">
              <div className="flex items-center justify-between px-3 py-1.5 bg-slate-800 border-b border-slate-700">
                <span className="text-[11px] font-mono font-semibold text-amber-300">
                  payload :: JSONB
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  GIN jsonb_path_ops · ~{jsonByteSize} B JSON
                </span>
              </div>
              <pre className="p-3.5 text-xs font-mono text-slate-100 leading-relaxed whitespace-pre-wrap break-words overflow-x-auto flex-1">
                <code>{jsonFormatted}</code>
              </pre>
            </div>

            <p className="mt-3 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Omits unused sub-objects completely</span>
              <span className="font-mono text-amber-700 font-medium">
                {jsonKeyCount} keys repeated per row
              </span>
            </p>
          </div>
          <ProsTradeoffsFooter schema={SCHEMA_META.document} />
        </article>
      </section>
    </div>
  );
}
