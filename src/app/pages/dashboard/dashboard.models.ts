export type NavTabId =
  | 'dashboard'
  | 'equipamentos'
  | 'monitoramento'
  | 'manutencao'
  | 'integracoes'
  | 'analises'
  | 'alertas'
  | 'relatorios'
  | 'configuracoes';

export type NavIconType =
  'home' | 'gear' | 'monitor' | 'chart' | 'bell' | 'wrench' | 'doc' | 'network' | 'settings';

export interface NavItem {
  readonly id: NavTabId;
  readonly label: string;
  readonly icon: NavIconType;
  readonly badge?: number;
}

export interface BrandConfig {
  readonly firstLine: string;
  readonly secondLine: string;
  readonly ariaLabel: string;
}

export interface PromoCardConfig {
  readonly imageUrl: string;
  readonly imageAlt: string;
  readonly title: string;
  readonly subtitleLines: readonly string[];
}

export interface PlantUnitOption {
  readonly id: string;
  readonly label: string;
  readonly cityState: string;
}

export type KpiTheme = 'blue' | 'green' | 'amber' | 'cyan';
export type KpiIconType = 'factory' | 'check-ring' | 'alert-triangle' | 'clock-ring';
export type TrendTone = 'positive' | 'amber';
export type EquipmentHealth = 'operational' | 'anomaly' | 'maintenance' | 'offline';

export interface EquipmentAsset {
  readonly modelId?: string;
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly sector: string;
  readonly health: EquipmentHealth;
  readonly temperature: number;
  readonly tempLimit: number;
  readonly vibration: number;
  readonly vibLimit: number;
  readonly powerKw: number;
  readonly efficiencyPct: number;
  readonly currentAmp: number;
  readonly uptimePct: number;
}

export interface KpiCardData {
  readonly id: string;
  readonly filterHealth: EquipmentHealth | 'all';
  readonly value: string;
  readonly labelLines: readonly string[];
  readonly trendText: string;
  readonly trendTone: TrendTone;
  readonly theme: KpiTheme;
  readonly icon: KpiIconType;
  readonly iconBoxClass: string;
  readonly strokeColor: string;
  readonly gradientId: string;
  readonly fillTopOpacity: number;
  readonly series: readonly number[];
}

export interface KpiCardView extends KpiCardData {
  readonly linePath: string;
  readonly areaPath: string;
}

export type TimeRangeKey = '24h' | '12h' | '1h';
export type TelemetryKind = 'temp' | 'vib' | 'load';
export type DeltaTone = 'orange' | 'green';

export interface TelemetrySample {
  readonly timestamp: string;
  readonly value: number;
}

export interface TelemetryChartInput {
  readonly id: string;
  readonly kind: TelemetryKind;
  readonly title: string;
  readonly ariaLabel: string;
  readonly unit: string;
  readonly yMin: number;
  readonly yMax: number;
  readonly yTicks: readonly number[];
  readonly yLabelX: number;
  readonly warningThreshold: number;
  readonly criticalThreshold: number;
  readonly strokeColor: string;
  readonly areaGradientId: string;
  readonly areaStartColor: string;
  readonly areaMidColor: string;
  readonly glowFilterId: string;
  readonly dotHaloColor: string;
  readonly dotFillColor: string;
  readonly dotStrokeColor: string;
  readonly currentValue: string;
  readonly deltaText: string;
  readonly deltaTone: DeltaTone;
  readonly xLabels: readonly string[];
  readonly samples: readonly TelemetrySample[];
}

