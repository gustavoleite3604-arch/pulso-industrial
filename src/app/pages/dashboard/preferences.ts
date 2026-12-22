export interface SystemPreferences {
  readonly defaultUnitId: string;
  readonly timezone: string;
  readonly language: string;
  readonly dateFormat: string;
  readonly tempUnit: 'Celsius (°C)' | 'Fahrenheit (°F)' | 'Kelvin (K)';
  readonly vibUnit: 'mm/s' | 'in/s';
  readonly pressureUnit: 'bar' | 'psi' | 'kPa' | 'MPa';
  readonly autoRefresh: boolean;
  readonly defaultSector: string;
  readonly shiftRegime: string;
  readonly defaultRole: string;
  readonly requireCriticalApproval: boolean;
  readonly sampleIntervalSec: 1 | 2 | 4;
  readonly defaultChartWindow: '1h' | '12h' | '24h';
  readonly tempCriticalLimit: number;
  readonly vibCriticalLimit: number;
  readonly notifyInApp: boolean;
  readonly notifyEmailCritical: boolean;
  readonly notifyDailyDigest: boolean;
  readonly alertRecipientEmail: string;
  readonly escalationMinutes: '15' | '30' | '60';
  readonly uiDensity: 'confortavel' | 'compacta';
  readonly viewer3dQuality: 'alta' | 'equilibrada';
  readonly showChartGrid: boolean;
  readonly highContrastAnomalies: boolean;
  readonly sessionTimeout: '60m' | '4h' | '8h';
  readonly requireTwoFactor: boolean;
  readonly restrictGuestExports: boolean;
  readonly auditRetentionDays: '90' | '180' | '365';
}

export const SETTINGS_STORAGE_KEY = 'pulso-industrial.settings.v1';
export function createDefaultPreferences(unitId = 'unit-sp1'): SystemPreferences {
  return {
    defaultUnitId: unitId,
    timezone: 'America/Sao_Paulo',
    language: 'pt-BR',
    dateFormat: 'DD/MM/AAAA',
    tempUnit: 'Celsius (°C)',
    vibUnit: 'mm/s',
    pressureUnit: 'bar',
    autoRefresh: true,
    defaultSector: 'Utilidades',
    shiftRegime: '3 turnos (24h contínuo)',
    defaultRole: 'Operador de sala',
    requireCriticalApproval: false,
    sampleIntervalSec: 2,
    defaultChartWindow: '1h',
    tempCriticalLimit: 85,
    vibCriticalLimit: 4.8,
    notifyInApp: true,
    notifyEmailCritical: false,
    notifyDailyDigest: false,
    alertRecipientEmail: 'manutencao@pulsoindustrial.com.br',
    escalationMinutes: '15',
    uiDensity: 'confortavel',
    viewer3dQuality: 'alta',
    showChartGrid: true,
    highContrastAnomalies: true,
    sessionTimeout: '8h',
    requireTwoFactor: false,
    restrictGuestExports: false,
    auditRetentionDays: '365',
  };
}

export function loadStoredPreferences(fallbackUnitId: string): SystemPreferences {
  const base = createDefaultPreferences(fallbackUnitId);
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<SystemPreferences>;
    const checked = { ...base, ...parsed };
    new Intl.DateTimeFormat(checked.language, { timeZone: checked.timezone });
    if (![1,2,4].includes(checked.sampleIntervalSec)) return base;
    return { ...checked, requireTwoFactor: false,
      vibUnit: checked.vibUnit === 'in/s' ? 'in/s' : 'mm/s' };
  } catch {
    return base;
  }
}

