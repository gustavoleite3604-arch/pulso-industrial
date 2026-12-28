import type { Router } from 'express';
export function createTelemetryApi(options?: {
  mode?: string;
  token?: string;
  directory?: string;
  sensorMaxAgeSeconds?: string;
}): {
  router: Router;
  close(): void;
};
