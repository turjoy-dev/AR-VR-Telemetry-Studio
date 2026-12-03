export const SCHEMA_ORDER = ['wide', 'event', 'document'];

export const SCHEMA_META = {
  wide: {
    key: 'wide',
    label: 'Wide Table',
    subtitle: 'telemetry_wide',
    color: '#4F46E5',
    accentBarClass: 'bg-indigo-600',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dotClass: 'bg-indigo-600',
    textClass: 'text-indigo-600',
    softBgClass: 'bg-indigo-50/70 border-indigo-100',
    strengths: [
      'Fastest single-table COPY ingestion rate',
      'Zero JOINs required for flat funnel queries',
    ],
    tradeoffs: [
      '30%–65% sparse NULL columns on every row',
      'ALTER TABLE migrations needed for new attributes',
    ],
  },
  event: {
    key: 'event',
    label: 'Event Table',
    subtitle: 'events_core + subtypes',
    color: '#10B981',
    accentBarClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-600',
    softBgClass: 'bg-emerald-50/70 border-emerald-100',
    strengths: [
      'Zero wasted NULL columns via subtype tables',
      'Narrow events_core accelerates cohort retention scans',
    ],
    tradeoffs: [
      'Multi-table write fan-out + FK validation on ingest',
      'Subtype JOIN overhead on attribute-filtered funnels',
    ],
  },
  document: {
    key: 'document',
    label: 'Document (JSONB)',
    subtitle: 'telemetry_doc',
    color: '#F59E0B',
    accentBarClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-600',
    softBgClass: 'bg-amber-50/70 border-amber-100',
    strengths: [
      'Schemaless evolution with zero table migrations',
      'Stores only relevant nested fields per event type',
    ],
    tradeoffs: [
      'Largest storage footprint (~2.5× Wide) from keys + GIN',
      'JSONB extraction overhead on full-table scans',
    ],
  },
};
