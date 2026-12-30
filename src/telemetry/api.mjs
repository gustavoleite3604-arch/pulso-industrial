import express from 'express';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import catalog from './assets.json' with { type: 'json' };

const devices = new Map(catalog.map((asset) => [asset.id, asset]));
const units = new Set(['unit-sp1', 'unit-cp2', 'unit-rj3']);
const hour = 3_600_000;
const defaultMaxAgeMs = 60_000;
const hash = (value) => createHash('sha256').update(value).digest();
const isoMillis = (value) =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)
    ? Date.parse(value)
    : NaN;
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

function parseSensorMaxAge(raw) {
  const byUnit = new Map();
  if (raw === undefined) return byUnit;
  const fail = () => {
    throw new Error('PULSO_SENSOR_MAX_AGE_SECONDS inválido. Informe um JSON por unidade e ativo, em segundos inteiros positivos.');
  };
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail();
  }
  if (!isObject(parsed)) fail();
  for (const [unitId, assets] of Object.entries(parsed)) {
    if (!units.has(unitId) || !isObject(assets)) fail();
    const limits = Object.entries(assets).map(([assetId, seconds]) => {
      if (!devices.has(assetId) || !Number.isInteger(seconds) || seconds <= 0 ||
          !Number.isSafeInteger(seconds * 1000)) fail();
      return [assetId, seconds * 1000];
    });
    byUnit.set(unitId, Object.fromEntries(limits));
  }
  return byUnit;
}

