import type {
  HealthResponse,
  PatientPayload,
  PredictResponse,
  SchemaResponse,
} from '../types/api';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
const API_BASE = (
  rawApiBase && rawApiBase.length > 0 ? rawApiBase : 'http://127.0.0.1:8000'
).replace(/\/+$/, '');

const EXCLUDED_LEAKAGE_FIELDS = new Set([
  'Cath',
  'LAD',
  'LCX',
  'RCA',
  'Exertional CP',
]);

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === 'string') {
      return body.detail;
    }
    if (Array.isArray(body.detail)) {
      return body.detail
        .map((item) => {
          if (typeof item === 'object' && item !== null && 'msg' in item) {
            const loc = Array.isArray((item as { loc?: unknown[] }).loc)
              ? (item as { loc: unknown[] }).loc.slice(1).join('.')
              : '';
            return loc ? `${loc}: ${String((item as { msg: unknown }).msg)}` : String((item as { msg: unknown }).msg);
          }
          return JSON.stringify(item);
        })
        .join('; ');
    }
  } catch {
    // Fallback to HTTP status text
  }
  return `${response.status} ${response.statusText || 'Request failed'}`;
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE}/health`, { signal });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as HealthResponse;
}

export async function fetchSchema(signal?: AbortSignal): Promise<SchemaResponse> {
  const response = await fetch(`${API_BASE}/schema`, { signal });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as SchemaResponse;
}

export function sanitizePatientPayload(
  payload: PatientPayload,
  allowedFeatureNames?: string[],
): PatientPayload {
  const allowed = allowedFeatureNames ? new Set(allowedFeatureNames) : null;
  const clean: PatientPayload = {};
  for (const [key, value] of Object.entries(payload)) {
    if (EXCLUDED_LEAKAGE_FIELDS.has(key)) {
      continue;
    }
    if (allowed && !allowed.has(key)) {
      continue;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

export async function predictRisk(
  payload: PatientPayload,
  allowedFeatureNames?: string[],
  signal?: AbortSignal,
): Promise<PredictResponse> {
  const cleanPayload = sanitizePatientPayload(payload, allowedFeatureNames);
  const response = await fetch(`${API_BASE}/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cleanPayload),
    signal,
  });
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as PredictResponse;
}
