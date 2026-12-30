import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import express from 'express';
import { createTelemetryApi } from '../src/telemetry/api.mjs';

const unitId = 'unit-sp1';
const assetId = 'eq-102';
const token = 'test-token';

async function start(directory, mode, sensorMaxAgeSeconds) {
  const { router, close } = createTelemetryApi({ directory, mode, token, sensorMaxAgeSeconds });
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
  const api = await start(undefined, 'demo', '{"unit-sp1":{"eq-102":2100}}');
  try {
    const snapshot = await (await api.get('/snapshot')).json();
    assert.equal(snapshot.mode, 'demo');
    assert.deepEqual(snapshot.latest, []);
    assert.equal(snapshot.sensorMaxAgeMsByAsset, undefined);
    assert.equal((await api.get('/review')).status, 503);
    assert.equal((await api.send({})).status, 503);
  } finally {
    await api.stop();
  }
});

test('migrates existing readings and keeps the first server receipt across retries and restarts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-receipt-'));
  const old = new DatabaseSync(join(dir, 'telemetry.sqlite'));
  old.exec(`
    CREATE TABLE readings (
      unitId TEXT NOT NULL, assetId TEXT NOT NULL, recordedAt INTEGER NOT NULL,
      temperatureC REAL NOT NULL, vibrationMms REAL NOT NULL, source TEXT NOT NULL,
      PRIMARY KEY (unitId, assetId, recordedAt)
    ) WITHOUT ROWID
  `);
  const now = Date.now();
  const legacyTimestamp = now - 120_000;
  old.prepare('INSERT INTO readings VALUES (?, ?, ?, ?, ?, ?)').run(
    unitId, assetId, legacyTimestamp, 74, 4, 'sensor',
  );
  old.close();

  let api = await start(dir, 'integrated');
  try {
    const snapshot = async () => (await api.get('/snapshot')).json();
    assert.equal((await snapshot()).latest[0].receivedAt, null);
    const posted = {
      unitId, assetId, recordedAt: new Date(now - 30_000).toISOString(),
      temperatureC: 75, vibrationMms: 4, source: 'sensor', receivedAt: 1,
    };
    assert.equal((await api.send(posted)).status, 201);
    const accepted = (await snapshot()).latest[0];
    assert(accepted.receivedAt >= now && accepted.receivedAt <= Date.now());
    assert(accepted.receivedAt - accepted.recordedAt >= 30_000);
    // A retry with a different client-supplied receipt must preserve the server value.
    assert.equal((await api.send({ ...posted, receivedAt: 2 })).status, 200);
    assert.equal((await snapshot()).latest[0].receivedAt, accepted.receivedAt);
    const history = await (await api.get('/history')).json();
    assert.deepEqual(history.readings.map((row) => row.receivedAt), [null, accepted.receivedAt]);

    await api.stop();
    api = await start(dir, 'integrated');
    assert.equal((await snapshot()).latest[0].receivedAt, accepted.receivedAt);
  } finally {
    await api.stop();
    await rm(dir, { recursive: true, force: true });
  }
});

test('integrated snapshot exposes configured deadlines only for the requested unit', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-deadlines-'));
  const api = await start(dir, 'integrated', '{"unit-sp1":{"eq-102":2100,"eq-003":90},"unit-cp2":{"eq-102":15}}');
  try {
    const snapshot = async (query) => (await api.get('/snapshot', query)).json();
    assert.deepEqual((await snapshot()).sensorMaxAgeMsByAsset, { 'eq-102': 2100000, 'eq-003': 90000 });
    assert.deepEqual((await snapshot({ unitId: 'unit-cp2' })).sensorMaxAgeMsByAsset, { 'eq-102': 15000 });
    assert.equal((await snapshot({ unitId: 'unit-rj3' })).sensorMaxAgeMsByAsset, undefined);
  } finally {
    await api.stop();
    await rm(dir, { recursive: true, force: true });
  }
});

test('bad sensor deadlines fail configuration before accepting requests', () => {
  for (const value of [
    '', 'null', '[]', '{"other":{}}', '{"unit-sp1":null}', '{"unit-sp1":{"unknown":60}}',
    ...['0', '-1', '2.5', '"60"', 'null', '1e20'].map((seconds) => `{"unit-sp1":{"eq-102":${seconds}}}`),
  ]) {
    assert.throws(
      () => createTelemetryApi({ mode: 'integrated', sensorMaxAgeSeconds: value }),
      /PULSO_SENSOR_MAX_AGE_SECONDS inválido/,
    );
  }
});

