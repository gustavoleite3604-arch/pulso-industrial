import { setTimeout as delay } from 'node:timers/promises';
import catalog from '../src/telemetry/assets.json' with { type: 'json' };

const token = process.env.PULSO_SENSOR_TOKEN;
const unitId = process.env.PULSO_SENSOR_UNIT || 'unit-sp1';
const interval = Number(process.env.PULSO_SENSOR_INTERVAL_MS || 2000);
const endpoint = new URL(
  '/api/telemetry/readings',
  process.env.PULSO_SENSOR_URL || 'http://localhost:4200',
);
const once = process.argv.includes('--once');

if (
  !token ||
  !['unit-sp1', 'unit-cp2', 'unit-rj3'].includes(unitId) ||
  !Number.isInteger(interval) ||
  interval < 500 ||
  interval > 60_000
) {
  console.error(
    'Configure PULSO_SENSOR_TOKEN, uma unidade válida e um intervalo de 500 a 60000 ms.',
  );
  process.exit(1);
}

async function send(sample) {
  const body = JSON.stringify(sample);
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body,
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      if (attempt === 2) throw error;
    }
    if (response?.ok) {
      await response.json();
      return;
    }
    if (response && response.status < 500 && response.status !== 429)
      throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    if (response) await response.body?.cancel();
    if (attempt < 2) await delay(500 * 2 ** attempt);
  }
  throw new Error('A API não aceitou a leitura após três tentativas.');
}

try {
  for (let tick = 0; ; tick++) {
    const recordedAt = new Date().toISOString();
    await Promise.all(
      catalog.map((asset, index) => {
        const wave = Math.sin(tick / 3 + index);
        const stress = asset.id === 'eq-102' && tick % 30 < 12;
        return send({
          unitId,
          assetId: asset.id,
          recordedAt,
          source: 'simulator',
          temperatureC: Number((asset.tempLimit + (stress ? 5 : -7) + wave).toFixed(2)),
          vibrationMms: Number((asset.vibLimit + (stress ? 0.4 : -1) + wave / 4).toFixed(2)),
        });
      }),
    );
    console.log(`${recordedAt} · ${catalog.length} leituras enviadas para ${unitId}`);
    if (once) break;
    await delay(interval);
  }
} catch (error) {
  console.error('Falha no simulador:', error.message);
  process.exitCode = 1;
}
