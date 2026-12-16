import type { TimeRangeKey } from './dashboard.models';

export interface SensorReading {
  assetId: string;
  recordedAt: number;
  temperatureC: number;
  vibrationMms: number;
  source: 'sensor' | 'simulator';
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

export interface TelemetrySnapshot {
  mode: 'demo' | 'integrated';
  unitId: string;
  assetId: string;
  range: TimeRangeKey;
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