test('chart gaps use raw readings and the previous source deadline, including backfill', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-gaps-'));
  const api = await start(dir, 'integrated', '{"unit-sp1":{"eq-102":90}}');
  const now = Date.now();
  const post = async (assetId, secondsAgo, source = 'sensor', unit = unitId) => {
    const result = await api.send({
      assetId, unitId: unit, source,
      recordedAt: new Date(now - secondsAgo * 1000).toISOString(),
      temperatureC: 75, vibrationMms: 4,
    });
    assert.equal(result.status, 201);
  };
  const snapshot = async (query) => (await api.get('/snapshot', query)).json();
  try {
    assert.deepEqual((await snapshot({ cadence: '1' })).chartGaps, []);
    await post('eq-102', 255);
    await post('eq-102', 165, 'simulator'); // Exactly 90 s after a sensor: no gap.
    await post('eq-102', 25);
    await post('eq-102', 95, 'sensor', 'unit-cp2');
    const found = await snapshot({ cadence: '1', range: '1h' });
    assert.deepEqual(found.chartGaps, [{ from: now - 165000, to: now - 25000 }]);
    assert.equal((await snapshot({ range: '1h' })).chartGaps, undefined);
    await post('eq-102', 105, 'simulator');
    await post('eq-102', 65, 'simulator');
    assert.deepEqual((await snapshot({ cadence: '1', range: '1h' })).chartGaps, []);

    // Downsampling a regular series makes displayed points far apart, but raw data has no gap.
    for (let seconds = 900; seconds > 0; seconds -= 45) await post('eq-003', seconds);
    const dense = await snapshot({ cadence: '1', range: '12h', assetId: 'eq-003' });
    assert(dense.history.some((r, i) => i > 0 && r.recordedAt - dense.history[i - 1].recordedAt > 60000));
    assert.deepEqual(dense.chartGaps, []);
  } finally {
    await api.stop();
    await rm(dir, { recursive: true, force: true });
  }
});

test('snapshot reports the two latest raw samples only if they share asset, unit and source', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-cadence-'));
  const api = await start(dir, 'integrated');
  const now = Date.now();
  const query = { range: '1h', cadence: '1' };
  const snapshot = async (params = query) => (await api.get('/snapshot', params)).json();
  const send = async (secondsAgo, source, extra = {}) => {
    const result = await api.send({
      unitId,
      assetId,
      source,
      recordedAt: new Date(now - secondsAgo * 1000).toISOString(),
      temperatureC: 75,
      vibrationMms: 4,
      ...extra,
    });
    assert.equal(result.status, 201);
  };
  try {
    assert.equal((await snapshot()).observedIntervalMs, null);
    await send(20, 'sensor');
    await send(10, 'sensor', { unitId: 'unit-cp2' });
    await send(10, 'sensor', { assetId: 'eq-003' });
    assert.equal((await snapshot()).observedIntervalMs, null);
    await send(18, 'sensor');
    const pair = await snapshot();
    assert.equal(pair.history.length, 1);
    assert.equal(pair.observedIntervalMs, 2000);
    assert.equal((await snapshot({ range: '12h' })).observedIntervalMs, undefined);
    await send(14, 'simulator');
    assert.equal((await snapshot()).observedIntervalMs, null);
    await send(13, 'simulator');
    assert.equal((await snapshot()).observedIntervalMs, 1000);
  } finally {
    await api.stop();
    await rm(dir, { recursive: true, force: true });
  }
});

test('review finds simultaneous breaches hidden by sampling and pages within one asset and unit', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pulso-review-'));
  const api = await start(dir, 'integrated');
  try {
    const end = Date.now();
    const iso = (offset) => new Date(end + offset).toISOString();
    const query = { until: iso(0), range: '1h' };
    const send = async (offset, temperatureC, vibrationMms, extra = {}) => {
      const sample = {
        unitId,
        assetId,
        recordedAt: iso(offset),
        temperatureC,
        vibrationMms,
        ...extra,
      };
      assert.equal((await api.send(sample)).status, 201);
    };
    const review = async (params) => {
      const result = await api.get('/review', { ...query, ...params });
      assert.equal(result.status, 200);
      return result.json();
    };
    assert.deepEqual((await review()).counts, { all: 0, any: 0, both: 0 });
    await send(-3_600_001, 90, 7);
    await send(-3_600_000, 85, 5.5);
    await send(-1003, 90, 4);
    await send(-1002, 75, 7);
    await send(-1001, 91, 7, { source: 'simulator' });
    await send(-1000, 75, 4);
    await send(-1000, 92, 7, { unitId: 'unit-cp2' });
    await send(-1000, 92, 7, { assetId: 'eq-003' });
    await send(0, 85, 5.5);
    await send(1, 89, 6);

    const both = await review({ filter: 'both' });
    assert.deepEqual(both.counts, { all: 6, any: 3, both: 1 });
    assert.deepEqual(
      both.readings.map((r) => r.recordedAt),
      [end - 1001],
    );
    assert.equal(both.readings[0].source, 'simulator');
    assert.equal(both.nextBefore, null);
    assert.equal((await review({ filter: 'any' })).readings.length, 3);
    assert.equal((await review({ range: '12h' })).counts.both, 2);

    for (let offset = -200; offset < -100; offset++) await send(offset, 90, 7);
    const first = await review({ filter: 'both' });
    assert.equal(first.readings.length, 100);
    assert.equal(first.nextBefore, iso(-200));
    const second = await review({ filter: 'both', before: first.nextBefore });
    assert.deepEqual(second.counts, first.counts);
    assert.deepEqual(second.readings, both.readings);
    assert.equal(second.nextBefore, null);
    for (const bad of [
      { range: '7d' },
      { filter: 'other' },
      { until: 'invalid' },
      { before: iso(2) },
      { unitId: 'unknown' },
      { assetId: 'missing' },
    ]) {
      assert.equal((await api.get('/review', { ...query, ...bad })).status, 400);
    }
  } finally {
    await api.stop();
    await rm(dir, { recursive: true, force: true });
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
