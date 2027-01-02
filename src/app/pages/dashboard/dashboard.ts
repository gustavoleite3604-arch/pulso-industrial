import { SystemPreferences, createDefaultPreferences, loadStoredPreferences, SETTINGS_STORAGE_KEY } from './preferences';
import { localCollection } from './workspace-data';
import catalog from '../../../telemetry/assets.json';
import { Alerts } from './alerts';
import { Analytics } from './analytics';
import { Integrations } from './integrations';
import { Maintenance, type ScheduledVisitInput, type WorkOrderItem } from './maintenance';
import { MaintenanceAlertContext } from './maintenance-alert-context';
import { Monitoring } from './monitoring';
import { Reports } from './reports';
import { Settings } from './settings';
import { EquipmentCatalog } from './equipment-catalog';
import { loadDemoEquipment } from './equipment-registration';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AccountSession } from '../../account-session';
import {
  Component,
  DestroyRef,
  ElementRef,
  viewChild,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import {
  fetchTelemetry, readingMaxAgeMs, TelemetrySnapshot, AnalysisPeriod,
} from './telemetry-client';
import {
  buildDonutChartView,
  buildSmoothWavePaths,
  buildTelemetryChartView,
  findNearestPointIndex,
  formatDateTimeParts,
  roundCoord,
} from './dashboard-chart.utils';
import {
  AlertItem,
  isAlertActive,
  AnomalyAlertView,
  BrandConfig,
  DonutArcView,
  DonutChartView,
  EquipmentAsset,
  EquipmentHealth,
  EquipmentStatusSlice,
  MaintenanceAlertContext as AlertContext,
  KpiCardData,
  KpiCardView,
  NavItem,
  NavTabId,
  PerformanceBarSample,
  PerformanceMetricData,
  PerformanceMetricView,
  PlantUnitOption,
  PromoCardConfig,
  SvgSamplePoint,
  TelemetryChartView,
  TelemetrySample,
  TimeRangeKey,
} from './dashboard.models';
import { Pump3dViewer } from './pump-3d-viewer/pump-3d-viewer';
import { getAsset3dCatalogEntry } from './pump-3d-viewer/pump-3d-catalog';
import { NgTemplateOutlet } from '@angular/common';
import type { PumpPartId } from './pump-3d-viewer/pump-3d-viewer.models';
import {
  PumpLiveTelemetryInput,
  PumpTechnicalSpecGroup,
} from './pump-3d-viewer/pump-3d-viewer.models';

const INITIAL_TEMP_VALUES: readonly number[] = [
  70.0, 75.6, 74.4, 76.1, 73.3, 80.0, 77.2, 78.9, 80.6, 83.3, 85.6, 82.8, 85.0, 83.3, 83.9, 80.6,
  82.2, 84.4, 83.9, 87.8, 90.6, 87.2, 84.4, 83.9, 82.2, 79.4, 82.2, 82.8, 81.1, 83.9, 86.7, 84.4,
  82.8, 84.4, 78.5,
];

const INITIAL_VIB_VALUES: readonly number[] = [
  2.44, 3.48, 3.7, 4.0, 3.85, 4.37, 3.93, 4.07, 4.0, 4.67, 4.96, 4.81, 5.33, 4.59, 4.74, 4.52, 3.85,
  4.07, 4.3, 4.67, 4.52, 5.04, 5.56, 5.78, 5.26, 5.11, 5.63, 5.56, 5.33, 5.48, 5.11, 5.41, 5.63,
  5.15, 4.8,
];

const INITIAL_BAR_HEIGHTS: readonly number[] = [
  36, 56, 30, 62, 68, 34, 48, 86, 52, 92, 66, 95, 58, 74, 32, 64, 42, 78, 84, 52, 69, 60, 88, 54,
  40, 76, 63, 72, 46, 65,
];

const dayMs = 24 * 60 * 60 * 1000;
const sampleIntervalMs = dayMs / (INITIAL_TEMP_VALUES.length - 1);

function createInitialSamples(values: readonly number[], end = Date.now()): TelemetrySample[] {
  return values.map((value, idx) => ({
    value,
    timestamp: formatDateTimeParts(new Date(end - (values.length - 1 - idx) * sampleIntervalMs))
      .shortTime,
  }));
}

function seedAssetSeries(values: readonly number[], current: number, end: number) {
  const last = values[values.length - 1];
  return createInitialSamples(
    values.map((value) => roundCoord((value * current) / last)),
    end,
  );
}

function createKpiWave(anchors: number[]) {
  return Array.from({ length: 66 }, (_, index) => {
    const position = (index * (anchors.length - 1)) / 65;
    const left = Math.floor(position);
    const next = anchors[Math.min(left + 1, anchors.length - 1)];
    return anchors[left] + (next - anchors[left]) * (position - left) + Math.sin(index * 2.7) * 1.4;
  });
}

const visitsKey = 'pulso-industrial.maintenance.v1';

@Component({
  selector: 'app-dashboard',
  imports: [
    Alerts,
    Analytics,
    Integrations,
    Maintenance,
    MaintenanceAlertContext,
    Monitoring,
    Reports,
    Settings,
    EquipmentCatalog,
    Pump3dViewer,
    NgTemplateOutlet,
    RouterLink,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard {
  protected readonly preferences = signal(createDefaultPreferences());
  protected readonly canExport = computed(() => !this.preferences().restrictGuestExports || !!this.account.user());
  private lastActivity = Date.now();
  protected touchSession(): void { this.lastActivity = Date.now(); }

  protected applyPreferences(p: SystemPreferences): void {
    this.preferences.set(p);
    this.monitorRange.set(p.defaultChartWindow);
    if (p.defaultChartWindow !== '1h') this.selectedRange.set(p.defaultChartWindow);
    this.isLiveStreaming.set(p.autoRefresh);
    this.updateIntervalSec.set(p.sampleIntervalSec);
  }

  protected readonly account = inject(AccountSession);
  private readonly destroyRef = inject(DestroyRef);
  private readonly inspector = viewChild.required<ElementRef<HTMLDialogElement>>('inspector');
  private nextHistorySample = Date.now() + sampleIntervalMs;
  private tickCounter = 0;
  private barSeq = 100;
  protected readonly mobileMenu = signal(false);
  protected readonly detailTabs = ['Visão geral', 'Histórico', 'Manutenção', 'Documentos'] as const;
  protected readonly detailTab = signal<(typeof this.detailTabs)[number]>('Visão geral');
  protected readonly metrics = ['Temperatura', 'Vibração', 'Carga'] as const;
  protected readonly metric = signal(0);
  protected readonly inspectedPart = signal<PumpPartId>('seal_bearing');
  protected readonly parts = [
    { id: 'suction_volute', name: 'Voluta' },
    { id: 'impeller', name: 'Rotor' },
    { id: 'seal_bearing', name: 'Mancal/Selo' },
    { id: 'motor_drive', name: 'Motor IE4' },
  ] as const;
  protected readonly activeAsset = computed(
    () =>
      this.fleetAssets().find((asset) => asset.id === this.selectedAssetScope()) ??
      this.fleetAssets()[0],
  );
  protected readonly assetHistory = computed(() =>
    this.alerts().filter((a) => a.equipmentId === this.activeAsset().id),
  );
  private readonly visitStore = localCollection<ScheduledVisitInput>(() => {
    const unit = this.selectedPlant().id;
    return this.demoData() && unit === 'unit-sp1' ? visitsKey : visitsKey + '.' + this.scopeKey();
  });
  protected readonly scopeKey = computed(() => this.selectedPlant().id + (this.demoData() ? '.demo' : '.integrated'));
  protected readonly maintenanceOrders = localCollection<WorkOrderItem>(
    () => 'pulso-industrial.orders.v1.' + this.scopeKey(),
  );
  private readonly maintenanceTarget = signal<{ id: string; scope: string } | null>(null);
  protected readonly maintenanceTargetId = computed(() => {
    const query = this.routeQuery();
    const target = this.maintenanceTarget() ?? { id: query.get('ordem'), scope: query.get('contexto') };
    return target?.scope === this.scopeKey() ? target.id : null;
  });
  protected readonly visits = computed(() => this.visitStore.items().map((v, i) => ({
    ...v, id: v.id ?? 'legacy-' + v.assetId + '-' + v.date + '-' + i,
  })));
  protected readonly assetVisits = computed(() =>
    this.visits().filter((v) => v.assetId === this.activeAsset().id),
  );
  protected readonly nextVisit = computed(() =>
    this.assetVisits().find((v) => v.date >= this.today()),
  );
  protected readonly feedback = signal('');
  protected readonly visitAlert = signal<AlertContext | null>(null);
  protected readonly visitError = signal('');
  private visitScope = '';
  protected readonly today = computed(() => {
    return new Intl.DateTimeFormat('sv-SE',{timeZone:this.preferences().timezone}).format(this.nowDate());
  });
  protected readonly number = (value: number, digits = 1) =>
    Number.isFinite(value) ? value.toLocaleString('pt-BR', { maximumFractionDigits: digits }) : '—';
  protected readonly dateLabel = (date: string) => date.split('-').reverse().join('/');
  protected readonly assetName = (id: string) =>
    this.fleetAssets().find((a) => a.id === id)?.code ?? id;

  // Navigation & Popover UI Signals
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly routeQuery = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly activeNav = signal<NavTabId>(this.route.snapshot.data['tab'] ?? 'dashboard');
  protected readonly searchQuery = signal<string>('');
  protected readonly searchFocused = signal<boolean>(false);
  protected readonly analysisPeriod = signal<AnalysisPeriod>('7d');
  protected readonly monitorRange = signal<TimeRangeKey>('1h');
  protected readonly sampleTime = signal(Date.now());
  private readonly snapshotReceivedAt = signal(0);
  protected readonly selectedRange = signal<TimeRangeKey>('24h');
  protected readonly selectedAssetScope = signal<string>('eq-102');
  protected readonly activeHealthFilter = signal<EquipmentHealth | 'all'>('all');
  protected readonly alertSeverityFilter = signal<'all' | 'critical' | 'warning' | 'info'>('all');
  protected readonly showAnomalyModal = signal<boolean>(false);
  protected readonly showNotificationsPanel = signal<boolean>(false);
  protected readonly showPlantMenu = signal<boolean>(false);

  // Live Engine Controls
  protected readonly isLiveStreaming = signal<boolean>(true);
  protected readonly updateIntervalSec = signal<1 | 2 | 4>(2);
  private readonly demoTempLimit = signal<number | null>(null);
  private readonly demoVibLimit = signal<number | null>(null);
  protected readonly tempCriticalLimit = computed(() =>
    (this.demoData() ? this.demoTempLimit() : null) ?? this.activeAsset().tempLimit
  );
  protected readonly vibCriticalLimit = computed(() =>
    (this.demoData() ? this.demoVibLimit() : null) ?? this.activeAsset().vibLimit
  );
  protected readonly nowDate = signal<Date>(new Date());
  protected readonly telemetryClock = computed(() =>
    this.sampleTime() + Math.max(0, this.nowDate().getTime() - this.snapshotReceivedAt()),
  );
  protected readonly secondsSinceLastSample = signal<number>(0);

  // Interactive Chart Hover Signals
  protected readonly hoveredChartPoints = signal<Readonly<Record<string, number | null>>>({
    'telemetry-temp': null,
    'telemetry-vib': null,
  });
  protected readonly hoveredDonutSliceId = signal<string | null>(null);
  protected readonly hoveredBarSample = signal<PerformanceBarSample | null>(null);

  // Brand & Promo Configuration
  protected readonly brand = signal<BrandConfig>({
    firstLine: 'Pulso',
    secondLine: 'Industrial',
    ariaLabel: 'Menu principal',
  });

  protected readonly promoCard = signal<PromoCardConfig>({
    imageUrl: '/images/sidebar-industry.jpg',
    imageAlt: 'Complexo industrial conectado',
    title: 'Indústria',
    subtitleLines: ['mais conectada,', 'mais eficiente.'],
  });

  protected readonly plantUnits: readonly PlantUnitOption[] = [
    { id: 'unit-sp1', label: 'Unidade Monitorada', cityState: 'Planta São Paulo #01' },
    { id: 'unit-cp2', label: 'Unidade Monitorada', cityState: 'Polo Campinas #02' },
    { id: 'unit-rj3', label: 'Unidade Monitorada', cityState: 'Complexo Sul #03' },
  ];

  protected readonly selectedPlant = signal<PlantUnitOption>(this.plantUnits[0]);

  protected readonly sectionTitles = {
    searchPlaceholder: 'Buscar equipamentos, ativos...',
    searchAriaLabel: 'Buscar equipamentos ou ativos',
    kpisAriaLabel: 'Indicadores principais',
    realtimeTitle: 'Monitoramento em Tempo Real',
    equipmentStatusTitle: 'Status dos Equipamentos',
    performanceTitle: 'Resumo de Desempenho',
    latestAlertsTitle: 'Últimos Alertas',
    viewAllAlertsLabel: 'Ver Todos',
  } as const;

  protected readonly rangeLabels: Readonly<Record<TimeRangeKey, string>> = {
    '1h': 'Última hora',
    '24h': 'Últimas 24h',
    '12h': 'Últimas 12h',
  };

  // Real 12-Equipment Industrial Fleet
  private readonly demoFleet = signal<readonly EquipmentAsset[]>(catalog as EquipmentAsset[]);
  protected readonly telemetryMode = signal<'checking' | 'demo' | 'integrated'>('checking');
  protected readonly telemetryFailed = signal(false);
  private readonly telemetryReady = signal(false);
  private readonly snapshot = signal<TelemetrySnapshot | null>(null);
  private readonly readAlertIds = signal<ReadonlySet<string>>(new Set());
  private pendingTelemetry?: { query: string; controller: AbortController };
  protected readonly demoData = computed(
    () =>
      this.telemetryMode() === 'demo' ||
      (this.telemetryMode() === 'checking' && !this.telemetryFailed()),
  );
  protected readonly unitSnapshot = computed(() => {
    const snapshot = this.snapshot();
    return snapshot?.unitId === this.selectedPlant().id ? snapshot : null;
  });
  protected readonly latestReadings = computed(
    () => new Map(this.unitSnapshot()?.latest.map((reading) => [reading.assetId, reading])),
  );
  protected readonly sensorMaxAgeMsByAsset = computed(() => this.unitSnapshot()?.sensorMaxAgeMsByAsset);
  protected readonly fleetAssets = computed<readonly EquipmentAsset[]>(() => {
    if (this.demoData()) {
      const temp = this.demoTempLimit(), vib = this.demoVibLimit();
      if (temp === null && vib === null) return this.demoFleet();
      return this.demoFleet().map(a => {
        const tempLimit = temp ?? a.tempLimit, vibLimit = vib ?? a.vibLimit;
        return {...a, tempLimit, vibLimit, health: a.health === 'offline' || a.health === 'maintenance'
          ? a.health : a.temperature > tempLimit || a.vibration > vibLimit ? 'anomaly' : 'operational'};
      });
    }
    const readings = this.latestReadings();
    const maxAges = this.sensorMaxAgeMsByAsset();
    return (catalog as EquipmentAsset[]).map((asset) => {
      const sample = readings.get(asset.id);
      const stale = !sample ||
        this.telemetryClock() - sample.recordedAt > readingMaxAgeMs(maxAges?.[asset.id], sample.source);
      const abnormal =
        sample && (sample.temperatureC > asset.tempLimit || sample.vibrationMms > asset.vibLimit);
      return {
        ...asset,
        temperature: sample?.temperatureC ?? NaN,
        vibration: sample?.vibrationMms ?? NaN,
        health: stale ? 'offline' : abnormal ? 'anomaly' : 'operational',
      };
    });
  });
  protected readonly telemetryLabel = computed(() => {
    if (this.telemetryFailed()) return 'API de telemetria indisponível';
    if (this.telemetryMode() === 'checking') return 'Prévia demonstrativa · Verificando API';
    if (!this.isLiveStreaming())
      return this.demoData() ? 'Demonstração pausada' : 'Atualização pausada';
    if (this.demoData()) return 'Modo demonstrativo';
    const sources = new Set(this.unitSnapshot()?.latest.map((reading) => reading.source));
    if (!sources.size) return 'API conectada · Aguardando leituras';
    if (this.fleetAssets().every((asset) => asset.health === 'offline'))
      return 'API conectada · Leituras desatualizadas';
    if (sources.has('simulator'))
      return sources.has('sensor')
        ? 'API · Sensores e simulador externo'
        : 'API · Simulador externo';
    return 'API · Sensores';
  });

  // Live Rolling Time Series Signals
  private readonly liveTempSamples = signal<readonly TelemetrySample[]>(
    seedAssetSeries(INITIAL_TEMP_VALUES, this.activeAsset().temperature, Date.now()),
  );
  private readonly liveVibSamples = signal<readonly TelemetrySample[]>(
    createInitialSamples(INITIAL_VIB_VALUES),
  );
  private readonly livePowerSamples = signal<readonly TelemetrySample[]>(
    createInitialSamples(INITIAL_TEMP_VALUES.map((value) => roundCoord((value * 48) / 78.5))),
  );
  private readonly kpiMonitoredWave = signal<readonly number[]>(
    createKpiWave([22, 28, 25, 31, 24, 27, 32, 41, 54, 58, 49]),
  );
  private readonly kpiOperationalWave = signal<readonly number[]>(
    createKpiWave([19, 25, 22, 18, 26, 33, 45, 59, 46]),
  );
  private readonly kpiAnomalyWave = signal<readonly number[]>(
    createKpiWave([22, 33, 29, 19, 21, 33, 41, 35, 31]),
  );
  private readonly kpiAvailabilityWave = signal<readonly number[]>(
    createKpiWave([22, 31, 27, 19, 29, 41, 58, 49]),
  );

  private readonly powerSparkSeries = signal<readonly number[]>([
    298, 309, 304, 308, 301, 315, 310, 312,
  ]);
  private readonly efficiencySparkSeries = signal<readonly number[]>([
    93.8, 94.5, 94.2, 94.8, 94.3, 95.4, 95.0,
  ]);

  protected readonly performanceBars = signal<readonly PerformanceBarSample[]>(
    INITIAL_BAR_HEIGHTS.map((heightPct, idx) => ({
      id: idx + 1,
      heightPct,
      powerKw: roundCoord(265 + (heightPct / 100) * 75),
      efficiencyPct: roundCoord(92.5 + (heightPct / 100) * 4.2),
      timestamp: `${String(Math.floor((idx / 30) * 24)).padStart(2, '0')}:00`,
    })),
  );

  // Alerts Feed State
  private readonly demoAlerts = signal<readonly AlertItem[]>([
    {
      id: 'al-1',
      equipmentId: 'eq-102',
      equipment: 'Motobomba #102',
      sector: 'Utilidades',
      title: 'Temperatura do mancal elevada',
      metricBadge: '91,2 °C',
      message: 'Superaquecimento no selo/mancal (91,2 °C)',
      time: '09:49',
      severity: 'critical',
      acknowledged: false,
      iconKind: 'alert-triangle',
      currentValue: 91.2,
      limitValue: 85,
      unit: '°C',
      deltaLabel: '6,2 °C acima do limite',
    },
    {
      id: 'al-2',
      equipmentId: 'eq-102',
      equipment: 'Motobomba #102',
      sector: 'Utilidades',
      title: 'Vibração acima do limite',
      metricBadge: '5,1 mm/s',
      message: 'Vibração acima do limite (5,1 mm/s)',
      time: '09:46',
      severity: 'warning',
      acknowledged: false,
      iconKind: 'pulse',
      currentValue: 5.1,
      limitValue: 4.5,
      unit: 'mm/s',
      deltaLabel: '0,6 mm/s acima do limite',
    },
    {
      id: 'al-3',
      equipmentId: 'eq-007',
      equipment: 'Motor #101',
      sector: 'Laminação',
      title: 'Revisão próxima',
      metricBadge: 'Em 3 dias',
      message: 'Revisão preventiva programada em 3 dias',
      time: '08:30',
      severity: 'warning',
      acknowledged: false,
      iconKind: 'calendar',
      currentValue: 3,
      limitValue: 5,
      unit: 'dias',
      deltaLabel: 'Manutenção preventiva em 3 dias',
    },
    {
      id: 'al-4',
      equipmentId: 'eq-003',
      equipment: 'Bomba #03',
      sector: 'Circuito Hidráulico',
      title: 'Bateria do sensor baixa',
      metricBadge: '18%',
      message: 'Bateria do sensor sem fio em 18%',
      time: '07:15',
      severity: 'info',
      acknowledged: false,
      iconKind: 'battery',
      currentValue: 18,
      limitValue: 25,
      unit: '%',
      deltaLabel: '7% abaixo do limite recomendado',
    },
    {
      id: 'al-5',
      equipmentId: 'eq-008',
      equipment: 'Bomba #08',
      sector: 'Refrigeração',
      title: 'Operação normalizada',
      metricBadge: '74,1 °C',
      message: 'Temperatura estabilizada após ciclo de limpeza',
      time: '06:40',
      severity: 'info',
      acknowledged: true,
      iconKind: 'pulse',
      currentValue: 74.1,
      limitValue: 84,
      unit: '°C',
      deltaLabel: '9,9 °C abaixo do limite',
    },
  ]);

  protected readonly alerts = computed<readonly AlertItem[]>(() => {
    if (this.demoData()) return this.demoAlerts();
    return (this.unitSnapshot()?.alerts ?? []).map((alert) => {
      const id = `api-${alert.id}`;
      const temperature = alert.metric === 'temperatureC';
      const label = temperature ? 'Temperatura' : 'Vibração';
      const unit = temperature ? '°C' : 'mm/s';
      const valText = `${this.number(alert.value, 1)} ${unit}`;
      return {
        id,
        equipmentId: alert.assetId,
        equipment: this.assetName(alert.assetId),
        title: temperature ? 'Temperatura acima do limite' : 'Vibração acima do limite',
        metricBadge: valText,
        time: this.sensorTime(alert.openedAt),
        openedAt: alert.openedAt,
        closedAt: alert.closedAt,
        source: alert.source,
        message: `${label}: ${this.number(alert.value, 2)} ${unit} · Limite: ${this.number(alert.threshold, 2)} ${unit}${alert.closedAt === null ? '' : ' · Normalizado'}${alert.source === 'simulator' ? ' · Simulador' : ''}`,
        severity: temperature ? 'critical' : 'warning',
        acknowledged: this.readAlertIds().has(id),
        iconKind: temperature ? 'alert-triangle' : 'pulse',
        currentValue: alert.value,
        limitValue: alert.threshold,
        unit,
      };
    });
  });
  protected readonly linkedAlertOrderIds = computed(() => {
    const storedOrders = this.maintenanceOrders.items();
    const knownOrders = new Set(storedOrders.map((order) => order.id));
    const candidates = [...storedOrders, ...this.visits().filter((visit) => !knownOrders.has(visit.id))];
    const links = new Map<string, string>();
    for (const alert of this.alerts()) {
      const context = this.alertContext(alert);
      const link = candidates.find((candidate) => {
        const saved = candidate.alertContext;
        if (!saved) return false;
        if (saved.occurrenceKey) return saved.occurrenceKey === context.occurrenceKey;
        // Older orders stored the evidence without the occurrence identifier.
        return saved.equipment === context.equipment && saved.source === context.source &&
          saved.title === context.title && saved.openedAt === context.openedAt &&
          saved.demoTime === context.demoTime && saved.unit === context.unit &&
          saved.value === context.value && saved.limit === context.limit;
      });
      if (link) links.set(alert.id, link.id);
    }
    return links;
  });
  private readonly telemetryQuery = computed(() =>
    new URLSearchParams({
      unitId: this.selectedPlant().id,
      assetId: this.activeAsset().id,
      range: this.activeNav() === 'monitoramento' ? this.monitorRange() : this.activeNav() === 'analises' ? this.analysisPeriod() : this.selectedRange(),
      ...(this.activeNav() === 'analises' ? { analysis: '1' } : {}),
      ...(this.activeNav() === 'monitoramento' ? { cadence: '1' } : {}),
    }).toString(),
  );
  private readonly chartSnapshot = computed(() => {
    const snapshot = this.unitSnapshot();
    const query = new URLSearchParams(this.telemetryQuery());
    return snapshot?.assetId === query.get('assetId') && snapshot?.range === query.get('range')
      ? snapshot
      : null;
  });
  protected readonly sensorHistory = computed(() => this.chartSnapshot()?.history ?? []);
  protected readonly sensorChartGaps = computed(() => this.chartSnapshot()?.chartGaps ?? []);
  protected readonly hasSensorHistory = computed(() => this.sensorHistory().length > 0);
  protected readonly observedIntervalMs = computed(() => {
    const snapshot = this.unitSnapshot();
    return snapshot?.assetId === this.activeAsset().id ? snapshot.observedIntervalMs : undefined;
  });

  constructor() {
    const navigation = this.route.data.subscribe(data => {
      const tab = data['tab'] ?? 'dashboard';
      if (tab !== this.activeNav()) this.selectNav(tab, false);
    });
    this.destroyRef.onDestroy(() => navigation.unsubscribe());
    effect(() => {
      if (!this.telemetryReady()) return;
      const query = this.telemetryQuery();
      untracked(() => void this.refreshTelemetry(query));
    });
    // Run live timers strictly in the browser after hydration so SSR prerendering never hangs
    afterNextRender(() => {
      void this.account.refresh().catch(() => {});
      const p = loadStoredPreferences(this.selectedPlant().id);
      this.applyPreferences(p);
      this.selectedPlant.set(this.plantUnits.find(u => u.id === p.defaultUnitId) ?? this.plantUnits[0]);
      try {
        if (localStorage.getItem(SETTINGS_STORAGE_KEY)) {
          this.demoTempLimit.set(p.tempCriticalLimit);
          this.demoVibLimit.set(p.vibCriticalLimit);
        }
      } catch { /* The default thresholds remain available. */ }
      this.telemetryReady.set(true);
      this.nowDate.set(new Date());
      const timerId = window.setInterval(() => {
        const now = new Date();
        this.nowDate.set(now);
        if (this.account.user() && Date.now() - this.lastActivity >=
            { '60m':1, '4h':4, '8h':8 }[this.preferences().sessionTimeout] * 3600000) {
          this.touchSession();
          void this.account.submit('logout',{}).then(() => this.account.user.set(null)).catch(() => {
            this.feedback.set('Não foi possível encerrar a sessão automaticamente.');
          });
        }

        if (!this.isLiveStreaming()) {
          this.secondsSinceLastSample.update((s) => s + 1);
          return;
        }

        this.tickCounter += 1;
        if (this.tickCounter % this.updateIntervalSec() === 0) {
          if (this.telemetryMode() === 'demo') {
            this.stepLiveSimulation(now);
            this.secondsSinceLastSample.set(0);
          } else {
            void this.refreshTelemetry(this.telemetryQuery());
          }
        } else {
          this.secondsSinceLastSample.update((s) => s + 1);
        }
      }, 1000);

      this.destroyRef.onDestroy(() => {
        window.clearInterval(timerId);
        this.pendingTelemetry?.controller.abort();
      });
    });
  }

  private async refreshTelemetry(query: string): Promise<void> {
    if (this.telemetryMode() === 'demo' || this.pendingTelemetry?.query === query) return;
    this.pendingTelemetry?.controller.abort();
    const pending = { query, controller: new AbortController() };
    this.pendingTelemetry = pending;
    try {
      const snapshot = await fetchTelemetry(
        query,
        AbortSignal.any([pending.controller.signal, AbortSignal.timeout(5000)]),
      );
      if (this.pendingTelemetry !== pending || query !== this.telemetryQuery()) return;
      const receivedAt = Date.now();
      this.snapshotReceivedAt.set(receivedAt);
      this.sampleTime.set(snapshot.sampledAt ?? receivedAt);
      this.snapshot.set(snapshot);
      if (snapshot.mode === 'demo') {this.restoreEquipment(); this.loadScopedSeriesForAsset(this.activeAsset());}
      this.telemetryMode.set(snapshot.mode);
      this.telemetryFailed.set(false);
    } catch {
      if (this.pendingTelemetry === pending && !pending.controller.signal.aborted)
        this.telemetryFailed.set(true);
    } finally {
      if (this.pendingTelemetry === pending) this.pendingTelemetry = undefined;
    }
  }

  private sensorTime(timestamp: number): string {
    return new Date(timestamp).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    });
  }

  protected readingCaption(assetId: string): string {
    const sample = this.latestReadings().get(assetId);
    if (!sample) return 'Aguardando leituras do equipamento';
    const time = new Date(sample.recordedAt).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'medium',
      timeZone: 'America/Sao_Paulo',
    });
    return `${sample.source === 'simulator' ? 'Simulador externo' : 'Sensor'} · ${time}`;
  }

  private sensorSamples(metric: 'temperatureC' | 'vibrationMms'): TelemetrySample[] {
    return this.sensorHistory().map((sample) => ({
      timestamp: this.sensorTime(sample.recordedAt),
      value: sample[metric],
    }));
  }

  // Computed Header Clock & Badge Signals
  protected readonly formattedClock = computed(() => {
    const p = this.preferences();
    const date = this.nowDate();
    const [y,m,d] = this.today().split('-');
    const dateLabel = p.dateFormat === 'AAAA-MM-DD' ? this.today() : p.dateFormat === 'MM/DD/AAAA' ? [m,d,y].join('/') : [d,m,y].join('/');
    const timeLabel = date.toLocaleTimeString(p.language,{timeZone:p.timezone, hour12:false});
    return {dateLabel,timeLabel,shortTime:timeLabel.slice(0,5)};
  });

  protected readonly unacknowledgedAlertsCount = computed<number>(
    () => this.alerts().filter((a) => isAlertActive(a) && !a.acknowledged).length,
  );

  protected readonly navItems = computed<readonly NavItem[]>(() => {
    const unread = this.preferences().notifyInApp ? this.unacknowledgedAlertsCount() : 0;
    return [
      { id: 'dashboard', label: 'Dashboard', icon: 'home' },
      { id: 'equipamentos', label: 'Equipamentos', icon: 'gear' },
      { id: 'monitoramento', label: 'Monitoramento', icon: 'monitor' },
      { id: 'analises', label: 'Análises', icon: 'chart' },
      { id: 'alertas', label: 'Alertas', icon: 'bell', badge: unread > 0 ? unread : undefined },
      { id: 'manutencao', label: 'Manutenção', icon: 'wrench' },
      { id: 'relatorios', label: 'Relatórios', icon: 'doc' },
      { id: 'integracoes', label: 'Integrações', icon: 'network' },
      { id: 'configuracoes', label: 'Configurações', icon: 'settings' },
    ];
  });

  protected readonly systemStatusLabel = computed<string>(() =>
    this.isLiveStreaming() ? 'Sistema Online' : 'Tempo Real Pausado',
  );

  protected readonly liveUpdateText = computed<string>(() => {
    if (!this.isLiveStreaming()) {
      return `Pausado (${this.secondsSinceLastSample()}s)`;
    }
    const sec = this.secondsSinceLastSample();
    return sec <= 1 ? 'Atualizado agora' : `Atualizado há ${sec}s`;
  });

  protected readonly notificationsAriaLabel = computed<string>(
    () => `Notificações (${this.unacknowledgedAlertsCount()} alertas ativos)`,
  );

  protected readonly rangeLabel = computed<string>(() => this.rangeLabels[this.selectedRange()]);
  protected readonly isVoiceListening = signal<boolean>(false);

  protected readonly quickShortcuts = [
    { id: 'motor-102', label: 'Motor #102', icon: 'bolt', tone: 'amber' },
    { id: 'bomba-03', label: 'Bomba #03', icon: 'pump-chip', tone: 'cyan' },
    { id: 'setor-utilidades', label: 'Setor de Utilidades', icon: 'factory', tone: 'steel' },
    { id: 'relatorios', label: 'Relatórios', icon: 'report-chip', tone: 'gold' },
    { id: 'anomalias', label: 'Anomalias', icon: 'trend-up', tone: 'emerald' },
  ] as const;

  // Search Quick-Matches Dropdown
  protected readonly quickSearchMatches = computed<readonly EquipmentAsset[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) {
      return [];
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return this.fleetAssets()
      .filter((asset) => {
        const extra = asset.id === 'eq-102' ? 'motor utilidades' : '';
        const haystack =
          `${asset.code} ${asset.name} ${asset.sector} ${asset.id} ${extra}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      })
      .slice(0, 5);
  });

  // Live Computed Fleet Aggregations & KPI Cards
  protected readonly fleetSummary = computed(() => {
    const list = this.fleetAssets();
    const total = list.length;
    const operational = list.filter((a) => a.health === 'operational').length;
    const anomaly = list.filter((a) => a.health === 'anomaly').length;
    const maintenance = list.filter((a) => a.health === 'maintenance').length;
    const offline = list.filter((a) => a.health === 'offline').length;
    const avgUptime = total > 0 ? list.reduce((sum, a) => sum + a.uptimePct, 0) / total : 99.2;
    const totalPowerKw = list.reduce((sum, a) => sum + a.powerKw, 0);
    const avgEfficiency =
      total > 0 ? list.reduce((sum, a) => sum + a.efficiencyPct, 0) / total : 95;

    return {
      total,
      operational,
      anomaly,
      maintenance,
      offline,
      avgUptime,
      totalPowerKw,
      avgEfficiency,
    };
  });

  protected readonly kpiCardsView = computed<readonly KpiCardView[]>(() => {
    const summary = this.fleetSummary();
    const cards: readonly KpiCardData[] = [
      {
        id: 'kpi-monitored',
        filterHealth: 'all',
        value: String(summary.total),
        labelLines: ['Equipamentos', 'Monitorados'],
        trendText: '↑ +0.8%',
        trendTone: 'positive',
        theme: 'blue',
        icon: 'factory',
        iconBoxClass: 'blue',
        strokeColor: 'var(--accent-blue)',
        gradientId: 'kpiBlueFill',
        fillTopOpacity: 0.34,
        series: this.kpiMonitoredWave(),
      },
      {
        id: 'kpi-operational',
        filterHealth: 'operational',
        value: String(summary.operational),
        labelLines: ['Operacionais'],
        trendText: summary.operational === summary.total ? '↑ +8.3%' : '↑ +0.0%',
        trendTone: 'positive',
        theme: 'green',
        icon: 'check-ring',
        iconBoxClass: 'green-ring',
        strokeColor: 'var(--accent-green)',
        gradientId: 'kpiGreenFill',
        fillTopOpacity: 0.35,
        series: this.kpiOperationalWave(),
      },
      {
        id: 'kpi-anomaly',
        filterHealth: 'anomaly',
        value: String(summary.anomaly),
        labelLines: ['Com Anomalia'],
        trendText: summary.anomaly > 0 ? `↑ +${(summary.anomaly * 0.8).toFixed(1)}%` : '▼ 0.0%',
        trendTone: summary.anomaly > 0 ? 'amber' : 'positive',
        theme: 'amber',
        icon: 'alert-triangle',
        iconBoxClass: 'amber-tri',
        strokeColor: 'var(--accent-orange)',
        gradientId: 'kpiAmberFill',
        fillTopOpacity: 0.32,
        series: this.kpiAnomalyWave(),
      },
      {
        id: 'kpi-availability',
        filterHealth: this.demoData() ? 'all' : 'offline',
        value: this.demoData() ? `${summary.avgUptime.toFixed(1)}%` : String(summary.offline),
        labelLines: [this.demoData() ? 'Disponibilidade' : 'Sem sinal'],
        trendText: '↑ +0.1%',
        trendTone: 'positive',
        theme: 'cyan',
        icon: 'clock-ring',
        iconBoxClass: 'cyan-ring',
        strokeColor: 'var(--accent-teal)',
        gradientId: 'kpiCyanFill',
        fillTopOpacity: 0.34,
        series: this.kpiAvailabilityWave(),
      },
    ];

    return cards.map((card) => {
      const { linePath, areaPath } = buildSmoothWavePaths(card.series, 260, 40, 11, 6);
      return { ...card, linePath, areaPath };
    });
  });

  // Live Telemetry Charts (Temperatura & Vibração)
  protected readonly telemetryChartsView = computed<readonly TelemetryChartView[]>(() => {
    const range = this.selectedRange();
    const demo = this.demoData();
    const tempAll = demo ? this.liveTempSamples() : this.sensorSamples('temperatureC');
    const vibAll = demo ? this.liveVibSamples() : this.sensorSamples('vibrationMms');

    const sliceCount = demo && range === '12h' ? 18 : tempAll.length;
    const tempWindow = tempAll.slice(-sliceCount);
    const vibWindow = vibAll.slice(-sliceCount);

    const labelCount = Math.min(6, tempWindow.length);
    const xLabels = Array.from(
      { length: labelCount },
      (_, i) =>
        tempWindow[Math.round((i * (tempWindow.length - 1)) / Math.max(1, labelCount - 1))]
          .timestamp,
    );
    const tempMin = demo ? 40 : Math.floor(Math.min(40, ...tempAll.map((s) => s.value)) / 10) * 10;
    const tempMax = demo ? 100 : Math.ceil(Math.max(100, ...tempAll.map((s) => s.value)) / 10) * 10;
    const vibMax = demo ? 8 : Math.ceil(Math.max(8, ...vibAll.map((s) => s.value)) / 2) * 2;
    const asset = this.activeAsset();

    const latestTemp = tempWindow[tempWindow.length - 1]?.value ?? 78.5;
    const baselineTemp = demo ? 76.74 : Math.abs(tempWindow[0]?.value) || 1;
    const tempDeltaPct =
      ((latestTemp - (demo ? baselineTemp : (tempWindow[0]?.value ?? latestTemp))) / baselineTemp) *
      100;
    const tempDeltaSign = tempDeltaPct >= 0 ? '▲ +' : '▼ ';

    const latestVib = vibWindow[vibWindow.length - 1]?.value ?? 4.8;
    const baselineVib = demo ? 4.815 : (vibWindow[0]?.value ?? latestVib);
    const vibDeltaPct = baselineVib ? ((latestVib - baselineVib) / baselineVib) * 100 : 0;
    const vibDeltaSign = vibDeltaPct >= 0 ? '▲ +' : '▼ ';

    const tempChart = buildTelemetryChartView({
      id: 'telemetry-temp',
      kind: 'temp',
      title: 'Temperatura (°C)',
      ariaLabel: 'Gráfico interativo de Temperatura em tempo real',
      unit: '°C',
      yMin: tempMin,
      yMax: tempMax,
      yTicks: Array.from({ length: 7 }, (_, i) =>
        Math.round(tempMax - ((tempMax - tempMin) * i) / 6),
      ),
      yLabelX: 26,
      warningThreshold: demo ? 83 : asset.tempLimit - 3,
      criticalThreshold: demo ? this.tempCriticalLimit() : asset.tempLimit,
      strokeColor: 'var(--accent-orange)',
      areaGradientId: 'tempAreaGrad',
      areaStartColor: 'var(--accent-orange)',
      areaMidColor: 'var(--accent-orange)',
      glowFilterId: 'orangeLineGlow',
      dotHaloColor: 'rgba(251, 146, 60, 0.35)',
      dotFillColor: '#fff7ed',
      dotStrokeColor: 'var(--accent-orange)',
      currentValue: latestTemp.toFixed(1),
      deltaText: `${tempDeltaSign}${tempDeltaPct.toFixed(1)}%`,
      deltaTone: tempDeltaPct <= 0 ? 'green' : 'orange',
      xLabels,
      samples: tempWindow,
    });

    const vibChart = buildTelemetryChartView({
      id: 'telemetry-vib',
      kind: 'vib',
      title: 'Vibração (mm/s)',
      ariaLabel: 'Gráfico interativo de Vibração em tempo real',
      unit: 'mm/s',
      yMin: 0,
      yMax: vibMax,
      yTicks: [vibMax, vibMax * 0.75, vibMax * 0.5, vibMax * 0.25, 0],
      yLabelX: 24,
      warningThreshold: demo ? 5.2 : asset.vibLimit - 0.5,
      criticalThreshold: demo ? this.vibCriticalLimit() : asset.vibLimit,
      strokeColor: 'var(--accent-teal)',
      areaGradientId: 'vibAreaGrad',
      areaStartColor: '#06b6d4',
      areaMidColor: '#0284c7',
      glowFilterId: 'cyanLineGlow',
      dotHaloColor: 'rgba(34, 211, 238, 0.36)',
      dotFillColor: '#ecfeff',
      dotStrokeColor: '#06b6d4',
      currentValue: latestVib.toFixed(1),
      deltaText: `${vibDeltaSign}${vibDeltaPct.toFixed(1)}%`,
      deltaTone: vibDeltaPct <= 0 ? 'green' : 'orange',
      xLabels,
      samples: vibWindow,
    });

    const powerWindow = this.livePowerSamples().slice(demo && range === '12h' ? -18 : 0);
    const powerMax = Math.ceil(Math.max(10, ...powerWindow.map((s) => s.value)) / 10) * 10;
    const loadChart = buildTelemetryChartView({
      id: 'telemetry-load',
      kind: 'load',
      title: 'Carga (kW)',
      ariaLabel: 'Carga do equipamento',
      unit: 'kW',
      yMin: 0,
      yMax: powerMax,
      yTicks: [powerMax, powerMax * 0.75, powerMax * 0.5, powerMax * 0.25, 0],
      yLabelX: 24,
      warningThreshold: Infinity,
      criticalThreshold: Infinity,
      currentValue: powerWindow[powerWindow.length - 1].value.toFixed(1),
      deltaText: '',
      deltaTone: 'green',
      strokeColor: 'var(--accent-violet)',
      areaGradientId: 'loadGrad',
      areaStartColor: '#9d76ec',
      areaMidColor: '#8064b0',
      glowFilterId: 'loadGlow',
      dotHaloColor: '#a98ade',
      dotFillColor: '#e2d8ff',
      dotStrokeColor: '#986df2',
      xLabels,
      samples: powerWindow,
    });
    return [tempChart, vibChart, loadChart];
  });

  // Live Equipment Status Donut Slices & Hover View
  protected readonly equipmentStatusSlices = computed<readonly EquipmentStatusSlice[]>(() => {
    const summary = this.fleetSummary();
    const total = summary.total || 12;

    // Preserve exact 92% / 5% / 3% baseline when 11 operational + 1 anomaly, and react dynamically when fleet changes
    const isDefaultState =
      summary.operational === 11 &&
      summary.anomaly === 1 &&
      summary.maintenance === 0 &&
      summary.offline === 0;

    const opPct = isDefaultState ? 92 : Math.round((summary.operational / total) * 100);
    const maintCount = summary.maintenance + summary.anomaly;
    const maintPct = isDefaultState
      ? 5
      : Math.max(0, Math.min(100 - opPct, Math.round((maintCount / total) * 100)));
    const offPct = isDefaultState ? 3 : Math.max(0, 100 - opPct - maintPct);

    return [
      {
        id: 'status-operational',
        healthKey: 'operational',
        label: 'Operacionais',
        count: summary.operational,
        percentage: opPct,
        stroke: 'url(#donutGreenGrad)',
        dotTone: 'green',
        hasGlow: true,
      },
      {
        id: 'status-maintenance',
        healthKey: 'maintenance',
        label: 'Em Manutenção',
        count: maintCount,
        percentage: maintPct,
        stroke: 'var(--accent-orange)',
        dotTone: 'amber',
      },
      {
        id: 'status-unavailable',
        healthKey: 'offline',
        label: 'Indisponíveis',
        count: summary.offline,
        percentage: offPct,
        stroke: '#ef4444',
        dotTone: 'red',
      },
    ];
  });

  protected readonly donutChartView = computed<DonutChartView>(() =>
    buildDonutChartView(this.equipmentStatusSlices(), 52, 2.8),
  );

  protected readonly activeDonutHighlight = computed<DonutArcView | null>(() => {
    const hoveredId = this.hoveredDonutSliceId();
    if (!hoveredId) {
      return null;
    }
    return this.donutChartView().arcs.find((a) => a.id === hoveredId) ?? null;
  });

  // Live Performance Metrics (Potência Atual kW & Eficiência %)
  protected readonly performanceMetricsView = computed<readonly PerformanceMetricView[]>(() => {
    const summary = this.fleetSummary();
    const powerDelta = ((summary.totalPowerKw - 308.3) / 308.3) * 100;
    const effDelta = summary.avgEfficiency - 94.5;

    const metrics: readonly PerformanceMetricData[] = [
      {
        id: 'perf-power',
        icon: 'bolt',
        label: 'Potência Atual',
        value: `${Math.round(summary.totalPowerKw)} kW`,
        deltaText: `${powerDelta >= 0 ? '↑ +' : '▼ '}${powerDelta.toFixed(1)}%`,
        deltaTone: 'positive',
        strokeColor: 'var(--accent-teal)',
        gradientId: 'powerWaveGrad',
        series: this.powerSparkSeries(),
      },
      {
        id: 'perf-efficiency',
        icon: 'leaf',
        label: 'Eficiência',
        value: `${Math.round(summary.avgEfficiency)}%`,
        deltaText: `${effDelta >= 0 ? '↑ +' : '▼ '}${effDelta.toFixed(1)}%`,
        deltaTone: 'positive',
        strokeColor: 'var(--accent-green)',
        gradientId: 'effWaveGrad',
        series: this.efficiencySparkSeries(),
      },
    ];

    return metrics.map((metric) => {
      const { linePath, areaPath } = buildSmoothWavePaths(metric.series, 150, 26, 8, 4);
      return { ...metric, linePath, areaPath };
    });
  });

  // Live Anomaly Hero Card & Diagnostics computed from Motor #102 (or active anomalous asset)
  protected readonly primaryAnomalyAsset = computed<EquipmentAsset>(() => {
    const list = this.fleetAssets();
    return (
      list.find((a) => a.health === 'anomaly') ?? list.find((a) => a.id === 'eq-102') ?? list[0]
    );
  });

  protected readonly inspectedAssetId = signal<string>('eq-102');

  protected readonly inspectedAsset = computed<EquipmentAsset>(() => {
    const id = this.inspectedAssetId();
    return this.fleetAssets().find((a) => a.id === id) ?? this.primaryAnomalyAsset();
  });

  private computeAsset3dTelemetry(asset: EquipmentAsset): PumpLiveTelemetryInput {
    const loadRatio = Math.max(0.32, asset.powerKw / 48.0);
    const flowRateM3h = roundCoord(184.6 * loadRatio * (asset.efficiencyPct / 89.4));
    const headPressureBar = roundCoord(6.42 * (0.85 + 0.15 * loadRatio));
    const rpm = Math.max(600, Math.round(2940 + (asset.powerKw - 48.0) * 7));

    return {
      temperatureC: asset.temperature,
      vibrationMms: asset.vibration,
      powerKw: asset.powerKw,
      efficiencyPct: asset.efficiencyPct,
      currentAmp: asset.currentAmp,
      flowRateM3h,
      headPressureBar,
      rpm,
      isAnomaly: asset.health === 'anomaly',
    };
  }

  protected readonly activeAsset3dTelemetry = computed<PumpLiveTelemetryInput>(() =>
    this.computeAsset3dTelemetry(this.activeAsset()),
  );

  protected readonly pump3dTelemetry = computed<PumpLiveTelemetryInput>(() =>
    this.computeAsset3dTelemetry(this.inspectedAsset()),
  );

  protected readonly pumpTechnicalDatasheet = computed<readonly PumpTechnicalSpecGroup[]>(() => {
    const asset = this.inspectedAsset();
    return getAsset3dCatalogEntry(
      asset.modelId ?? asset.id,
      asset.code,
      asset.name,
      this.pump3dTelemetry(),
      asset.tempLimit,
    ).datasheet;
  });

  protected readonly anomalyAlert = computed<AnomalyAlertView>(() => {
    const asset = this.primaryAnomalyAsset();
    const isResolved = asset.health !== 'anomaly';

    return {
      isResolved,
      title: isResolved ? 'Estabilização Ativa' : 'Anomalia Detectada',
      equipment: asset.code,
      severityBadge: isResolved ? 'Em Resfriamento' : 'Alerta Crítico',
      imageUrl: '/images/motor-anomaly.jpg',
      imageAlt: `Visualização 3D do ${asset.code}`,
      description: isResolved
        ? 'Ventilação auxiliar acionada — temperatura retornando à faixa nominal.'
        : 'Possível superaquecimento acima do limite operacional.',
      ctaLabel: 'Ficha Técnica & Inspeção 3D',
      modalTitle: `Inspeção 3D & Especificações — ${asset.code}`,
      recommendation: !this.demoData()
        ? 'Limites de temperatura e vibração definidos no cadastro do ativo.'
        : isResolved
          ? 'Fluxo térmico estabilizado. Você pode reativar a carga nominal ou simular novo teste de estresse térmico.'
          : 'Recomendação preditiva: acionar resfriamento forçado traseiro e inspecionar rolamento LA.',
      actionLabel: isResolved ? 'Simular Nova Anomalia' : 'Acionar Resfriamento Forçado',
      closeAriaLabel: 'Fechar diagnóstico',
      diagnostics: [
        {
          id: 'diag-temp',
          label: 'Temperatura Carcaça',
          value: `${this.equipmentNumber(asset.temperature)} °C`,
          limitNote: `Limite operacional: ${asset.tempLimit.toFixed(1)} °C`,
          isWarning: asset.temperature > asset.tempLimit,
        },
        {
          id: 'diag-vib',
          label: 'Vibração Axial',
          value: `${this.equipmentNumber(asset.vibration, 2)} mm/s`,
          limitNote: `Faixa nominal: < ${asset.vibLimit.toFixed(1)} mm/s`,
          isWarning: asset.vibration > asset.vibLimit,
        },
        {
          id: 'diag-curr',
          label: 'Corrente Fase B',
          value: `${asset.currentAmp.toFixed(1)} A`,
          limitNote: `${asset.powerKw.toFixed(1)} kW • Eficiência ${asset.efficiencyPct.toFixed(1)}%`,
        },
      ],
    };
  });

  // Filtered Views for Alerts & Fleet Sub-Views
  protected readonly filteredAlerts = computed<readonly AlertItem[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const sev = this.alertSeverityFilter();

    return this.alerts().filter((item) => {
      if (sev !== 'all' && item.severity !== sev) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        item.equipment.toLowerCase().includes(query) || item.message.toLowerCase().includes(query)
      );
    });
  });

  protected readonly dashboardAlertsPreview = computed<readonly AlertItem[]>(() =>
    this.alerts().slice(0, 3),
  );

  protected readonly equipmentHealthLabels: Record<EquipmentHealth, string> = {
    operational: 'Operacional',
    anomaly: 'Crítico',
    maintenance: 'Em manutenção',
    offline: 'Offline',
  };
  protected equipmentNumber(value: number, decimals = 1): string {
    return Number.isFinite(value) ? value.toFixed(decimals).replace('.', ',') : '—';
  }

  private restoreEquipment(): void {
    const base = this.demoFleet().filter((asset) => !asset.modelId);
    this.demoFleet.set([...base, ...loadDemoEquipment(this.selectedPlant().id)]);
  }

  protected addEquipment(asset: EquipmentAsset): void {
    this.demoFleet.update((assets) => [...assets, asset]);
  }

  protected selectEquipment(asset: EquipmentAsset): void {
    if (this.selectedAssetScope() === asset.id) return;
    this.selectedAssetScope.set(asset.id);
    this.loadScopedSeriesForAsset(asset);
  }

  protected openEquipmentMonitoring(asset: EquipmentAsset): void {
    this.selectEquipment(asset);
    this.selectNav('monitoramento');
  }

  // =========================================================================
  // REAL-TIME PHYSICS & TELEMETRY SIMULATION STEP
  // =========================================================================
  protected stepLiveSimulation(timestampDate: Date = new Date()): void {
    if (!this.demoData()) return;
    const timeParts = formatDateTimeParts(timestampDate);
    const scope = this.selectedAssetScope();

    // 1. Update each of the 12 industrial assets with realistic bounded mean-reverting fluctuations
    const updatedFleet = this.fleetAssets().map((asset) => {
      const targetTemp =
        asset.health === 'anomaly' ? 91.5 : asset.health === 'maintenance' ? 74.0 : 76.8;
      const tempDrift = (targetTemp - asset.temperature) * 0.22 + (Math.random() - 0.49) * 1.15;
      const nextTemp = roundCoord(Math.min(97.5, Math.max(62.0, asset.temperature + tempDrift)));

      const targetVib = asset.health === 'anomaly' ? 5.05 : 4.55;
      const vibDrift = (targetVib - asset.vibration) * 0.25 + (Math.random() - 0.5) * 0.34;
      const nextVib = roundCoord(Math.min(7.2, Math.max(2.1, asset.vibration + vibDrift)));

      const powerJitter = (Math.random() - 0.5) * 1.6;
      const nextPower = roundCoord(Math.max(5.0, Math.min(62.0, asset.powerKw + powerJitter)));

      const effJitter = (Math.random() - 0.5) * 0.35;
      const nextEff = roundCoord(Math.min(98.4, Math.max(86.0, asset.efficiencyPct + effJitter)));

      const currJitter = (Math.random() - 0.5) * 0.9;
      const nextCurr = roundCoord(Math.max(8.0, asset.currentAmp + currJitter));

      return {
        ...asset,
        temperature: nextTemp,
        vibration: nextVib,
        powerKw: nextPower,
        efficiencyPct: nextEff,
        currentAmp: nextCurr,
      };
    });

    this.demoFleet.set(updatedFleet);
    this.sampleTime.set(timestampDate.getTime());

    // 2. Determine next Temperature & Vibration sample (either selected equipment or plant telemetry)
    const scopedAsset = scope === 'all' ? null : (updatedFleet.find((a) => a.id === scope) ?? null);

    const prevTemp = this.liveTempSamples()[this.liveTempSamples().length - 1]?.value ?? 78.5;
    const nextChartTemp = scopedAsset
      ? scopedAsset.temperature
      : roundCoord(
          Math.min(
            93.5,
            Math.max(68.0, prevTemp + (79.0 - prevTemp) * 0.2 + (Math.random() - 0.48) * 1.9),
          ),
        );

    const prevVib = this.liveVibSamples()[this.liveVibSamples().length - 1]?.value ?? 4.8;
    const nextChartVib = scopedAsset
      ? scopedAsset.vibration
      : roundCoord(
          Math.min(
            6.8,
            Math.max(2.6, prevVib + (4.8 - prevVib) * 0.22 + (Math.random() - 0.5) * 0.42),
          ),
        );

    // Update the current bucket between samples so a fast refresh preserves the daily history.
    const advance = timestampDate.getTime() >= this.nextHistorySample;
    if (advance) this.nextHistorySample = timestampDate.getTime() + sampleIntervalMs;
    const updateWindow = (samples: readonly TelemetrySample[], value: number) => [
      ...(advance ? samples.slice(1) : samples.slice(0, -1)),
      { timestamp: timeParts.shortTime, value },
    ];
    this.liveTempSamples.update((samples) => updateWindow(samples, nextChartTemp));
    this.liveVibSamples.update((samples) => updateWindow(samples, nextChartVib));
    this.livePowerSamples.update((samples) =>
      updateWindow(samples, scopedAsset?.powerKw ?? updatedFleet[0].powerKw),
    );

    // 3. Update rolling performance sparklines & 30-bar load histogram
    const totalPower = updatedFleet.reduce((acc, a) => acc + a.powerKw, 0);
    const avgEff = updatedFleet.reduce((acc, a) => acc + a.efficiencyPct, 0) / updatedFleet.length;

    this.powerSparkSeries.update((s) => [...s.slice(1), roundCoord(totalPower)]);
    this.efficiencySparkSeries.update((s) => [...s.slice(1), roundCoord(avgEff)]);

    const normalizedBarHeight = Math.round(
      Math.min(96, Math.max(28, ((totalPower - 275) / 70) * 70 + 25 + (Math.random() - 0.5) * 26)),
    );
    this.barSeq += 1;
    this.performanceBars.update((bars) => [
      ...bars.slice(1),
      {
        id: this.barSeq,
        heightPct: normalizedBarHeight,
        powerKw: roundCoord(totalPower),
        efficiencyPct: roundCoord(avgEff),
        timestamp: timeParts.timeLabel,
      },
    ]);

    // 4. Gently shift KPI sparklines so cards breathe with real telemetry
    this.kpiMonitoredWave.update((w) => [
      ...w.slice(1),
      Math.round(Math.min(62, Math.max(20, (w[w.length - 1] ?? 48) + (Math.random() - 0.48) * 7))),
    ]);
    this.kpiOperationalWave.update((w) => [
      ...w.slice(1),
      Math.round(Math.min(62, Math.max(20, (w[w.length - 1] ?? 46) + (Math.random() - 0.48) * 6))),
    ]);
    this.kpiAnomalyWave.update((w) => [
      ...w.slice(1),
      Math.round(Math.min(55, Math.max(16, (w[w.length - 1] ?? 31) + (Math.random() - 0.5) * 6))),
    ]);
    this.kpiAvailabilityWave.update((w) => [
      ...w.slice(1),
      Math.round(Math.min(62, Math.max(24, (w[w.length - 1] ?? 49) + (Math.random() - 0.48) * 5))),
    ]);

    // 5. Threshold-driven automatic live alert generation
    if (nextChartTemp >= this.tempCriticalLimit()) {
      this.pushAlertIfDistinct({
        equipmentId: scopedAsset?.id ?? 'eq-102',
        equipment: scopedAsset?.code ?? 'Motobomba #102',
        currentValue: nextChartTemp, limitValue:this.tempCriticalLimit(), unit:'°C',
        message: `Pico térmico: ${nextChartTemp.toFixed(1)} °C`,
        time: timeParts.shortTime,
        severity: 'critical',
      });
    } else if (nextChartVib >= this.vibCriticalLimit()) {
      this.pushAlertIfDistinct({
        equipmentId: scopedAsset?.id ?? 'eq-003',
        equipment: scopedAsset?.code ?? 'Bomba #03',
        currentValue:nextChartVib, limitValue:this.vibCriticalLimit(), unit:'mm/s',
        message: `Vibração elevada: ${nextChartVib.toFixed(2)} mm/s`,
        time: timeParts.shortTime,
        severity: 'warning',
      });
    }
  }

  private pushAlertIfDistinct(candidate: Omit<AlertItem, 'id' | 'acknowledged'>): void {
    if (this.alerts().some(a => a.equipmentId === candidate.equipmentId &&
      a.severity === candidate.severity && (!a.acknowledged || a.time === candidate.time))) return;
    const newAlert: AlertItem = {
      ...candidate,
      id: `al-${Date.now()}-${Math.round(Math.random() * 1000)}`,
      acknowledged: false,
    };
    this.demoAlerts.update((list) => [newAlert, ...list.slice(0, 14)]);
  }

  // =========================================================================
  // INTERACTIVE UI HANDLERS
  // =========================================================================
  protected selectNav(id: NavTabId, navigate = true): void {
    const url = id === 'dashboard' ? '/' : '/' + id;
    if (navigate && this.router.config.length && this.router.url !== url) void this.router.navigateByUrl(url);
    if (typeof window !== 'undefined' && window.scrollY > 0) window.scrollTo(0, 0);
    if (id === 'equipamentos') {
      this.activeHealthFilter.set('all');
    }
    this.feedback.set('');
    this.activeNav.set(id);
    this.mobileMenu.set(false);
    this.searchQuery.set('');
    this.showNotificationsPanel.set(false);
    this.showPlantMenu.set(false);
  }

  protected onSearch(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.searchQuery.set(target.value);
      this.searchFocused.set(true);
    }
  }

  protected onSearchFocus(): void {
    this.searchFocused.set(true);
  }

  protected onSearchFocusOut(event: FocusEvent): void {
    const { currentTarget, relatedTarget } = event;
    if (
      currentTarget instanceof HTMLElement &&
      relatedTarget instanceof Node &&
      currentTarget.contains(relatedTarget)
    ) {
      return;
    }
    this.searchFocused.set(false);
  }

  protected submitSearch(event: SubmitEvent): void {
    event.preventDefault();
    const [firstMatch] = this.quickSearchMatches();
    if (firstMatch) {
      this.focusAssetFromSearch(firstMatch);
      return;
    }
    const q = this.searchQuery().trim().toLowerCase();
    if (q.includes('relat')) {
      this.selectNav('relatorios');
      return;
    }
    if (q.includes('anomalia') || q.includes('alerta')) {
      this.selectNav('equipamentos');
      this.activeHealthFilter.set('anomaly');
      return;
    }
    this.searchFocused.set(true);
  }

  protected onShortcutClick(shortcutId: (typeof this.quickShortcuts)[number]['id']): void {
    switch (shortcutId) {
      case 'motor-102': {
        const asset = this.fleetAssets().find((a) => a.id === 'eq-102');
        if (asset) this.focusAssetFromSearch(asset);
        break;
      }
      case 'bomba-03': {
        const asset = this.fleetAssets().find((a) => a.id === 'eq-003');
        if (asset) this.focusAssetFromSearch(asset);
        break;
      }
      case 'setor-utilidades': {
        const asset = this.fleetAssets().find((a) => a.id === 'eq-004') ?? this.fleetAssets()[0];
        if (asset) this.focusAssetFromSearch(asset);
        break;
      }
      case 'relatorios':
        this.selectNav('relatorios');
        break;
      case 'anomalias':
        this.selectNav('equipamentos');
        this.activeHealthFilter.set('anomaly');
        break;
    }
  }

  protected triggerAiSearch(inputEl: HTMLInputElement): void {
    const [firstMatch] = this.quickSearchMatches();
    if (firstMatch) {
      this.focusAssetFromSearch(firstMatch);
      return;
    }
    const q = this.searchQuery().trim().toLowerCase();
    if (q.includes('relat')) {
      this.selectNav('relatorios');
      return;
    }
    if (q) {
      inputEl.focus();
      this.searchFocused.set(true);
      return;
    }
    this.openAnomalyDetails();
  }

  protected triggerVoiceSearch(inputEl: HTMLInputElement): void {
    const win =
      typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
    const SpeechRec = (win?.['SpeechRecognition'] ?? win?.['webkitSpeechRecognition']) as
      | (new () => {
          lang: string;
          interimResults: boolean;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: (() => void) | null;
          onend: (() => void) | null;
          start: () => void;
        })
      | undefined;

    if (!SpeechRec || this.isVoiceListening()) {
      this.isVoiceListening.set(false);
      inputEl.focus();
      this.searchFocused.set(true);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'pt-BR';
      recognition.interimResults = false;
      this.isVoiceListening.set(true);
      recognition.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript?.trim() ?? '';
        if (transcript) {
          this.searchQuery.set(transcript);
          this.searchFocused.set(true);
          inputEl.focus();
        }
      };
      recognition.onerror = () => this.isVoiceListening.set(false);
      recognition.onend = () => this.isVoiceListening.set(false);
      recognition.start();
    } catch {
      this.isVoiceListening.set(false);
      inputEl.focus();
    }
  }

  protected focusAssetFromSearch(asset: EquipmentAsset): void {
    this.detailTab.set('Visão geral');
    this.selectedAssetScope.set(asset.id);
    this.searchFocused.set(false);
    this.selectNav('dashboard');
    this.loadScopedSeriesForAsset(asset);
  }

  protected onAssetScopeChange(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) {
      return;
    }
    const assetId = target.value;
    this.feedback.set('');
    this.selectedAssetScope.set(assetId);

    if (assetId === 'all') {
      this.liveTempSamples.set(createInitialSamples(INITIAL_TEMP_VALUES));
      this.liveVibSamples.set(createInitialSamples(INITIAL_VIB_VALUES));
      return;
    }

    const found = this.fleetAssets().find((a) => a.id === assetId);
    if (found) {
      this.loadScopedSeriesForAsset(found);
    }
  }

  private loadScopedSeriesForAsset(asset: EquipmentAsset): void {
    if (!this.demoData()) return;
    const end = this.nowDate().getTime();
    this.nextHistorySample = end + sampleIntervalMs;
    this.liveTempSamples.set(seedAssetSeries(INITIAL_TEMP_VALUES, asset.temperature, end));
    this.liveVibSamples.set(seedAssetSeries(INITIAL_VIB_VALUES, asset.vibration, end));
    this.livePowerSamples.set(seedAssetSeries(INITIAL_TEMP_VALUES, asset.powerKw, end));
  }

  protected toggleLiveStreaming(): void {
    this.isLiveStreaming.update((live) => !live);
  }

  protected setLiveStreaming(live: boolean): void {
    this.isLiveStreaming.set(live);
  }

  protected setUpdateInterval(seconds: 1 | 2 | 4): void {
    this.updateIntervalSec.set(seconds);
  }

  protected setTempCriticalLimit(limit: number): void {
    this.demoTempLimit.set(limit);
  }

  protected setVibCriticalLimit(limit: number): void {
    this.demoVibLimit.set(limit);
  }

  protected onTempLimitInput(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.demoTempLimit.set(Number(target.value));
    }
  }

  protected onVibLimitInput(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.demoVibLimit.set(Number(target.value));
    }
  }

  protected onKpiClick(filterHealth: EquipmentHealth | 'all'): void {
    if (filterHealth === 'anomaly' && this.fleetSummary().anomaly) {
      this.openAnomalyDetails();
      return;
    }
    this.selectNav('equipamentos');
    this.activeHealthFilter.set(filterHealth);
  }

  // Interactive SVG Chart Mouse Tracking
  protected onChartMouseMove(event: MouseEvent, chart: TelemetryChartView): void {
    const target = event.currentTarget;
    if (!(target instanceof SVGSVGElement)) {
      return;
    }
    const idx = findNearestPointIndex(
      event.clientX,
      target.getBoundingClientRect(),
      chart.points.length,
    );
    this.hoveredChartPoints.update((prev) => ({ ...prev, [chart.id]: idx }));
  }

  protected onChartMouseLeave(chartId: string): void {
    this.hoveredChartPoints.update((prev) => ({ ...prev, [chartId]: null }));
  }

  protected getHoveredPoint(chart: TelemetryChartView): SvgSamplePoint | null {
    const idx = this.hoveredChartPoints()[chart.id];
    if (idx === null || idx === undefined) {
      return null;
    }
    return chart.points[idx] ?? null;
  }

  // Interactive Donut & Histogram Hover
  protected onDonutHover(sliceId: string | null): void {
    this.hoveredDonutSliceId.set(sliceId);
  }

  protected onBarHover(sample: PerformanceBarSample | null): void {
    this.hoveredBarSample.set(sample);
  }

  // Anomaly Mitigation / Simulation & Alerts Management
  protected openAssetInspector(part?: PumpPartId): void {
    const current = this.activeAsset();
    this.inspectedAssetId.set(current.id);
    this.inspectedPart.set(
      part ?? (current.health === 'anomaly' ? 'seal_bearing' : 'suction_volute'),
    );
    this.showNotificationsPanel.set(false);
    this.showAnomalyModal.set(true);
    this.inspector().nativeElement.showModal();
  }

  protected openAnomalyDetails(part: PumpPartId = 'seal_bearing'): void {
    this.inspectedAssetId.set(this.primaryAnomalyAsset().id);
    this.inspectedPart.set(part);
    this.showNotificationsPanel.set(false);
    this.showAnomalyModal.set(true);
    this.inspector().nativeElement.showModal();
  }

  protected closeAnomalyDetails(): void {
    this.inspector().nativeElement.close();
  }

  protected toggleAnomalyMitigation(): void {
    if (!this.demoData()) return;
    const targetAsset = this.inspectedAsset();
    const timeStr = this.formattedClock().shortTime;

    if (targetAsset.health === 'anomaly') {
      // Mitigate overheating: switch to maintenance/cooling & lower temperature
      this.demoFleet.update((list) =>
        list.map((a) =>
          a.id === targetAsset.id
            ? { ...a, health: 'operational', temperature: 79.2, vibration: 4.3 }
            : a,
        ),
      );
      this.demoAlerts.update((list) => [
        {
          id: `al-${Date.now()}`,
          equipmentId: targetAsset.id,
          equipment: targetAsset.code,
          message: 'Resfriamento acionado — operação estabilizada',
          time: timeStr,
          severity: 'info',
          acknowledged: false,
        },
        ...list.map((item) =>
          item.equipmentId === targetAsset.id ? { ...item, acknowledged: true } : item,
        ),
      ]);
    } else {
      // Simulate thermal anomaly test
      this.demoFleet.update((list) =>
        list.map((a) =>
          a.id === targetAsset.id ? { ...a, health: 'anomaly', temperature: 92.1, vibration: 5.1 } : a,
        ),
      );
      this.demoAlerts.update((list) => [
        {
          id: `al-${Date.now()}`,
          equipmentId: 'eq-102',
          equipment: 'Motobomba #102',
          message: 'Superaquecimento crítico no selo/mancal (92.1 °C)',
          time: timeStr,
          severity: 'critical',
          acknowledged: false,
        },
        ...list,
      ]);
    }
  }

  protected toggleNotificationsPanel(): void {
    this.showNotificationsPanel.update((open) => !open);
    this.showPlantMenu.set(false);
  }

  protected togglePlantMenu(): void {
    this.showPlantMenu.update((open) => !open);
    this.showNotificationsPanel.set(false);
  }

  protected selectPlantUnit(unit: PlantUnitOption): void {
    this.feedback.set('');
    const custom = this.activeAsset().modelId;
    this.selectedPlant.set(unit);
    if (this.telemetryMode() === 'demo') this.restoreEquipment();
    if (custom) this.selectEquipment(this.fleetAssets()[0]);
    this.showPlantMenu.set(false);
  }

  protected acknowledgeAlert(alertId: string, event?: Event): void {
    event?.stopPropagation();
    if (!this.demoData()) {
      this.readAlertIds.update((ids) => new Set([...ids, alertId]));
      return;
    }
    this.demoAlerts.update((list) =>
      list.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a)),
    );
  }

  protected acknowledgeAllAlerts(): void {
    if (!this.demoData()) {
      this.readAlertIds.update((ids) => new Set([...ids, ...this.alerts().map(({ id }) => id)]));
      return;
    }
    this.demoAlerts.update((list) => list.map((a) => ({ ...a, acknowledged: true })));
  }

  protected openAlertMonitoring(alert: AlertItem): void {
    const found = this.fleetAssets().find((a) => a.id === alert.equipmentId);
    if (found) {
      this.selectEquipment(found);
    }
    this.selectNav('monitoramento');
  }

  protected openAlertMaintenance(
    alert: AlertItem,
    form: HTMLFormElement,
    dialog: HTMLDialogElement,
  ): void {
    const existingOrder = this.linkedAlertOrderIds().get(alert.id);
    if (existingOrder) {
      const target = { id: existingOrder, scope: this.scopeKey() };
      if (this.router.config.length) {
        void this.router.navigate(['/manutencao'], {
          queryParams: { ordem: target.id, contexto: target.scope },
        });
      } else {
        this.maintenanceTarget.set(target);
        this.selectNav('manutencao', false);
      }
      return;
    }
    const found = this.fleetAssets().find((a) => a.id === alert.equipmentId);
    if (!found) return;
    this.selectEquipment(found);
    this.openVisitDialog(form, dialog, this.alertContext(alert));
  }

  private alertContext(alert: AlertItem): AlertContext {
    return {
      occurrenceKey: JSON.stringify([alert.equipmentId, alert.id, alert.openedAt ?? null]),
      title: alert.title ?? alert.message,
      equipment: alert.equipment,
      source: alert.source ?? 'demo',
      openedAt: alert.openedAt,
      demoTime: this.demoData() ? alert.time : undefined,
      value: alert.currentValue,
      limit: alert.limitValue,
      unit: alert.unit,
    };
  }

  protected clearMaintenanceTarget(): void {
    this.maintenanceTarget.set(null);
  }

  protected openVisitDialog(
    form: HTMLFormElement,
    dialog: HTMLDialogElement,
    alert: AlertContext | null = null,
  ): void {
    form.reset();
    this.visitScope = this.scopeKey();
    this.visitAlert.set(alert);
    this.visitError.set('');
    dialog.showModal();
  }

  protected inspectAlertEquipment(alert: AlertItem): void {
    this.acknowledgeAlert(alert.id);
    const found = this.fleetAssets().find((a) => a.id === alert.equipmentId);
    if (found) {
      this.focusAssetFromSearch(found);
      this.showNotificationsPanel.set(false);
    }
  }

  protected updateVisit(visit: ScheduledVisitInput): void {
    const remaining = this.visits().filter(v => v.id !== visit.id);
    if (visit.date) remaining.push({ ...visit, id: visit.id ?? crypto.randomUUID() });
    this.visitStore.save(remaining.sort((a,b) => a.date.localeCompare(b.date)));
    this.feedback.set(this.visitStore.warning() ||
      (visit.date ? 'Manutenção agendada para ' + this.dateLabel(visit.date) + '.' : ''));
  }

  protected scheduleVisit(
    event: SubmitEvent,
    form: HTMLFormElement,
    dialog: HTMLDialogElement,
  ): void {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (this.visitScope !== this.scopeKey()) {
      this.visitError.set('A origem dos dados mudou. Feche e reabra o agendamento.');
      return;
    }
    const data = new FormData(form);
    const date = String(data.get('date'));
    if (date < this.today()) return;
    const context = this.visitAlert();
    const visit = {
      assetId: this.activeAsset().id, date, task: String(data.get('task')),
      ...(context ? { alertContext: context } : {}),
    };
    this.updateVisit(visit);
    dialog.close();
  }

  protected setAlertSeverityFilter(filter: 'all' | 'critical' | 'warning' | 'info'): void {
    this.alertSeverityFilter.set(filter);
  }

  protected exportTelemetryCsv(): void {
    const header =
      'Equipamento,Nome,Setor,Status,Temperatura_C,Vibracao_mms,Potencia_kW,Eficiencia_Pct\n';
    const rows = this.fleetAssets()
      .map(
        (a) =>
          `"${a.code}","${a.name}","${a.sector}","${a.health}",${Number.isFinite(a.temperature) ? a.temperature : ''},${Number.isFinite(a.vibration) ? a.vibration : ''},${a.powerKw},${a.efficiencyPct}`,
      )
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `pulso-industrial-telemetria-${Date.now()}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