export function createTelemetryApi({ mode = 'demo', token, directory, sensorMaxAgeSeconds } = {}) {
  if (mode !== 'demo' && mode !== 'integrated') throw new Error('PULSO_TELEMETRY_MODE inválido.');
  const sensorMaxAges = mode === 'integrated' ? parseSensorMaxAge(sensorMaxAgeSeconds) : new Map();
  const router = express.Router();
  let db;

  function database() {
    if (db) return db;
    const dir = directory || process.env.PULSO_DATA_DIR || '.pulso-data';
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const connection = new DatabaseSync(join(dir, 'telemetry.sqlite'));
    try {
      connection.exec(`
        PRAGMA busy_timeout = 5000;
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS readings (
          unitId TEXT NOT NULL, assetId TEXT NOT NULL, recordedAt INTEGER NOT NULL,
          temperatureC REAL NOT NULL, vibrationMms REAL NOT NULL, source TEXT NOT NULL,
          receivedAt INTEGER,
          PRIMARY KEY (unitId, assetId, recordedAt)
        ) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS alerts (
          id INTEGER PRIMARY KEY, unitId TEXT NOT NULL, assetId TEXT NOT NULL,
          metric TEXT NOT NULL, value REAL NOT NULL, threshold REAL NOT NULL,
          source TEXT NOT NULL, openedAt INTEGER NOT NULL, closedAt INTEGER
        );
        CREATE UNIQUE INDEX IF NOT EXISTS open_alert
          ON alerts(unitId, assetId, metric) WHERE closedAt IS NULL;
        CREATE INDEX IF NOT EXISTS alert_feed ON alerts(unitId, openedAt DESC, id DESC);
      `);
      // Serialize the schema check and migration when multiple processes open an older database.
      connection.exec('BEGIN IMMEDIATE');
      const columns = connection.prepare('PRAGMA table_info(readings)').all();
      if (!columns.some(({ name }) => name === 'receivedAt')) {
        connection.exec('ALTER TABLE readings ADD COLUMN receivedAt INTEGER');
      }
      connection.exec('COMMIT');
    } catch (error) {
      if (connection.isTransaction) connection.exec('ROLLBACK');
      connection.close();
      throw error;
    }
    db = connection;
    return db;
  }

  function latest(unitId, assetId) {
    return database()
      .prepare(
        'SELECT * FROM readings WHERE unitId=? AND assetId=? ORDER BY recordedAt DESC LIMIT 1',
      )
      .get(unitId, assetId);
  }

  function chartGaps(unitId, assetId, history, start, bucket) {
    const sensorAge = sensorMaxAges.get(unitId)?.[assetId] ?? defaultMaxAgeMs;
    const minAge = Math.min(sensorAge, defaultMaxAgeMs);
    // A pair can only contain a gap when its own interval exceeds a possible deadline.
    if (!history.some((row, i) => i > 0 && row.recordedAt - history[i - 1].recordedAt > minAge)) {
      return [];
    }
    // Each bucket is represented by its last reading. Keep the widest qualifying gap
    // ending in each bucket, so the response stays bounded by the chart resolution.
    return database().prepare(`
      WITH adjacent AS (
        SELECT recordedAt, LAG(recordedAt) OVER timeline AS previousAt,
          LAG(source) OVER timeline AS previousSource
        FROM readings WHERE unitId=? AND assetId=? AND recordedAt BETWEEN ? AND ?
        WINDOW timeline AS (ORDER BY recordedAt)
      ), ranked AS (
        SELECT previousAt, recordedAt,
          ROW_NUMBER() OVER (
            PARTITION BY CAST((recordedAt - ?) / ? AS INTEGER)
            ORDER BY recordedAt - previousAt DESC, recordedAt ASC
          ) AS rank
        FROM adjacent
        WHERE recordedAt - previousAt > CASE previousSource WHEN 'simulator' THEN ? ELSE ? END
      )
      SELECT previousAt AS "from", recordedAt AS "to"
      FROM ranked WHERE rank=1 ORDER BY recordedAt
    `).all(unitId, assetId, history[0].recordedAt, history.at(-1).recordedAt,
      start, bucket, defaultMaxAgeMs, sensorAge);
  }

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post(
    '/readings',
    (req, res, next) => {
      if (mode !== 'integrated' || !token)
        return res.status(503).json({ error: 'Ingestão desabilitada.' });
      if (!timingSafeEqual(hash(req.get('authorization') || ''), hash('Bearer ' + token)))
        return res.status(401).json({ error: 'Credencial de sensor inválida.' });
      if (!req.is('application/json'))
        return res.status(415).json({ error: 'Use application/json.' });
      next();
    },
    express.json({ limit: '4kb' }),
    (req, res) => {
      const receivedAt = Date.now();
      const {
        unitId,
        assetId,
        recordedAt,
        temperatureC,
        vibrationMms,
        source = 'sensor',
      } = req.body ?? {};
      const timestamp = isoMillis(recordedAt);
      const asset = devices.get(assetId);
      if (
        !units.has(unitId) ||
        !asset ||
        !inRange(timestamp, 0, receivedAt + 60_000) ||
        !inRange(temperatureC, -50, 500) ||
        !inRange(vibrationMms, 0, 200) ||
        !['sensor', 'simulator'].includes(source)
      ) {
        return res
          .status(400)
          .json({ error: 'Unidade, ativo, data UTC, origem ou leitura inválida.' });
      }

      const connection = database();
      connection.exec('BEGIN IMMEDIATE');
      try {
        const previous = latest(unitId, assetId);
        const existing = connection
          .prepare('SELECT * FROM readings WHERE unitId=? AND assetId=? AND recordedAt=?')
          .get(unitId, assetId, timestamp);
        if (existing) {
          connection.exec('COMMIT');
          if (
            existing.temperatureC !== temperatureC ||
            existing.vibrationMms !== vibrationMms ||
            existing.source !== source
          )
            return res.status(409).json({ error: 'Já existe outra leitura neste instante.' });
          return res.json({ duplicate: true });
        }

        connection
          .prepare(`INSERT INTO readings
            (unitId, assetId, recordedAt, temperatureC, vibrationMms, source, receivedAt)
            VALUES (?,?,?,?,?,?,?)`)
          .run(unitId, assetId, timestamp, temperatureC, vibrationMms, source, receivedAt);

        // Backfill populates history without changing the current alert state.
        if (!previous || timestamp > previous.recordedAt) {
          for (const [metric, value, threshold] of [
            ['temperatureC', temperatureC, asset.tempLimit],
            ['vibrationMms', vibrationMms, asset.vibLimit],
          ]) {
            if (value > threshold) {
              connection
                .prepare(
                  `
              INSERT OR IGNORE INTO alerts (unitId,assetId,metric,value,threshold,source,openedAt)
              VALUES (?,?,?,?,?,?,?)
            `,
                )
                .run(unitId, assetId, metric, value, threshold, source, timestamp);
            } else {
              connection
                .prepare(
                  `
              UPDATE alerts SET closedAt=? WHERE unitId=? AND assetId=? AND metric=? AND closedAt IS NULL
            `,
                )
                .run(timestamp, unitId, assetId, metric);
            }
          }
        }
        connection.exec('COMMIT');
        return res.status(201).json({ duplicate: false });
      } catch (error) {
        if (connection.isTransaction) connection.exec('ROLLBACK');
        throw error;
      }
    },
  );

  router.get('/history', (req, res) => {
    const { unitId, assetId, from, to, limit = '500' } = req.query;
    const now = Date.now();
    const start = from === undefined ? now - 24 * hour : isoMillis(from);
    const end = to === undefined ? now + 60_001 : isoMillis(to);
    const count = Number(limit);
    if (
      !units.has(unitId) ||
      !devices.has(assetId) ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= start ||
      typeof limit !== 'string' ||
      !Number.isInteger(count) ||
      !inRange(count, 1, 1000)
    )
      return res.status(400).json({ error: 'Unidade, ativo, intervalo UTC ou limite inválido.' });

    const readings = database()
      .prepare(
        `
      SELECT * FROM readings WHERE unitId=? AND assetId=? AND recordedAt>=? AND recordedAt<?
      ORDER BY recordedAt ASC LIMIT ?
    `,
      )
      .all(unitId, assetId, start, end, count + 1);
    const hasMore = readings.length > count;
    if (hasMore) readings.pop();
    res.json({
      readings,
      nextFrom: hasMore ? new Date(readings.at(-1).recordedAt + 1).toISOString() : null,
    });
  });

  // Inspect raw samples on demand. The chart only keeps the last point of each bucket.
  router.get('/review', (req, res) => {
    if (mode !== 'integrated') return res.status(503).json({ error: 'Telemetria desabilitada.' });
    const { unitId, assetId, range, until, before, filter = 'all' } = req.query;
    const asset = devices.get(assetId);
    const end = isoMillis(until);
    const start = end - Number.parseInt(range, 10) * hour;
    const cursor = before === undefined ? end + 1 : isoMillis(before);
    if (
      !units.has(unitId) ||
      !asset ||
      !['1h', '12h', '24h'].includes(range) ||
      !['all', 'any', 'both'].includes(filter) ||
      !inRange(end, 0, Date.now() + 60_000) ||
      !inRange(cursor, start, end + 1)
    )
      return res.status(400).json({ error: 'Consulta de leituras inválida.' });

    const db = database();
    const scope = 'unitId=? AND assetId=? AND recordedAt BETWEEN ? AND ?';
    const bounds = [unitId, assetId, start, end];
    const limits = [asset.tempLimit, asset.vibLimit];
    const counts = db
      .prepare(
        `
      SELECT COUNT(*) AS "all", COUNT(*) FILTER (WHERE hot OR vibrating) AS "any",
        COUNT(*) FILTER (WHERE hot AND vibrating) AS "both"
      FROM (SELECT temperatureC > ? AS hot, vibrationMms > ? AS vibrating
            FROM readings WHERE ${scope})
    `,
      )
      .get(...limits, ...bounds);

    const match =
      filter === 'both'
        ? 'AND temperatureC > ? AND vibrationMms > ?'
        : filter === 'any'
          ? 'AND (temperatureC > ? OR vibrationMms > ?)'
          : '';
    const readings = db
      .prepare(
        `
      SELECT * FROM readings WHERE ${scope} AND recordedAt < ? ${match}
      ORDER BY recordedAt DESC LIMIT 101
    `,
      )
      .all(...bounds, cursor, ...(match ? limits : []));
    const more = readings.length > 100;
    if (more) readings.pop();
    res.json({
      counts,
      readings,
      nextBefore: more ? new Date(readings.at(-1).recordedAt).toISOString() : null,
    });
  });

  router.get('/snapshot', (req, res) => {
    const { unitId, assetId, range = '24h' } = req.query;
    if (!units.has(unitId) || !devices.has(assetId) || !['1h', '12h', '24h', '7d', '30d'].includes(range))
      return res.status(400).json({ error: 'Unidade, ativo ou período inválido.' });

    const context = { mode, unitId, assetId, range };
    if (mode === 'demo') return res.json({ ...context, latest: [], history: [], alerts: [] });

    const now = Date.now();
    const span = Number.parseInt(range, 10) * hour * (range.endsWith('d') ? 24 : 1);
    let start = now - span;
    let end = now + 60_000;
    if (req.query.alertId !== undefined) {
      const id = req.query.alertId;
      if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) return res.sendStatus(400);
      const event = database().prepare('SELECT openedAt FROM alerts WHERE id=? AND assetId=? AND unitId=?')
        .get(id, assetId, unitId);
      if (!event) return res.sendStatus(404);
      end = event.openedAt;
      start = end - 30 * 60_000;
    }
    const bucket = Math.ceil((end - start + 1) / 120);
    const history = database()
      .prepare(
        `
      WITH buckets AS (
        SELECT MAX(recordedAt) AS recordedAt FROM readings
        WHERE unitId=? AND assetId=? AND recordedAt BETWEEN ? AND ?
        GROUP BY CAST((recordedAt - ?) / ? AS INTEGER)
      )
      SELECT r.* FROM readings r JOIN buckets USING(recordedAt)
      WHERE r.unitId=? AND r.assetId=? ORDER BY r.recordedAt
    `,
      )
      .all(unitId, assetId, start, end, start, bucket, unitId, assetId);
    const alerts = database()
      .prepare(
        `
      SELECT * FROM alerts WHERE unitId=? ORDER BY (closedAt IS NULL) DESC, openedAt DESC, id DESC LIMIT 100
    `,
      )
      .all(unitId);
    const summary = req.query.analysis === '1' ? database().prepare(`
      SELECT COUNT(*) AS samples, AVG(temperatureC) AS avgTemp, AVG(vibrationMms) AS avgVib,
        MAX(temperatureC) AS peakTemp, MAX(vibrationMms) AS peakVib,
        (SELECT COUNT(*) FROM alerts WHERE unitId=? AND assetId=? AND openedAt BETWEEN ? AND ?) AS alerts
      FROM readings WHERE unitId=? AND assetId=? AND recordedAt BETWEEN ? AND ?
    `).get(unitId, assetId, start, end, unitId, assetId, start, end) : undefined;
    const latestReadings = catalog.map(({ id }) => latest(unitId, id)).filter(Boolean);
    let observedIntervalMs;
    let gaps;
    if (req.query.cadence === '1') {
      if (['1h', '12h', '24h'].includes(range)) {
        gaps = chartGaps(unitId, assetId, history, start, bucket);
      }
      const current = latestReadings.find((reading) => reading.assetId === assetId);
      observedIntervalMs = null;
      if (current) {
        const previous = database()
          .prepare(`SELECT recordedAt, source FROM readings
            WHERE unitId=? AND assetId=? AND recordedAt<?
            ORDER BY recordedAt DESC LIMIT 1`)
          .get(unitId, assetId, current.recordedAt);
        if (previous?.source === current.source) {
          observedIntervalMs = current.recordedAt - previous.recordedAt;
        }
      }
    }
    res.json({
      ...context, summary, sampledAt: now, observedIntervalMs, chartGaps: gaps,
      sensorMaxAgeMsByAsset: sensorMaxAges.get(unitId),
      latest: latestReadings,
      history,
      alerts,
    });
  });

  router.use((_req, res) => res.status(404).json({ error: 'Endpoint inexistente.' }));
  router.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large')
      return res.status(error.status).json({ error: 'JSON inválido ou acima do limite.' });
    console.error('Falha no armazenamento de telemetria:', error);
    return res.status(500).json({ error: 'Armazenamento de telemetria indisponível.' });
  });
  return {
    router,
    close() {
      db?.close();
      db = undefined;
    },
  };
}
