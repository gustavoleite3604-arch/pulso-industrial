import type { SystemPreferences } from './preferences';
import {
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
  resource,
  signal,
} from '@angular/core';
import type { EquipmentAsset, TimeRangeKey } from './dashboard.models';
import {
  fetchReadingReview,
  readingMaxAgeMs,
  type ReadingGap,
  type ReviewFilter,
  type SensorReading,
} from './telemetry-client';
import type { PumpLiveTelemetryInput } from './pump-3d-viewer/pump-3d-viewer.models';
import { Pump3dViewer } from './pump-3d-viewer/pump-3d-viewer';

type Reading = Pick<SensorReading, 'recordedAt' | 'temperatureC' | 'vibrationMms'> & {
  source?: SensorReading['source'];
};
const hour = 3600000;
const timeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
});
const number = (value: number, digits = 1) =>
  Number.isFinite(value) ? value.toFixed(digits).replace('.', ',') : '—';

function duration(ms: number): string {
  if (ms === 0) return '0 s';
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${Math.floor(ms / 1000)} s`;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} min ${Math.floor((ms % 60_000) / 1000)} s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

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
  gaps: readonly ReadingGap[],
) {
  const key = temperature ? 'temperatureC' : 'vibrationMms';
  const fahrenheit = preferences.tempUnit.startsWith('Fahrenheit');
  const kelvin = preferences.tempUnit.startsWith('Kelvin');
  const inches = preferences.vibUnit === 'in/s';
  const unit = temperature ? (fahrenheit ? '°F' : kelvin ? 'K' : '°C') : preferences.vibUnit;
  const format = (value: number, digits = 1) =>
    temperature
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
  const x = (timestamp: number) => Math.min(100, Math.max(0, ((timestamp - start) * 100) / span));
  const points = rows.map((r) => ({
    x: x(r.recordedAt),
    y: y(r[key]),
    time: timeFormat.format(r.recordedAt),
    value: format(r[key]) + ' ' + unit,
  }));
  const segments: (typeof points)[] = [];
  let gapIndex = 0;
  for (const [i, point] of points.entries()) {
    const gap = gaps[gapIndex];
    if (!i || (gap && gap.to <= rows[i].recordedAt)) {
      segments.push([]);
      if (i) gapIndex++;
    }
    segments.at(-1)!.push(point);
  }
  const paths = segments.map((segment) => {
    const first = segment[0];
    const end = segment.at(-1)!;
    let line = `M${first.x} ${first.y}`;
    for (let i = 1; i < segment.length; i++) {
      const previous = segment[i - 1];
      const point = segment[i];
      const mid = (previous.x + point.x) / 2;
      line += ` C${mid} ${previous.y} ${mid} ${point.y} ${point.x} ${point.y}`;
    }
    return { line, area: segment.length > 1 ? `${line} L${end.x} 100 H${first.x} Z` : '' };
  });
  const last = points.at(-1);
  return {
    key,
    label: temperature ? 'Temperatura' : 'Vibração RMS',
    unit,
    format,
    icon: temperature ? 'thermometer' : 'pulse',
    value: format(current),
    limit: format(limit, !fahrenheit && Number.isInteger(limit) ? 0 : 1),
    limitY: y(limit),
    ticks,
    points,
    last,
    line: paths.map((path) => path.line).join(' '),
    area: paths.map((path) => path.area).join(' '),
    isolatedPoints: segments.filter((s) => s.length === 1 && s[0] !== last).map((s) => s[0]),
    gapBands: gaps.map((gap) => ({ from: x(gap.from), to: x(gap.to) })).filter(band => band.to > band.from),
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
  readonly gaps = input<readonly ReadingGap[]>([]);
  readonly latestReading = input<SensorReading>();
  readonly sensorMaxAgeMs = input<number>();
  readonly observedIntervalMs = input<number | null>();
  readonly now = input.required<number>();
  readonly sampleTime = input.required<number>();
  readonly tempLimit = input.required<number>();
  readonly vibLimit = input.required<number>();
  readonly feedback = input.required<string>();
  readonly range = model.required<TimeRangeKey>();
  readonly choose = output<Event>();
  readonly pause = output<void>();
  readonly schedule = output<void>();
  private readonly historyFormat: Intl.DateTimeFormatOptions = {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  };
  protected readonly dateTime = new Intl.DateTimeFormat('pt-BR', this.historyFormat);
  protected readonly sensorTime = new Intl.DateTimeFormat('pt-BR', {
    ...this.historyFormat,
    fractionalSecondDigits: 3,
  });
  protected readonly ranges = [
    { value: '1h', label: 'Última hora' },
    { value: '12h', label: 'Últimas 12 h' },
    { value: '24h', label: 'Últimas 24 h' },
  ];
  protected readonly modelId = computed(() => this.asset().modelId ?? this.asset().id);
  protected readonly collection = computed(() => {
    if (this.demo()) return null;
    const reading = this.latestReading();
    const difference = reading ? this.now() - reading.recordedAt : 0;
    const interval = this.observedIntervalMs();
    const configured = this.sensorMaxAgeMs();
    const maxAge = readingMaxAgeMs(configured, reading?.source);
    let policy = 'Padrão do protótipo';
    if (reading?.source === 'simulator') policy = 'Padrão do simulador';
    else if (configured !== undefined) policy = 'Configurado para este sensor';
    const date = reading ? new Date(reading.recordedAt) : null;
    const received = reading?.receivedAt == null ? null : new Date(reading.receivedAt);
    let delivery = reading ? 'Horário de recebimento indisponível' : '';
    if (reading && received) {
      const elapsed = received.getTime() - reading.recordedAt;
      delivery = elapsed < 0 ? 'Coleta à frente do recebimento' : `${duration(elapsed)} após a coleta`;
    }
    return {
      clock: date?.toISOString(),
      time: date ? this.dateTime.format(date) : '—',
      receivedClock: received?.toISOString(),
      receivedTime: received ? this.dateTime.format(received) : '',
      delivery,
      source: reading?.source === 'simulator' ? 'Simulador externo' : reading ? 'Sensor' : '—',
      age: reading
        ? difference < 0
          ? `${duration(-difference)} à frente`
          : `Há ${duration(Math.floor(difference / 1000) * 1000)}`
        : '',
      interval: interval == null ? '—' : duration(interval),
      maxAge: duration(maxAge),
      policy,
      note: this.unavailable()
        ? 'Consulta indisponível'
        : !reading
          ? 'Aguardando leituras'
          : difference < 0
            ? 'Horário adiantado'
            : difference > maxAge
              ? 'Leitura desatualizada'
              : '',
    };
  });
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
  protected readonly filters = [
    { key: 'all', label: 'Todas', description: 'Todas as leituras' },
    {
      key: 'any',
      label: 'Acima do limite',
      description: 'Temperatura ou vibração acima do limite, incluindo ambas',
    },
    {
      key: 'both',
      label: 'Ambos acima',
      description: 'Temperatura e vibração acima dos limites na mesma leitura',
    },
  ] as const;
  protected readonly filter = signal<ReviewFilter>('all');
  protected readonly cursors = signal<string[]>([]);
  protected readonly reviewTime = signal<number | null>(null);
  private readonly demoReview = signal<Reading[]>([]);

  protected openReview(dialog: HTMLDialogElement): void {
    this.selectFilter('all');
    // Keep a fixed interval while the operator compares filters and pages.
    this.reviewTime.set(this.sampleTime());
    this.demoReview.set(
      this.demo()
        ? this.rows()
            .filter((row) => row.recordedAt >= this.start())
            .reverse()
        : [],
    );
    dialog.showModal();
  }

  protected selectFilter(filter: ReviewFilter): void {
    this.filter.set(filter);
    this.cursors.set([]);
  }

  protected changePage(before: string | null): void {
    this.cursors.update((pages) => (before ? [...pages, before] : pages.slice(0, -1)));
  }

  // Live snapshots replace the asset object even when the requested interval is unchanged.
  private readonly reviewQuery = computed(() => {
    const end = this.reviewTime();
    if (end === null || this.demo()) return undefined;
    const query = new URLSearchParams({
      unitId: this.unitId(),
      assetId: this.asset().id,
      range: this.range(),
      until: new Date(end).toISOString(),
      filter: this.filter(),
    });
    const before = this.cursors().at(-1);
    if (before) query.set('before', before);
    return query.toString();
  });
  protected readonly reviewRequest = resource({
    params: this.reviewQuery,
    loader: ({ params, abortSignal }) => fetchReadingReview(params, abortSignal),
  });

  protected readonly review = computed(() => {
    if (!this.demo()) return this.reviewRequest.hasValue() ? this.reviewRequest.value() : null;
    const all = this.demoReview();
    const any = all.filter(
      (r) => r.temperatureC > this.tempLimit() || r.vibrationMms > this.vibLimit(),
    );
    const both = any.filter(
      (r) => r.temperatureC > this.tempLimit() && r.vibrationMms > this.vibLimit(),
    );
    return {
      counts: { all: all.length, any: any.length, both: both.length },
      readings: { all, any, both }[this.filter()],
      nextBefore: null,
    };
  });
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
      this.asset().temperature, this.preferences(), this.demo() ? [] : this.gaps(),
    ),
    chartView(
      this.rows(),
      this.start(),
      this.span(),
      false,
      this.vibLimit(),
      this.asset().vibration, this.preferences(), this.demo() ? [] : this.gaps(),
    ),
  ]);
  protected readonly hover = signal<{ key: string; x: number } | null>(null);
  protected readonly hoveredPoint = computed(() => {
    const hover = this.hover();
    const chart = this.charts().find((chart) => chart.key === hover?.key);
    if (!hover || !chart?.points.length) return null;
    if (chart.gapBands.some(band => hover.x > band.from && hover.x < band.to)) return null;
    const points = chart.points;
    return points.reduce((a, b) => (Math.abs(a.x - hover.x) < Math.abs(b.x - hover.x) ? a : b));
  });
  protected hoverChart(event: PointerEvent, key: string): void {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.hover.set({ key, x: (100 * (event.clientX - bounds.left)) / bounds.width });
  }
}