export interface SvgLineCoords {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface SvgAxisLabel {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

export interface SvgSamplePoint {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly formattedValue: string;
  readonly timestamp: string;
  readonly statusLabel: string;
  readonly statusTone: 'normal' | 'warning' | 'critical';
  readonly tooltipLeftPct: number;
  readonly tooltipTopPct: number;
}

export interface TelemetryChartView {
  readonly id: string;
  readonly kind: TelemetryKind;
  readonly title: string;
  readonly ariaLabel: string;
  readonly currentValue: string;
  readonly unit: string;
  readonly deltaText: string;
  readonly deltaTone: DeltaTone;
  readonly minFormatted: string;
  readonly avgFormatted: string;
  readonly maxFormatted: string;
  readonly strokeColor: string;
  readonly areaGradientId: string;
  readonly areaStartColor: string;
  readonly areaMidColor: string;
  readonly glowFilterId: string;
  readonly dotHaloColor: string;
  readonly dotFillColor: string;
  readonly dotStrokeColor: string;
  readonly horizontalGridLines: readonly SvgLineCoords[];
  readonly verticalGridLines: readonly SvgLineCoords[];
  readonly yAxisLabels: readonly SvgAxisLabel[];
  readonly xAxisLabels: readonly SvgAxisLabel[];
  readonly linePath: string;
  readonly areaPath: string;
  readonly points: readonly SvgSamplePoint[];
  readonly endPoint: SvgSamplePoint;
}

export type StatusDotTone = 'green' | 'amber' | 'red';

export interface EquipmentStatusSlice {
  readonly id: string;
  readonly healthKey: 'operational' | 'maintenance' | 'offline';
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
  readonly stroke: string;
  readonly dotTone: StatusDotTone;
  readonly hasGlow?: boolean;
}

export interface DonutArcView {
  readonly id: string;
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
  readonly stroke: string;
  readonly dashArray: string;
  readonly dashOffset: number;
  readonly hasGlow: boolean;
}

export interface DonutChartView {
  readonly radius: number;
  readonly centerPercentageText: string;
  readonly ariaLabel: string;
  readonly arcs: readonly DonutArcView[];
}

export type PerformanceIconType = 'bolt' | 'leaf';

export interface PerformanceMetricData {
  readonly id: string;
  readonly icon: PerformanceIconType;
  readonly label: string;
  readonly value: string;
  readonly deltaText: string;
  readonly deltaTone: 'positive' | 'amber';
  readonly strokeColor: string;
  readonly gradientId: string;
  readonly series: readonly number[];
}

export interface PerformanceMetricView extends PerformanceMetricData {
  readonly linePath: string;
  readonly areaPath: string;
}

export interface PerformanceBarSample {
  readonly id: number;
  readonly heightPct: number;
  readonly powerKw: number;
  readonly efficiencyPct: number;
  readonly timestamp: string;
}

export interface AnomalyDiagnosticStat {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly limitNote: string;
  readonly isWarning?: boolean;
}

export interface AnomalyAlertView {
  readonly isResolved: boolean;
  readonly title: string;
  readonly equipment: string;
  readonly severityBadge: string;
  readonly imageUrl: string;
  readonly imageAlt: string;
  readonly description: string;
  readonly ctaLabel: string;
  readonly modalTitle: string;
  readonly recommendation: string;
  readonly actionLabel: string;
  readonly closeAriaLabel: string;
  readonly diagnostics: readonly AnomalyDiagnosticStat[];
}

export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertIconKind = 'alert-triangle' | 'pulse' | 'calendar' | 'battery';

export interface AlertItem {
  readonly openedAt?: number;
  readonly closedAt?: number | null;
  readonly source?: 'sensor' | 'simulator';
  readonly id: string;
  readonly equipmentId: string;
  readonly equipment: string;
  readonly sector?: string;
  readonly title?: string;
  readonly metricBadge?: string;
  readonly message: string;
  readonly time: string;
  readonly severity: AlertSeverity;
  readonly acknowledged: boolean;
  readonly iconKind?: AlertIconKind;
  readonly currentValue?: number;
  readonly limitValue?: number;
  readonly unit?: string;
  readonly deltaLabel?: string;
}

export function isAlertActive(alert: AlertItem): boolean {
  return alert.closedAt === undefined ? !alert.acknowledged : alert.closedAt === null;
}

export interface MaintenanceAlertContext {
  readonly occurrenceKey?: string;
  readonly title: string;
  readonly equipment: string;
  readonly source: 'sensor' | 'simulator' | 'demo';
  readonly openedAt?: number;
  readonly demoTime?: string;
  readonly value?: number;
  readonly limit?: number;
  readonly unit?: string;
}
