const CONFIGURED_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(
  /\/+$/,
  ''
);

// In production (Vercel), use same-origin `/api/*` (or explicit HTTPS VITE_API_BASE_URL).
// In local dev, try Vite `/api` proxy first with automatic IPv4/localhost fallbacks.
const CANDIDATE_BASES = import.meta.env.DEV
  ? Array.from(
      new Set(['', CONFIGURED_BASE, 'http://127.0.0.1:8001', 'http://localhost:8001'])
    )
  : Array.from(new Set([CONFIGURED_BASE || '']));

async function fetchWithFallback(path, options) {
  let lastNetworkError = null;

  for (const base of CANDIDATE_BASES) {
    try {
      const response = await fetch(`${base}${path}`, options);
      // If Vite returned a static 404 HTML page because proxy wasn't active, try next base
      const contentType = response.headers.get('content-type') || '';
      if (
        base === '' &&
        response.status === 404 &&
        !contentType.includes('application/json')
      ) {
        continue;
      }
      return response;
    } catch (err) {
      lastNetworkError = err;
    }
  }

  throw (
    lastNetworkError ||
    new Error(
      import.meta.env.DEV
        ? 'Cannot reach FastAPI backend on port 8001. Please ensure the backend server is running.'
        : 'Cannot reach the telemetry API backend. Please verify DATABASE_URL and Vercel API deployment.'
    )
  );
}

async function apiRequest(path, options = {}) {
  const response = await fetchWithFallback(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!response.ok) {
    const message =
      (data && typeof data.detail === 'string' && data.detail) ||
      `Request failed with HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.payload = data;
    throw error;
  }

  return data;
}

export function getHealth() {
  return apiRequest('/api/health', { method: 'GET' });
}

export function postEvents(events) {
  return apiRequest('/api/events', {
    method: 'POST',
    body: JSON.stringify({ events }),
  });
}

export function deleteEvents() {
  return apiRequest('/api/events', { method: 'DELETE' });
}

export function generateData(count = 100000, reset = true) {
  const params = new URLSearchParams({
    count: String(count),
    reset: String(Boolean(reset)),
  });
  return apiRequest(`/api/generate?${params.toString()}`, {
    method: 'POST',
  });
}

export function getBenchmarks(runs = 3) {
  const params = new URLSearchParams({
    runs: String(runs),
  });
  return apiRequest(`/api/benchmarks?${params.toString()}`, {
    method: 'GET',
  });
}

export const API_BASE_URL =
  CONFIGURED_BASE || (import.meta.env.DEV ? 'http://127.0.0.1:8001' : '');
