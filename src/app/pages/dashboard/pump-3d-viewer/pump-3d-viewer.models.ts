export type PumpPartId = 'suction_volute' | 'impeller' | 'seal_bearing' | 'motor_drive';

export type PumpViewMode = 'standard' | 'xray' | 'exploded' | 'thermal';

export interface PumpPartSpecItem {
  readonly label: string;
  readonly value: string;
  readonly isAlert?: boolean;
}

export interface PumpHotspotConfig {
  readonly id: PumpPartId;
  readonly badgeNumber: string;
  readonly title: string;
  readonly subtitle: string;
  readonly material: string;
  readonly status: 'normal' | 'warning' | 'critical';
  readonly basePosition: readonly [number, number, number];
  readonly explodedOffsetX: number;
  readonly explodedOffset?: readonly [number, number, number];
  readonly cameraTargetOffset: readonly [number, number, number];
  readonly specs: readonly PumpPartSpecItem[];
}

export interface PumpHotspotProjected extends PumpHotspotConfig {
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface Asset3dHudMetric {
  readonly value: string;
  readonly unit: string;
}

export interface PumpLiveTelemetryInput {
  readonly temperatureC: number;
  readonly vibrationMms: number;
  readonly powerKw: number;
  readonly efficiencyPct: number;
  readonly currentAmp: number;
  readonly flowRateM3h: number;
  readonly headPressureBar: number;
  readonly rpm: number;
  readonly isAnomaly: boolean;
  readonly hudMetrics?: readonly Asset3dHudMetric[];
}

export interface PumpTechnicalSpecGroup {
  readonly id: string;
  readonly category: string;
  readonly items: readonly PumpPartSpecItem[];
}
