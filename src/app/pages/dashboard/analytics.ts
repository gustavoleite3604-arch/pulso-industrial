import { model, Component, computed, input, output, signal } from '@angular/core';
import type { AlertItem, EquipmentAsset } from './dashboard.models';
import type { AnalysisSummary, SensorReading } from './telemetry-client';

export type AnalyticsPeriodKey = '7d' | '30d' | '24h';

interface SeriesSample {
  readonly timestamp: number;
  readonly label: string;
  readonly current: number;
  readonly previous: number | null;
}

interface TrendPointView {
  readonly x: number;
  readonly y: number;
  readonly prevY: number | null;
  readonly label: string;
  readonly currentFormatted: string;
  readonly previousFormatted: string | null;
}

interface TrendChartView {
  readonly key: 'temp' | 'vib';
  readonly pillTitle: string;
  readonly axisLabel: string;
  readonly unit: string;
  readonly tone: 'orange' | 'blue';
  readonly gradientId: string;
  readonly ticks: readonly string[];
  readonly points: readonly TrendPointView[];
  readonly currentLine: string;
  readonly currentArea: string;
  readonly previousLine: string;
  readonly lastPoint: TrendPointView | null;
  readonly calloutText: string;
}

const dayMs = 86_400_000;
const hourMs = 3_600_000;

const shortDateFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: 'short',
});

const shortTimeFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
});

function formatPtNumber(value: number, digits = 1): string {
  return Number.isFinite(value) ? value.toFixed(digits).replace('.', ',') : '—';
}

function formatDayMonth(ms: number): string {
  const parts = shortDateFmt.formatToParts(new Date(ms));
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = (parts.find((p) => p.type === 'month')?.value ?? '').replace('.', '').toLowerCase();
  return `${day} ${month}`.trim();
}

function buildSmoothSvgPath(coords: readonly { x: number; y: number }[]): string {
  if (!coords.length) return '';
  let d = `M${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(2);
    d += ` C${midX} ${prev.y.toFixed(2)} ${midX} ${curr.y.toFixed(2)} ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
  }
  return d;
}

// Baseline 43-sample curves (7 days * 6 samples/day + final reading) reproducing the reference trend shape
const ANOMALY_TEMP_CURVE_7D: readonly number[] = [
  69.6, 71.1, 71.5, 72.4, 71.2, 70.9, 72.8, 74.6, 76.5, 76.1, 77.2, 78.9, 78.4, 77.1, 77.6, 79.5,
  80.1, 81.9, 83.4, 82.8, 81.0, 80.3, 78.2, 76.9, 78.5, 77.9, 76.6, 76.5, 75.2, 76.8, 79.8, 80.7,
  80.6, 83.1, 84.0, 82.5, 83.6, 86.2, 86.9, 87.3, 88.4, 90.4, 91.2,
];

const ANOMALY_PREV_TEMP_7D: readonly number[] = [
  68.8, 69.0, 68.7, 69.4, 69.8, 69.1, 69.6, 70.4, 70.9, 71.4, 71.2, 71.9, 71.3, 71.6, 72.0, 71.8,
  72.6, 72.4, 71.7, 72.0, 72.4, 72.1, 72.3, 72.5, 71.9, 71.6, 72.0, 71.8, 72.4, 72.2, 73.1, 73.8,
  74.1, 73.4, 73.3, 73.9, 73.7, 74.5, 74.2, 73.8, 73.7, 73.9, 73.8,
];

const ANOMALY_VIB_CURVE_7D: readonly number[] = [
  2.82, 3.12, 3.18, 3.01, 3.08, 3.23, 3.16, 3.34, 3.63, 3.59, 3.68, 3.92, 4.05, 4.24, 4.11, 3.86,
  3.91, 3.72, 3.56, 3.69, 3.58, 3.41, 3.56, 3.58, 3.74, 3.91, 3.82, 3.69, 3.85, 4.16, 4.23, 4.46,
  4.68, 4.54, 4.28, 4.49, 4.48, 4.61, 4.79, 4.77, 4.88, 5.21, 5.1,
];

const ANOMALY_PREV_VIB_7D: readonly number[] = [
  2.8, 2.82, 2.81, 2.86, 2.89, 2.88, 2.93, 2.95, 2.99, 3.01, 2.98, 3.03, 3.0, 3.02, 3.09, 3.08,
  3.12, 3.15, 3.11, 3.08, 3.12, 3.09, 3.13, 3.15, 3.14, 3.17, 3.16, 3.19, 3.21, 3.26, 3.28, 3.24,
  3.26, 3.23, 3.2, 3.21, 3.23, 3.25, 3.24, 3.26, 3.26, 3.27, 3.27,
];

