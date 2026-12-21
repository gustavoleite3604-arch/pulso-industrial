import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import express from 'express';
import { createTelemetryApi } from '../src/telemetry/api.mjs';

const unitId = 'unit-sp1';
const assetId = 'eq-102';
const token = 'test-token';

async function start(directory, mode) {
  const { router, close } = createTelemetryApi({ directory, mode, token });
  const app = express();
  app.use(router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    get: (path, query = {}) =>
      fetch(base + path + '?' + new URLSearchParams({ unitId, assetId, ...query })),
    send: (sample, credential = token) =>
      fetch(base + '/readings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + credential },
        body: JSON.stringify(sample),
      }),
    stop: async () => {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      close();
    },
  };
}

test('demo exposes its mode and blocks ingestion', async () => {
  const api = await start(undefined, 'demo');
  try {
    const snapshot = await (await api.get('/snapshot')).json();
    assert.equal(snapshot.mode, 'demo');
    assert.deepEqual(snapshot.latest, []);
    assert.equal((await api.send({})).status, 503);
  } finally {
    await api.stop();
  }
});

test('ingestion, history pagination, alarm lifecycle and persistence', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-telemetry-'));
  let api = await start(dir, 'integrated');
  try {
    const origin = Date.now() - 20_000;
    const sample = (offset, temperatureC = 75, vibrationMms = 4) => ({
      unitId,
      assetId,
      recordedAt: new Date(origin + offset).toISOString(),
      temperatureC,
      vibrationMms,
      source: 'simulator',
    });
    assert.equal((await api.send(sample(0), 'wrong')).status, 401);
    assert.equal((await api.send({ ...sample(0), assetId: 'unknown' })).status, 400);
    assert.equal((await api.send(sample(0, '90'))).status, 400);
    assert.equal((await api.send(sample(90_000))).status, 400);
    assert.equal((await api.get('/history', { limit: '0' })).status, 400);
    const breach = sample(2000, 90, 7);
    const writes = await Promise.all([api.send(breach), api.send(breach)]);
    assert.deepEqual(writes.map((res) => res.status).sort(), [200, 201]);
    assert.equal((await api.send(sample(2000, 91, 7))).status, 409);
    assert.equal((await api.send(sample(3000, 92, 7.1))).status, 201);
    assert.equal((await api.send(sample(4000))).status, 201);
    assert.equal((await api.send(sample(1000, 95, 8))).status, 201);
    const recovered = await (await api.get('/snapshot')).json();
    assert.equal(recovered.latest[0].temperatureC, 75);
    assert.equal(recovered.alerts.length, 2);
    assert(recovered.alerts.every((alert) => alert.closedAt === origin + 4000));
    assert.equal((await api.send(sample(5000, 91))).status, 201);
    assert.equal((await api.send({ ...sample(6000), unitId: 'unit-cp2' })).status, 201);
    const page = await (await api.get('/history', { limit: '2' })).json();
    assert.deepEqual(
      page.readings.map((entry) => entry.recordedAt),
      [origin + 1000, origin + 2000],
    );
    const remaining = await (await api.get('/history', { from: page.nextFrom })).json();
    assert.deepEqual(
      remaining.readings.map((entry) => entry.recordedAt),
      [origin + 3000, origin + 4000, origin + 5000],
    );
    assert.equal(remaining.nextFrom, null);

    const oldSample = sample(-90 * 60_000);
    assert.equal((await api.send(oldSample)).status, 201);
    const recent = await (await api.get('/snapshot', { range: '1h' })).json();
    assert.equal(recent.range, '1h');
    assert(recent.history.length > 0);
    assert(recent.history.every((row) => row.recordedAt >= origin));
    const halfDay = await (await api.get('/snapshot', { range: '12h' })).json();
    assert.equal(halfDay.history[0].recordedAt, Date.parse(oldSample.recordedAt));
    assert.equal((await api.get('/snapshot', { range: '2h' })).status, 400);

    await api.stop();
    api = await start(dir, 'integrated');
    const restarted = await (await api.get('/snapshot')).json();
    assert.equal(restarted.latest[0].temperatureC, 91);
    assert(restarted.history.length > 0);
    assert.equal(restarted.alerts.length, 3);
    assert.equal(restarted.alerts.filter((alert) => alert.closedAt === null).length, 1);
    const otherUnit = await (await api.get('/snapshot', { unitId: 'unit-cp2' })).json();
    assert.equal(otherUnit.latest[0].temperatureC, 75);
    assert.deepEqual(otherUnit.alerts, []);
  } finally {
    await api.stop();
    for (const name of ['telemetry.sqlite', 'telemetry.sqlite-wal', 'telemetry.sqlite-shm'])
      await rm(join(dir, name), { force: true });
    await rmdir(dir);
  }
});
