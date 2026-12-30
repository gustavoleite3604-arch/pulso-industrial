import type { TimeRangeKey } from './dashboard.models';

export const TELEMETRY_STALE_MS = 60_000;

export interface SensorReading {
  assetId: string;
  recordedAt: number;
  receivedAt?: number | null;
  temperatureC: number;
  vibrationMms: number;
  source: 'sensor' | 'simulator';
}

export interface ReadingGap {
  from: number;
  to: number;
}

export function readingMaxAgeMs(configured?: number, source?: SensorReading['source']): number {
  return source === 'simulator' ? TELEMETRY_STALE_MS : configured ?? TELEMETRY_STALE_MS;
}

export type ReviewFilter = 'all' | 'any' | 'both';
export interface ReadingReview {
  counts: Record<ReviewFilter, number>;
  readings: SensorReading[];
  nextBefore: string | null;
}

export async function fetchReadingReview(
  query: string,
  signal: AbortSignal,
): Promise<ReadingReview> {
  const response = await fetch('/api/telemetry/review?' + query, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Histórico indisponível');
  return response.json();
}

interface SensorAlert {
  id: number;
  assetId: string;
  metric: 'temperatureC' | 'vibrationMms';
  value: number;
  threshold: number;
  openedAt: number;
  closedAt: number | null;
  source: SensorReading['source'];
}

export type AnalysisPeriod = '24h' | '7d' | '30d';
export interface AnalysisSummary {
  samples: number;
  avgTemp: number | null;
  avgVib: number | null;
  peakTemp: number | null;
  peakVib: number | null;
  alerts: number;
}

export interface TelemetrySnapshot {
  chartGaps?: ReadingGap[];
  summary?: AnalysisSummary;
  observedIntervalMs?: number | null;
  sensorMaxAgeMsByAsset?: Record<string, number>;
  sampledAt?: number;
  mode: 'demo' | 'integrated';
  unitId: string;
  assetId: string;
  range: TimeRangeKey | AnalysisPeriod;
  latest: SensorReading[];
  history: SensorReading[];
  alerts: SensorAlert[];
}

export async function fetchTelemetry(
  query: string,
  signal: AbortSignal,
): Promise<TelemetrySnapshot> {
  const response = await fetch('/api/telemetry/snapshot?' + query, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('API de telemetria indisponível');
  return response.json();
}