function hashSeed(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

@Component({
  selector: 'app-analytics',
  imports: [],
  templateUrl: './analytics.html',
  styleUrl: './analytics.css',
})
export class Analytics {
  readonly canExport = input(true);
  readonly asset = input.required<EquipmentAsset>();
  readonly fleet = input.required<readonly EquipmentAsset[]>();
  readonly alerts = input.required<readonly AlertItem[]>();
  readonly demo = input.required<boolean>();
  readonly unavailable = input.required<boolean>();
  readonly history = input.required<readonly SensorReading[]>();
  readonly sampleTime = input.required<number>();
  readonly tempLimit = input.required<number>();
  readonly vibLimit = input.required<number>();

  readonly choose = output<Event>();
  readonly openMonitoring = output<void>();

  readonly period = model<AnalyticsPeriodKey>('7d');
  readonly summary = input<AnalysisSummary>();
  protected readonly hover = signal<{ key: 'temp' | 'vib'; x: number } | null>(null);

  protected readonly periods: readonly { value: AnalyticsPeriodKey; label: string }[] = [
    { value: '7d', label: 'Últimos 7 dias' },
    { value: '30d', label: 'Últimos 30 dias' },
    { value: '24h', label: 'Últimas 24 horas' },
  ];

  protected readonly previousPeriodLabel = computed<string>(() => {
    switch (this.period()) {
      case '7d':
        return 'Semana anterior';
      case '30d':
        return 'Mês anterior';
      case '24h':
        return 'Dia anterior';
    }
  });

  protected readonly xLabels = computed<readonly string[]>(() => {
    const end = this.sampleTime();
    const p = this.period();
    if (p === '24h') {
      const start = end - 24 * hourMs;
      return Array.from({ length: 7 }, (_, i) => shortTimeFmt.format(start + (i * 24 * hourMs) / 6));
    }
    const spanDays = p === '30d' ? 30 : 7;
    return Array.from({ length: 7 }, (_, i) => {
      const offsetDays = spanDays - (i * spanDays) / 6;
      return formatDayMonth(end - offsetDays * dayMs);
    });
  });

  private readonly generatedSeries = computed<{
    temp: readonly SeriesSample[];
    vib: readonly SeriesSample[];
  }>(() => {
    const a = this.asset();
    const endMs = this.sampleTime();
    const p = this.period();

    if (!this.demo()) {
      const rows = this.history();
      if (!rows.length) {
        return { temp: [], vib: [] };
      }
      return {
        temp: rows.map((r) => ({
          timestamp: r.recordedAt,
          label: p === '24h' ? shortTimeFmt.format(r.recordedAt) : formatDayMonth(r.recordedAt),
          current: r.temperatureC,
          previous: null,
        })),
        vib: rows.map((r) => ({
          timestamp: r.recordedAt,
          label: p === '24h' ? shortTimeFmt.format(r.recordedAt) : formatDayMonth(r.recordedAt),
          current: r.vibrationMms,
          previous: null,
        })),
      };
    }

    const spanMs = p === '24h' ? 24 * hourMs : p === '30d' ? 30 * dayMs : 7 * dayMs;
    const startMs = endMs - spanMs;
    const count = ANOMALY_TEMP_CURVE_7D.length;

    // Exact signature curve for Motobomba #102 anomaly state
    const isPrimaryPumpAnomaly = (a.modelId ?? a.id) === 'eq-102' && a.health === 'anomaly';
    if (isPrimaryPumpAnomaly && p === '7d') {
      const tempOffset = Number.isFinite(a.temperature) ? a.temperature - 91.4 : 0;
      const vibOffset = Number.isFinite(a.vibration) ? (a.vibration - 4.8) * 0.35 : 0;
      return {
        temp: ANOMALY_TEMP_CURVE_7D.map((v, idx) => {
          const ts = startMs + (idx / (count - 1)) * spanMs;
          const weight = idx / (count - 1);
          return {
            timestamp: ts,
            label: formatDayMonth(ts),
            current: v + tempOffset * weight * 0.5,
            previous: ANOMALY_PREV_TEMP_7D[idx],
          };
        }),
        vib: ANOMALY_VIB_CURVE_7D.map((v, idx) => {
          const ts = startMs + (idx / (count - 1)) * spanMs;
          const weight = idx / (count - 1);
          return {
            timestamp: ts,
            label: formatDayMonth(ts),
            current: Math.max(1.2, v + vibOffset * weight),
            previous: ANOMALY_PREV_VIB_7D[idx],
          };
        }),
      };
    }

    // Deterministic curves for all other equipment & time ranges
    const seed = hashSeed(a.id + p);
    const targetTemp = Number.isFinite(a.temperature) ? a.temperature : 77.5;
    const targetVib = Number.isFinite(a.vibration) ? a.vibration : 4.2;
    const rising = a.health === 'anomaly';
    const tempDrift = rising ? 13.5 : p === '30d' ? 3.2 : 1.8;
    const vibDrift = rising ? 1.75 : p === '30d' ? 0.42 : 0.24;

    const temp: SeriesSample[] = [];
    const vib: SeriesSample[] = [];

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const ts = startMs + t * spanMs;
      const label = p === '24h' ? shortTimeFmt.format(ts) : formatDayMonth(ts);
      const wave1 = Math.sin(i * 0.62 + (seed % 7)) * 1.35 + Math.cos(i * 0.27 + (seed % 5)) * 0.9;
      const wave2 = Math.sin(i * 0.58 + (seed % 11)) * 0.16 + Math.cos(i * 0.31) * 0.1;

      const currTemp =
        i === count - 1
          ? targetTemp
          : targetTemp - tempDrift * (1 - Math.pow(t, 1.25)) + wave1;
      const prevTemp = targetTemp - (rising ? 15.2 : 2.1) + Math.sin(i * 0.45 + seed) * 0.75;

      const currVib =
        i === count - 1
          ? targetVib
          : Math.max(1.1, targetVib - vibDrift * (1 - Math.pow(t, 1.2)) + wave2);
      const prevVib = Math.max(
        1.0,
        targetVib - (rising ? 1.55 : 0.22) + Math.cos(i * 0.4 + seed) * 0.08,
      );

      temp.push({ timestamp: ts, label, current: currTemp, previous: prevTemp });
      vib.push({ timestamp: ts, label, current: currVib, previous: prevVib });
    }

    return { temp, vib };
  });

  protected readonly charts = computed<readonly TrendChartView[]>(() => {
    const { temp, vib } = this.generatedSeries();
    return [
      this.buildChart('temp', temp, 60, 100, 5, 0),
      this.buildChart('vib', vib, 2.0, 6.0, 0.5, 1),
    ];
  });

  private buildChart(
    key: 'temp' | 'vib',
    samples: readonly SeriesSample[],
    defaultMin: number,
    defaultMax: number,
    step: number,
    tickDigits: number,
  ): TrendChartView {
    const isTemp = key === 'temp';
    const unit = isTemp ? '°C' : 'mm/s';
    const pillTitle = isTemp ? 'Temperatura (°C)' : 'Vibração RMS (mm/s)';

    if (!samples.length) {
      const ticks = Array.from({ length: 9 }, (_, i) =>
        formatPtNumber(defaultMax - i * step, tickDigits),
      );
      return {
        key,
        pillTitle,
        axisLabel: pillTitle,
        unit,
        tone: isTemp ? 'orange' : 'blue',
        gradientId: isTemp ? 'analyticsTempFill' : 'analyticsVibFill',
        ticks,
        points: [],
        currentLine: '',
        currentArea: '',
        previousLine: '',
        lastPoint: null,
        calloutText: '—',
      };
    }

    const allVals = samples.flatMap((s) =>
      s.previous !== null ? [s.current, s.previous] : [s.current],
    );
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);

    let yMin = defaultMin;
    let yMax = defaultMax;
    let yStep = step;
    if (rawMin < defaultMin || rawMax > defaultMax) {
      yMin = Math.floor(rawMin / step) * step;
      yStep = Math.max(step, Math.ceil((rawMax - yMin) / (8 * step)) * step);
      yMax = yMin + 8 * yStep;
    }

    const span = yMax - yMin || 1;
    const toY = (val: number) => Math.max(0, Math.min(100, 100 - ((val - yMin) * 100) / span));
    const ticks = Array.from({ length: 9 }, (_, i) =>
      formatPtNumber(yMax - i * yStep, tickDigits),
    );

    const totalTs = (this.period() === '30d' ? 30 : this.period() === '7d' ? 7 : 1) * dayMs;
    const startTs = this.sampleTime() - totalTs;

    const points: TrendPointView[] = samples.map((s) => {
      const x = Math.min(100, Math.max(0, ((s.timestamp - startTs) * 100) / totalTs));
      return {
        x,
        y: toY(s.current),
        prevY: s.previous !== null ? toY(s.previous) : null,
        label: s.label,
        currentFormatted: `${formatPtNumber(s.current)} ${unit}`,
        previousFormatted: s.previous !== null ? `${formatPtNumber(s.previous)} ${unit}` : null,
      };
    });

    const currentLine = buildSmoothSvgPath(points);
    const lastPoint = points[points.length - 1] ?? null;
    const currentArea =
      lastPoint && points.length > 1
        ? `${currentLine} L${lastPoint.x.toFixed(2)} 100 L${points[0].x.toFixed(2)} 100 Z`
        : '';

    const prevCoords = points
      .filter((pt): pt is TrendPointView & { prevY: number } => pt.prevY !== null)
      .map((pt) => ({ x: pt.x, y: pt.prevY }));
    const previousLine = buildSmoothSvgPath(prevCoords);

    return {
      key,
      pillTitle,
      axisLabel: pillTitle,
      unit,
      tone: isTemp ? 'orange' : 'blue',
      gradientId: isTemp ? 'analyticsTempFill' : 'analyticsVibFill',
      ticks,
      points,
      currentLine,
      currentArea,
      previousLine,
      lastPoint,
      calloutText: lastPoint ? lastPoint.currentFormatted : '—',
    };
  }

  protected readonly kpiSummary = computed(() => {
    const a = this.asset();
    const { temp, vib } = this.generatedSeries();
    const assetAlerts = this.alerts().filter((al) => al.equipmentId === a.id);

    if (!this.demo() && !temp.length) {
      return {
        avgTemp: '—',
        tempDelta: '',
        avgVib: '—',
        vibDelta: '',
        availability: '—',
        availDelta: '',
        alertsCount: String(assetAlerts.length),
        alertsDelta: '',
      };
    }

    const isPrimary7d =
      this.demo() &&
      (a.modelId ?? a.id) === 'eq-102' &&
      a.health === 'anomaly' &&
      this.period() === '7d';

    if (isPrimary7d) {
      return {
        avgTemp: '78,4 °C',
        tempDelta: '↑ 6,2 °C',
        avgVib: '4,2 mm/s',
        vibDelta: '↑ 0,8 mm/s',
        availability: '99,3%',
        availDelta: '↑ 0,2 p.p.',
        alertsCount: String(Math.max(4, assetAlerts.length)),
        alertsDelta: '↑ 2',
      };
    }

    const avgT = this.summary()?.avgTemp ?? temp.reduce((sum, s) => sum + s.current, 0) / Math.max(1, temp.length);
    const prevAvgT = temp[0]?.previous !== null
      ? temp.reduce((sum, s) => sum + (s.previous ?? s.current), 0) / Math.max(1, temp.length)
      : null;
    const diffT = prevAvgT !== null ? avgT - prevAvgT : 0;

    const avgV = this.summary()?.avgVib ?? vib.reduce((sum, s) => sum + s.current, 0) / Math.max(1, vib.length);
    const prevAvgV = vib[0]?.previous !== null
      ? vib.reduce((sum, s) => sum + (s.previous ?? s.current), 0) / Math.max(1, vib.length)
      : null;
    const diffV = prevAvgV !== null ? avgV - prevAvgV : 0;

    const uptime = this.demo() ? Math.min(99.9, Math.max(94.0, a.uptimePct)) : NaN;
    const count = this.demo()
      ? Math.max(assetAlerts.length, a.health === 'anomaly' ? 3 : 0)
      : this.summary()?.alerts ?? assetAlerts.length;

    return {
      avgTemp: `${formatPtNumber(avgT)} °C`,
      tempDelta:
        prevAvgT !== null
          ? `${diffT >= 0 ? '↑' : '↓'} ${formatPtNumber(Math.abs(diffT))} °C`
          : '',
      avgVib: `${formatPtNumber(avgV)} mm/s`,
      vibDelta:
        prevAvgV !== null
          ? `${diffV >= 0 ? '↑' : '↓'} ${formatPtNumber(Math.abs(diffV))} mm/s`
          : '',
      availability: Number.isFinite(uptime) ? `${formatPtNumber(uptime)}%` : '—',
      availDelta: this.demo() ? '↑ 0,2 p.p.' : '',
      alertsCount: String(count),
      alertsDelta: this.demo() ? (count > 0 ? `↑ ${Math.max(1, Math.ceil(count / 2))}` : '0') : '',
    };
  });

  protected readonly insight = computed(() => {
    const a = this.asset();
    const { temp, vib } = this.generatedSeries();

    if (!this.demo() && !temp.length) {
      return {
        tone: 'neutral' as const,
        badgeIcon: 'clock-ring',
        badgeText: this.unavailable() ? 'Indisponível' : 'Sem histórico',
        title: this.unavailable() ? 'API de telemetria indisponível' : 'Aguardando leituras',
        description: this.unavailable()
          ? 'Não foi possível consultar o histórico da unidade.'
          : 'Ainda não há amostras suficientes no período selecionado para análise de tendência.',
        maxTemp: '—',
        maxVib: '—',
        nextAction: 'Verificar conectividade do coletor na aba Integrações.',
      };
    }

    const peakT = this.summary()?.peakTemp ?? Math.max(...temp.map((s) => s.current));
    const peakV = this.summary()?.peakVib ?? Math.max(...vib.map((s) => s.current));
    const maxTemp = `${formatPtNumber(peakT)} °C`;
    const maxVib = `${formatPtNumber(peakV)} mm/s`;

    const isPrimaryPump = (a.modelId ?? a.id) === 'eq-102';
    const hot = peakT > this.tempLimit() || a.health === 'anomaly';
    const vibHigh = peakV > this.vibLimit();

    if (hot) {
      return {
        tone: 'attention' as const,
        badgeIcon: 'alert-triangle',
        badgeText: 'Atenção',
        title: isPrimaryPump ? 'Aquecimento do mancal' : 'Elevação térmica detectada',
        description:
          isPrimaryPump
            ? 'Temperatura e vibração subiram juntas nos últimos dois dias.'
            : `Pico de ${maxTemp} ultrapassou a faixa operacional de referência do ativo.`,
        maxTemp,
        maxVib,
        nextAction: isPrimaryPump
          ? 'Solicitar inspeção do mancal.'
          : `Agendar inspeção termográfica em ${a.code}.`,
      };
    }

    if (vibHigh) {
      return {
        tone: 'attention' as const,
        badgeIcon: 'alert-triangle',
        badgeText: 'Atenção',
        title: 'Oscilação vibratória acima do limite',
        description: `Vibração atingiu pico de ${maxVib} durante o período analisado.`,
        maxTemp,
        maxVib,
        nextAction: 'Verificar alinhamento do acoplamento e fixação da base.',
      };
    }

    return {
      tone: 'stable' as const,
      badgeIcon: 'check-ring',
      badgeText: 'Estável',
      title: 'Operação dentro da faixa nominal',
      description:
        'Temperatura e vibração permaneceram estáveis em relação ao período anterior.',
      maxTemp,
      maxVib,
      nextAction: 'Manter plano preventivo regular sem intervenção imediata.',
    };
  });

  protected readonly hoveredPoint = computed(() => {
    const h = this.hover();
    if (!h) return null;
    const chart = this.charts().find((c) => c.key === h.key);
    if (!chart?.points.length) return null;
    return chart.points.reduce((best, curr) =>
      Math.abs(curr.x - h.x) < Math.abs(best.x - h.x) ? curr : best,
    );
  });

  protected setPeriod(next: string): void {
    if (next === '7d' || next === '30d' || next === '24h') {
      this.period.set(next);
      this.hover.set(null);
    }
  }

  protected hoverChart(event: PointerEvent, key: 'temp' | 'vib'): void {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (bounds.width <= 0) return;
    this.hover.set({ key, x: (100 * (event.clientX - bounds.left)) / bounds.width });
  }

  protected exportReport(): void {
    const a = this.asset();
    const { temp, vib } = this.generatedSeries();
    if (!this.canExport() || !temp.length) return;
    const header =
      'Equipamento,Periodo,Indice_Amostra,Rotulo,Temperatura_Atual_C,Temperatura_Anterior_C,Vibracao_Atual_mms,Vibracao_Anterior_mms\n';
    const rows = temp
      .map((t, idx) => {
        const v = vib[idx];
        return [
          `"${a.code.replace(/^[=+@-]/, c => "'"+c).replaceAll('"', '""')}"`,
          `"${this.period()}"`,
          idx + 1,
          `"${t.label}"`,
          t.current.toFixed(2),
          t.previous !== null ? t.previous.toFixed(2) : '',
          v ? v.current.toFixed(2) : '',
          v && v.previous !== null ? v.previous.toFixed(2) : '',
        ].join(',');
      })
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `analise-${a.id}-${this.period()}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
