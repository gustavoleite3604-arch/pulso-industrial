import { effect } from '@angular/core';
import { fetchTelemetry } from './telemetry-client';
import { focusStackedDetail } from './stacked-detail';
import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import type { AlertIconKind, AlertItem, AlertSeverity, EquipmentAsset } from './dashboard.models';
import { isAlertActive } from './dashboard.models';
import type { SensorReading } from './telemetry-client';

type AlertsTab = 'active' | 'history';
type AlertsSort = 'priority' | 'recent';

interface DetailTick {
  readonly label: string;
  readonly topPct: number;
}

interface DetailChartView {
  readonly axisLabel: string;
  readonly ticks: readonly DetailTick[];
  readonly xLabels: readonly string[];
  readonly linePath: string;
  readonly areaPath: string;
  readonly limitLabel: string;
  readonly limitTopPct: number | null;
  readonly endX: number;
  readonly endY: number;
  readonly calloutText: string;
  readonly tone: AlertSeverity;
}

interface EnrichedAlertView {
  readonly raw: AlertItem;
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly detailSubtitle: string;
  readonly severity: AlertSeverity;
  readonly severityLabel: string;
  readonly icon: AlertIconKind;
  readonly time: string;
  readonly heroValue: string;
  readonly deltaText: string;
  readonly currentValue: number | null;
  readonly limitValue: number | null;
  readonly unit: string;
}

const SEVERITY_RANK: Readonly<Record<AlertSeverity, number>> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const ESCALATION_WAVE: readonly number[] = [
  0.0, 0.16, 0.17, 0.14, 0.31, 0.34, 0.28, 0.44, 0.46, 0.41, 0.61, 0.57, 0.66, 0.78, 0.73, 0.89,
  0.94, 1.0,
];

function formatPt(value: number, digits = 1): string {
  return Number.isFinite(value) ? value.toFixed(digits).replace('.', ',') : '—';
}

function episodeDuration(milliseconds: number): string {
  if (milliseconds < 0) return 'Indisponível';
  if (milliseconds > 0 && milliseconds < 1000) return 'Menos de 1 s';
  const seconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [hours ? `${hours} h` : '', minutes ? `${minutes} min` : '', `${seconds % 60} s`]
    .filter(Boolean).join(' ');
}

function parseMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr, 10);
  const m = Number.parseInt(mStr, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function formatOffsetTime(hhmm: string, deltaMinutes: number): string {
  const parts = hhmm.split(':');
  const h = Number.parseInt(parts[0] ?? '', 10);
  const m = Number.parseInt(parts[1] ?? '', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const total = (((h * 60 + m + deltaMinutes) % 1440) + 1440) % 1440;
  const nh = String(Math.floor(total / 60)).padStart(2, '0');
  const nm = String(total % 60).padStart(2, '0');
  return `${nh}:${nm}`;
}

function buildSmoothPath(pts: readonly { x: number; y: number }[]): string {
  if (!pts.length) return '';
  let d = `M${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(2);
    d += ` C${midX} ${prev.y.toFixed(2)} ${midX} ${curr.y.toFixed(2)} ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
  }
  return d;
}

@Component({
  selector: 'app-alerts',
  imports: [],
  templateUrl: './alerts.html',
  styleUrl: './alerts.css',
})
export class Alerts {
  readonly alerts = input.required<readonly AlertItem[]>();
  readonly fleet = input.required<readonly EquipmentAsset[]>();
  readonly demo = input.required<boolean>();
  readonly unavailable = input.required<boolean>();
  readonly unitId = input.required<string>();
  private readonly history = signal<readonly SensorReading[]>([]);
  protected readonly chartError = signal('');
  private readonly query = computed(() => {
    const alert = this.selectedAlert()?.raw;
    if (this.demo() || !alert?.openedAt) return '';
    return new URLSearchParams({unitId:this.unitId(),assetId:alert.equipmentId,alertId:alert.id.slice(4)}).toString();
  });
  constructor() {
    effect(cleanup => {
      const query = this.query();
      this.history.set([]);
      this.chartError.set('');
      if (!query) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      this.chartError.set('Buscando leituras da ocorrência…');
      fetchTelemetry(query, AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])).then(result => {
        if (!controller.signal.aborted) {
          this.history.set(result.history);
          this.chartError.set('');
        }
      }).catch(() => {
        if (!controller.signal.aborted) this.chartError.set('Não foi possível carregar as leituras da ocorrência.');
      });
    });
  }
  protected readonly eventDate = (ts:number) => new Date(ts).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
  private readonly episodeTime = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium',
  });
  protected readonly episode = computed(() => {
    const alert = this.selectedAlert()?.raw;
    if (this.demo() || alert?.openedAt === undefined || alert.closedAt === undefined) return null;
    const end = alert.closedAt;
    return {
      ended: end !== null,
      opening: this.episodeTime.format(alert.openedAt),
      openingIso: new Date(alert.openedAt).toISOString(),
      closing: end === null ? '' : this.episodeTime.format(end),
      closingIso: end === null ? null : new Date(end).toISOString(),
      duration: end === null ? '' : episodeDuration(end - alert.openedAt),
      origin: alert.source === 'simulator' ? 'Simulador externo' : 'Sensor',
    };
  });

  readonly acknowledge = output<string>();
  readonly openMonitoring = output<AlertItem>();
  readonly scheduleMaintenance = output<AlertItem>();
  readonly linkedAlertOrderIds = input<ReadonlyMap<string, string>>(new Map());
  readonly configure = output<void>();

  protected readonly tab = signal<AlertsTab>('active');
  protected readonly equipmentFilter = signal<string>('all');
  protected readonly priorityFilter = signal<AlertSeverity | 'all'>('all');
  protected readonly sortBy = signal<AlertsSort>('priority');

  protected readonly activeCount = computed(
    () => this.alerts().filter(isAlertActive).length,
  );

  protected readonly equipmentOptions = computed<readonly { id: string; label: string }[]>(() => {
    const map = new Map<string, string>();
    for (const asset of this.fleet()) {
      map.set(asset.code, asset.code);
    }
    for (const al of this.alerts()) {
      map.set(al.equipment, al.equipment);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  });

  private readonly enrichedAlerts = computed<readonly EnrichedAlertView[]>(() => {
    const fleetById = new Map(this.fleet().map((a) => [a.id, a]));
    return this.alerts().map((item) => {
      const asset = fleetById.get(item.equipmentId);
      const severityLabel =
        item.severity === 'critical'
          ? 'Crítico'
          : item.severity === 'warning'
            ? 'Atenção'
            : 'Informativo';

      const icon: AlertIconKind =
        item.iconKind ??
        (item.severity === 'critical'
          ? 'alert-triangle'
          : item.severity === 'warning'
            ? 'pulse'
            : 'battery');

      const title = item.title ?? item.message;
      const badge = item.metricBadge;
      const subtitle = badge ? `${item.equipment} · ${badge}` : `${item.equipment} · ${item.message}`;
      const sector =
        item.sector ??
        (item.equipmentId === 'eq-102' ? 'Utilidades' : (asset?.sector ?? 'Planta Industrial'));
      const detailSubtitle = `${item.equipment} · ${sector}`;

      const unit = item.unit ?? (item.severity === 'critical' ? '°C' : 'mm/s');
      const curr = item.currentValue ?? null;
      const lim = item.limitValue ?? null;

      let heroValue = badge ?? '—';
      if (curr !== null && (unit === '°C' || unit === 'mm/s')) {
        heroValue = `${formatPt(curr, 1)} ${unit}`;
      } else if (curr !== null && unit === '%') {
        heroValue = `${Math.round(curr)}%`;
      }

      let deltaText = item.deltaLabel ?? '';
      if (!deltaText && curr !== null && lim !== null && (unit === '°C' || unit === 'mm/s')) {
        const diff = curr - lim;
        deltaText =
          diff >= 0
            ? `${formatPt(diff, 1)} ${unit} acima do limite`
            : `${formatPt(Math.abs(diff), 1)} ${unit} abaixo do limite`;
      } else if (!deltaText) {
        deltaText = item.acknowledged ? 'Ocorrência reconhecida' : severityLabel;
      }

      return {
        raw: item,
        id: item.id,
        title,
        subtitle,
        detailSubtitle,
        severity: item.severity,
        severityLabel,
        icon,
        time: item.time,
        heroValue,
        deltaText,
        currentValue: curr,
        limitValue: lim,
        unit,
      };
    });
  });

  protected readonly visibleAlerts = computed<readonly EnrichedAlertView[]>(() => {
    const isHistory = this.tab() === 'history';
    const eqFilter = this.equipmentFilter();
    const prioFilter = this.priorityFilter();
    const sort = this.sortBy();

    const filtered = this.enrichedAlerts().filter((item) => {
      if (isAlertActive(item.raw) === isHistory) return false;
      if (eqFilter !== 'all' && item.raw.equipment !== eqFilter) return false;
      if (prioFilter !== 'all' && item.severity !== prioFilter) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sort === 'priority') {
        const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
        if (rankDiff !== 0) return rankDiff;
      }
      return (b.raw.openedAt ?? parseMinutes(b.time)) - (a.raw.openedAt ?? parseMinutes(a.time));
    });
  });

  protected readonly selectedId = linkedSignal<readonly EnrichedAlertView[], string | null>({
    source: () => this.visibleAlerts(),
    computation: (list, prev) => {
      if (prev?.value && list.some((item) => item.id === prev.value)) {
        return prev.value;
      }
      return list[0]?.id ?? null;
    },
  });

  protected readonly selectedAlert = computed<EnrichedAlertView | null>(() => {
    const id = this.selectedId();
    const list = this.visibleAlerts();
    return list.find((item) => item.id === id) ?? list[0] ?? null;
  });

  protected readonly detailChart = computed<DetailChartView | null>(() => {
    const sel = this.selectedAlert();
    if (!sel) return null;

    const xLabels = [
      formatOffsetTime(sel.time, -30),
      formatOffsetTime(sel.time, -20),
      formatOffsetTime(sel.time, -10),
      sel.time,
    ];

    if (!this.demo()) {
      const rows = this.history().filter((r) => r.assetId === sel.raw.equipmentId);
      if (rows.length < 2) {
        return null;
      }
      const isTemp = sel.unit !== 'mm/s';
      const values = rows.map((r) => (isTemp ? r.temperatureC : r.vibrationMms));
      const lim = sel.limitValue ?? (isTemp ? 85 : 5.5);
      const minV = Math.floor(Math.min(lim - 2, ...values));
      const maxV = Math.ceil(Math.max(lim + 2, ...values));
      const span = Math.max(1, maxV - minV);
      const toY = (v: number) => Math.max(0, Math.min(100, ((maxV - v) / span) * 100));
      const pts = values.map((v, idx) => ({
        x: 100 - ((sel.raw.openedAt! - rows[idx].recordedAt) * 100) / 1_800_000,
        y: toY(v),
      }));
      const linePath = buildSmoothPath(pts);
      const last = pts[pts.length - 1];
      const ticks: DetailTick[] = Array.from({ length: 6 }, (_, i) => {
        const val = maxV - (i * span) / 5;
        return { label: formatPt(val, isTemp ? 0 : 1), topPct: (i * 100) / 5 };
      });
      return {
        axisLabel: isTemp ? 'Temperatura (°C)' : 'Vibração RMS (mm/s)',
        ticks,
        xLabels,
        linePath,
        areaPath: `${linePath} L100 100 L${pts[0].x} 100 Z`,
        limitLabel: `Limite ${formatPt(lim, Number.isInteger(lim) ? 0 : 1)} ${sel.unit}`,
        limitTopPct: toY(lim),
        endX: last.x,
        endY: last.y,
        calloutText: sel.heroValue,
        tone: sel.severity,
      };
    }

    // Exact reference thermal escalation chart (76..95 °C, Limite 85 °C, peak 91,2 °C)
    if (sel.unit === '°C') {
      const endVal = sel.currentValue ?? 91.2;
      const limitVal = sel.limitValue ?? 85;
      const isPrimaryRef = Math.abs(endVal - 91.2) < 4 && limitVal === 85;
      const yMin = isPrimaryRef ? 76 : Math.floor(Math.min(limitVal, endVal) - 8);
      const yMax = isPrimaryRef ? 95 : Math.ceil(Math.max(limitVal, endVal) + 4);
      const span = Math.max(1, yMax - yMin);
      const toY = (v: number) => Math.max(0, Math.min(100, ((yMax - v) / span) * 100));

      const rawTicks = isPrimaryRef
        ? [95, 92, 90, 88, 86, 84, 82, 80, 78, 76]
        : Array.from({ length: 8 }, (_, i) => Math.round(yMax - (i * span) / 7));
      const ticks: DetailTick[] = rawTicks.map((v) => ({
        label: String(v),
        topPct: toY(v),
      }));

      const startVal = isPrimaryRef ? 77.2 : Math.max(yMin + 1, endVal - 11);
      const pts = ESCALATION_WAVE.map((w, idx) => ({
        x: (idx * 100) / (ESCALATION_WAVE.length - 1),
        y: toY(startVal + (endVal - startVal) * w),
      }));
      const linePath = buildSmoothPath(pts);
      const last = pts[pts.length - 1];

      return {
        axisLabel: 'Temperatura (°C)',
        ticks,
        xLabels,
        linePath,
        areaPath: `${linePath} L100 100 L0 100 Z`,
        limitLabel: `Limite ${formatPt(limitVal, Number.isInteger(limitVal) ? 0 : 1)} °C`,
        limitTopPct: toY(limitVal),
        endX: last.x,
        endY: last.y,
        calloutText: `${formatPt(endVal, 1)} °C`,
        tone: sel.severity,
      };
    }

    if (sel.unit === 'mm/s') {
      const endVal = sel.currentValue ?? 5.1;
      const limitVal = sel.limitValue ?? 4.5;
      const yMin = 3.2;
      const yMax = Math.max(5.6, Math.ceil((endVal + 0.4) * 2) / 2);
      const span = yMax - yMin;
      const toY = (v: number) => Math.max(0, Math.min(100, ((yMax - v) / span) * 100));
      const rawTicks = [5.6, 5.2, 4.8, 4.4, 4.0, 3.6, 3.2];
      const ticks: DetailTick[] = rawTicks.map((v) => ({
        label: formatPt(v, 1),
        topPct: toY(v),
      }));
      const startVal = 3.55;
      const pts = ESCALATION_WAVE.map((w, idx) => ({
        x: (idx * 100) / (ESCALATION_WAVE.length - 1),
        y: toY(startVal + (endVal - startVal) * w),
      }));
      const linePath = buildSmoothPath(pts);
      const last = pts[pts.length - 1];
      return {
        axisLabel: 'Vibração RMS (mm/s)',
        ticks,
        xLabels,
        linePath,
        areaPath: `${linePath} L100 100 L0 100 Z`,
        limitLabel: `Limite ${formatPt(limitVal, 1)} mm/s`,
        limitTopPct: toY(limitVal),
        endX: last.x,
        endY: last.y,
        calloutText: `${formatPt(endVal, 1)} mm/s`,
        tone: sel.severity,
      };
    }

    if (sel.unit === '%') {
      const endVal = sel.currentValue ?? 18;
      const limitVal = sel.limitValue ?? 25;
      const yMin = 10;
      const yMax = 40;
      const span = yMax - yMin;
      const toY = (v: number) => Math.max(0, Math.min(100, ((yMax - v) / span) * 100));
      const ticks: DetailTick[] = [40, 35, 30, 25, 20, 15, 10].map((v) => ({
        label: `${v}%`,
        topPct: toY(v),
      }));
      const startVal = 31;
      const pts = ESCALATION_WAVE.map((w, idx) => ({
        x: (idx * 100) / (ESCALATION_WAVE.length - 1),
        y: toY(startVal - (startVal - endVal) * w),
      }));
      const linePath = buildSmoothPath(pts);
      const last = pts[pts.length - 1];
      return {
        axisLabel: 'Carga da bateria (%)',
        ticks,
        xLabels,
        linePath,
        areaPath: `${linePath} L100 100 L0 100 Z`,
        limitLabel: `Limite ${limitVal}%`,
        limitTopPct: toY(limitVal),
        endX: last.x,
        endY: last.y,
        calloutText: `${Math.round(endVal)}%`,
        tone: sel.severity,
      };
    }

    // Maintenance countdown (dias / horas)
    const endDays = sel.currentValue ?? 3;
    const limitDays = sel.limitValue ?? 5;
    const yMin = 0;
    const yMax = 12;
    const toY = (v: number) => Math.max(0, Math.min(100, ((yMax - v) / (yMax - yMin)) * 100));
    const ticks: DetailTick[] = [12, 10, 8, 6, 4, 2, 0].map((v) => ({
      label: `${v}d`,
      topPct: toY(v),
    }));
    const startDays = 9.5;
    const pts = ESCALATION_WAVE.map((w, idx) => ({
      x: (idx * 100) / (ESCALATION_WAVE.length - 1),
      y: toY(startDays - (startDays - endDays) * w),
    }));
    const linePath = buildSmoothPath(pts);
    const last = pts[pts.length - 1];
    return {
      axisLabel: 'Janela de revisão (dias)',
      ticks,
      xLabels,
      linePath,
      areaPath: `${linePath} L100 100 L0 100 Z`,
      limitLabel: `Aviso ${limitDays} dias`,
      limitTopPct: toY(limitDays),
      endX: last.x,
      endY: last.y,
      calloutText: sel.heroValue,
      tone: sel.severity,
    };
  });

  protected selectTab(next: AlertsTab): void {
    this.tab.set(next);
  }

  protected selectAlert(id: string, panel: HTMLElement): void {
    this.selectedId.set(id);
    focusStackedDetail(panel);
  }
}
