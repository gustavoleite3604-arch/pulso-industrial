import type { SystemPreferences } from './preferences';
import { Component, computed, input, linkedSignal, model, output, signal } from '@angular/core';
import type { EquipmentAsset, TimeRangeKey } from './dashboard.models';
import type { SensorReading } from './telemetry-client';
import type { PumpLiveTelemetryInput } from './pump-3d-viewer/pump-3d-viewer.models';
import { Pump3dViewer } from './pump-3d-viewer/pump-3d-viewer';

type Reading = Pick<SensorReading, 'recordedAt' | 'temperatureC' | 'vibrationMms'>;
const hour = 3600000;
const timeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
});
const number = (value: number, digits = 1) =>
  Number.isFinite(value) ? value.toFixed(digits).replace('.', ',') : '—';

// A simulated warm-up followed by the actual demonstration samples, one per minute.
function demoSeries(end: Reading, hot: boolean): Reading[] {
  const series: Reading[] = [];
  for (let minutes = 1440; minutes > 0; minutes -= minutes > 60 ? 30 : 1) {
    const elapsed = Math.min(1, minutes / 60);
    const wave = Math.sin(minutes * 1.87) + Math.sin(minutes * 0.53) * 0.8;
    series.push({
      recordedAt: end.recordedAt - minutes * 60000,
      temperatureC: end.temperatureC - (hot ? 24 : 7) * elapsed + wave * 0.8,
      vibrationMms: end.vibrationMms * (1 - (hot ? 0.51 : 0.2) * elapsed) + wave * 0.075,
    });
  }
  return [...series, end];
}

function chartView(
  rows: readonly Reading[],
  start: number,
  span: number,
  temperature: boolean,
  limit: number,
  current: number,
  preferences: SystemPreferences,
) {
  const key = temperature ? 'temperatureC' : 'vibrationMms';
  const fahrenheit = preferences.tempUnit.startsWith('Fahrenheit');
  const kelvin = preferences.tempUnit.startsWith('Kelvin');
  const inches = preferences.vibUnit === 'in/s';
  const unit = temperature ? (fahrenheit ? '°F' : kelvin ? 'K' : '°C') : preferences.vibUnit;
  const format = (value:number, digits = 1) => temperature
    ? number(fahrenheit ? value * 1.8 + 32 : kelvin ? value + 273.15 : value, kelvin ? 2 : digits)
    : number(inches ? value / 25.4 : value, inches ? 3 : digits);
  const values = rows.map((r) => r[key]);
  const low = Math.min(limit, ...values);
  const high = Math.max(limit, ...values);
  const increment = temperature ? 5 : 0.5;
  const step = Math.max(1, Math.ceil((high - low) / (7 * increment))) * increment;
  const min = Math.max(temperature ? -Infinity : 0, Math.round((low + high) / 2 / step - 4) * step);
  const y = (value: number) => 100 - ((value - min) * 100) / (8 * step);
  const ticks = Array.from({ length: 9 }, (_, i) =>
    format(min + (8 - i) * step, temperature ? 0 : 1),
  );
  const points = rows.map((r) => ({
    x: Math.min(100, Math.max(0, ((r.recordedAt - start) * 100) / span)),
    y: y(r[key]),
    time: timeFormat.format(r.recordedAt),
    value: format(r[key]) + ' ' + unit,
  }));
  let line = '';
  points.forEach((p, i) => {
    if (!i) {
      line = 'M' + p.x + ' ' + p.y;
      return;
    }
    const prev = points[i - 1];
    const mid = (prev.x + p.x) / 2;
    line += ' C' + mid + ' ' + prev.y + ' ' + mid + ' ' + p.y + ' ' + p.x + ' ' + p.y;
  });
  const last = points.at(-1);
  return {
    key,
    label: temperature ? 'Temperatura' : 'Vibração RMS',
    unit,
    icon: temperature ? 'thermometer' : 'pulse',
    value: format(current),
    limit: format(limit, !fahrenheit && Number.isInteger(limit) ? 0 : 1),
    limitY: y(limit),
    ticks,
    points,
    last,
    line,
    area: last ? line + ' L' + last.x + ' 100 H' + points[0].x + ' Z' : '',
  };
}

@Component({
  selector: 'app-monitoring',
  imports: [Pump3dViewer],
  templateUrl: './monitoring.html',
  styleUrl: './monitoring.css',
})
export class Monitoring {
  readonly preferences = input.required<SystemPreferences>();
  readonly asset = input.required<EquipmentAsset>();
  readonly fleet = input.required<readonly EquipmentAsset[]>();
  readonly unitId = input.required<string>();
  readonly telemetry = input.required<PumpLiveTelemetryInput>();
  readonly demo = input.required<boolean>();
  readonly live = input.required<boolean>();
  readonly unavailable = input.required<boolean>();
  readonly history = input.required<readonly SensorReading[]>();
  readonly sampleTime = input.required<number>();
  readonly tempLimit = input.required<number>();
  readonly vibLimit = input.required<number>();
  readonly feedback = input.required<string>();
  readonly range = model.required<TimeRangeKey>();
  readonly choose = output<Event>();
  readonly pause = output<void>();
  readonly schedule = output<void>();
  protected readonly format = number;
  protected readonly dateTime = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  protected readonly ranges = [
    { value: '1h', label: 'Última hora' },
    { value: '12h', label: 'Últimas 12 h' },
    { value: '24h', label: 'Últimas 24 h' },
  ];
  protected readonly modelId = computed(() => this.asset().modelId ?? this.asset().id);
  protected readonly pump = computed(() => ['eq-102', 'eq-003', 'eq-008'].includes(this.modelId()));
  protected readonly offline = computed(
    () => this.unavailable() || this.asset().health === 'offline',
  );
  protected readonly alert = computed(() => {
    const a = this.asset();
    if (this.offline())
      return {
        label: 'Offline',
        title: this.unavailable() ? 'API de telemetria indisponível' : 'Equipamento sem sinal',
        detail: 'Aguardando novas leituras',
        icon: 'clock-ring',
        tone: 'offline',
      };
    const hot = a.temperature > this.tempLimit();
    const vibration = a.vibration > this.vibLimit();
    if (hot && vibration) {
      return {
        label: 'Com anomalia',
        title: 'Temperatura e vibração acima dos limites',
        detail:
          '+' +
          number(a.temperature - this.tempLimit()) +
          ' °C · +' +
          number(a.vibration - this.vibLimit(), 2) +
          ' mm/s',
        icon: 'alert-triangle',
        tone: 'warning',
      };
    }
    if (hot || vibration) {
      const limit = hot ? this.tempLimit() : this.vibLimit();
      const value = hot ? a.temperature : a.vibration;
      const unit = hot ? ' °C' : ' mm/s';
      const name = hot
        ? this.modelId() === 'eq-102' && this.demo()
          ? 'Temperatura do mancal'
          : 'Temperatura'
        : 'Vibração RMS';
      return {
        label: 'Com anomalia',
        title: name + ' acima do limite',
        detail:
          number(value) +
          unit +
          ' · ' +
          number(value - limit) +
          unit +
          ' acima do limite configurado',
        icon: 'alert-triangle',
        tone: 'warning',
      };
    }
    if (a.health === 'maintenance')
      return {
        label: 'Em manutenção',
        title: 'Equipamento em manutenção',
        detail: a.sector,
        icon: 'wrench',
        tone: 'offline',
      };
    return {
      label: 'Operacional',
      title: 'Operação normal',
      detail: 'Temperatura e vibração dentro dos limites',
      icon: 'check-ring',
      tone: 'normal',
    };
  });
  protected readonly twinTelemetry = computed(() => ({
    ...this.telemetry(),
    isAnomaly: this.alert().tone === 'warning',
  }));
  protected readonly stats = computed(() => {
    const t = this.telemetry();
    const metric = (icon: string, label: string, value: string, unit: string) => ({
      icon,
      label,
      value: this.demo() ? value + ' ' + unit : '—',
    });
    const pressure = this.preferences().pressureUnit;
    const factor = {bar:1,psi:14.5038,kPa:100,MPa:0.1}[pressure];
    const rotation = metric('rotation', 'Rotação', t.rpm.toLocaleString('pt-BR'), 'rpm');
    return this.pump()
      ? [
          rotation,
          metric('flow', 'Vazão', number(t.flowRateM3h), 'm³/h'),
          metric('gauge', 'Pressão', number(t.headPressureBar * factor, pressure === 'MPa' ? 2 : 1), pressure),
        ]
      : [
          rotation,
          metric('bolt', 'Potência', number(t.powerKw), 'kW'),
          metric('gauge', 'Eficiência', number(t.efficiencyPct), '%'),
        ];
  });
  private readonly demoHistory = linkedSignal({
    source: () => ({
      demo: this.demo(),
      asset: this.asset(),
      unit: this.unitId(),
      time: this.sampleTime(),
    }),
    computation: (source, previous): Reading[] => {
      if (!source.demo) return [];
      const a = source.asset;
      const end = {
        recordedAt: source.time,
        temperatureC: a.temperature,
        vibrationMms: a.vibration,
      };
      if (
        !previous?.source.demo ||
        previous.source.asset.id !== a.id ||
        previous.source.unit !== source.unit
      )
        return demoSeries(end, a.health === 'anomaly');
      const rows = previous.value;
      const previousBucket = Math.floor(rows[rows.length - 1].recordedAt / 60000);
      const next = previousBucket === Math.floor(source.time / 60000) ? rows.slice(0, -1) : rows;
      return [...next.filter((row) => row.recordedAt >= source.time - 24 * hour - 60000), end];
    },
  });
  private readonly span = computed(() => parseInt(this.range(), 10) * hour);
  private readonly start = computed(() => this.sampleTime() - this.span());
  protected readonly rows = computed(() =>
    this.demo()
      ? this.demoHistory().filter((row) => row.recordedAt > this.start() - 60000)
      : this.history(),
  );
  protected readonly historyRows = computed(() => [...this.rows()].reverse());
  protected readonly timeLabels = computed(() =>
    Array.from({ length: 5 }, (_, i) => timeFormat.format(this.start() + (this.span() * i) / 4)),
  );
  protected readonly charts = computed(() => [
    chartView(
      this.rows(),
      this.start(),
      this.span(),
      true,
      this.tempLimit(),
      this.asset().temperature, this.preferences(),
    ),
    chartView(
      this.rows(),
      this.start(),
      this.span(),
      false,
      this.vibLimit(),
      this.asset().vibration, this.preferences(),
    ),
  ]);
  protected readonly hover = signal<{ key: string; x: number } | null>(null);
  protected readonly hoveredPoint = computed(() => {
    const hover = this.hover();
    const points = this.charts().find((chart) => chart.key === hover?.key)?.points;
    if (!hover || !points?.length) return null;
    return points.reduce((a, b) => (Math.abs(a.x - hover.x) < Math.abs(b.x - hover.x) ? a : b));
  });
  protected hoverChart(event: PointerEvent, key: string): void {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.hover.set({ key, x: (100 * (event.clientX - bounds.left)) / bounds.width });
  }
}
