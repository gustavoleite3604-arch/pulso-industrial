import { SystemPreferences, createDefaultPreferences, loadStoredPreferences, SETTINGS_STORAGE_KEY } from './preferences';
import { localCollection } from './workspace-data';
import { focusStackedDetail } from './stacked-detail';
import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { PlantUnitOption } from './dashboard.models';

export type SettingsSectionId =
  | 'geral'
  | 'plantas'
  | 'usuarios'
  | 'monitoramento'
  | 'alertas'
  | 'aparencia'
  | 'seguranca'
  | 'atividades';

export interface SettingsNavItem {
  readonly id: SettingsSectionId;
  readonly label: string;
  readonly icon: string;
  readonly keywords: readonly string[];
}

export interface SettingsActivityEntry {
  readonly id: string;
  readonly action: string;
  readonly detail: string;
  readonly actor: string;
  readonly timestamp: string;
  readonly createdAt: number;
}

export interface TeamMemberRow {
  readonly initials: string;
  readonly name: string;
  readonly role: string;
  readonly permission: string;
  readonly active: boolean;
}


const SETTINGS_SECTIONS: readonly SettingsNavItem[] = [
  {
    id: 'geral',
    label: 'Geral',
    icon: 'settings',
    keywords: [
      'unidade padrão',
      'fuso horário',
      'idioma',
      'formato de data',
      'unidades de medida',
      'temperatura',
      'vibração',
      'pressão',
      'celsius',
      'bar',
      'atualizar painel automaticamente',
    ],
  },
  {
    id: 'plantas',
    label: 'Plantas e setores',
    icon: 'factory',
    keywords: ['planta', 'setor', 'utilidades', 'turnos', 'campinas', 'são paulo'],
  },
  {
    id: 'usuarios',
    label: 'Usuários e permissões',
    icon: 'users',
    keywords: ['equipe', 'operador', 'supervisor', 'acesso', 'perfil', 'aprovação'],
  },
  {
    id: 'monitoramento',
    label: 'Monitoramento',
    icon: 'monitor',
    keywords: ['telemetria', 'amostragem', 'limiar', 'janela', 'intervalo', 'tempo real'],
  },
  {
    id: 'alertas',
    label: 'Alertas e notificações',
    icon: 'bell',
    keywords: ['alarme', 'e-mail', 'escalonamento', 'resumo diário', 'crítico'],
  },
  {
    id: 'aparencia',
    label: 'Aparência',
    icon: 'paintbrush',
    keywords: ['tema', 'densidade', '3d', 'grade', 'contraste', 'visual'],
  },
  {
    id: 'seguranca',
    label: 'Segurança',
    icon: 'shield-check',
    keywords: ['2fa', 'sessão', 'autenticação', 'exportação', 'retenção'],
  },
  {
    id: 'atividades',
    label: 'Registro de atividades',
    icon: 'events',
    keywords: ['auditoria', 'histórico', 'logs', 'eventos', 'alterações'],
  },
];

@Component({
  selector: 'app-settings',
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class Settings {
  readonly plants = input.required<readonly PlantUnitOption[]>();
  readonly selectedPlant = input.required<PlantUnitOption>();
  readonly liveStreaming = input<boolean>(true);
  readonly updateIntervalSec = input<1 | 2 | 4>(2);
  readonly tempCriticalLimit = input<number>(85);
  readonly vibCriticalLimit = input<number>(4.8);
  readonly demo = input<boolean>(true);

  readonly applied = output<SystemPreferences>();
  readonly plantChange = output<PlantUnitOption>();
  readonly liveStreamingChange = output<boolean>();
  readonly updateIntervalChange = output<1 | 2 | 4>();
  readonly tempLimitChange = output<number>();
  readonly vibLimitChange = output<number>();

  protected readonly sections = SETTINGS_SECTIONS;
  protected readonly activeSection = signal<SettingsSectionId>('geral');
  protected readonly searchQuery = signal('');
  protected readonly statusMessage = signal('');

  protected readonly saved = signal<SystemPreferences>(createDefaultPreferences());
  protected readonly draft = signal<SystemPreferences>(createDefaultPreferences());

  protected readonly timezones = [
    { value: 'America/Sao_Paulo', label: 'São Paulo (UTC−03:00)' },
    { value: 'America/Manaus', label: 'Manaus (UTC−04:00)' },
    { value: 'America/Rio_Branco', label: 'Rio Branco (UTC−05:00)' },
    { value: 'UTC', label: 'UTC (UTC+00:00)' },
  ] as const;

  protected readonly languages = [
    { value: 'pt-BR', label: 'Português (Brasil)' },
    { value: 'es-419', label: 'Español (Latinoamérica)' },
    { value: 'en-US', label: 'English (US)' },
  ] as const;

  protected readonly dateFormats = ['DD/MM/AAAA', 'AAAA-MM-DD', 'MM/DD/AAAA'] as const;
  protected readonly tempUnits: readonly SystemPreferences['tempUnit'][] = [
    'Celsius (°C)',
    'Fahrenheit (°F)',
    'Kelvin (K)',
  ];
  protected readonly vibUnits: readonly SystemPreferences['vibUnit'][] = ['mm/s', 'in/s'];
  protected readonly pressureUnits: readonly SystemPreferences['pressureUnit'][] = [
    'bar',
    'psi',
    'kPa',
    'MPa',
  ];

  protected readonly sectors = [
    'Utilidades',
    'Bombeamento Principal',
    'Circuito Hidráulico',
    'Laminação',
    'Torre de Resfriamento',
  ] as const;

  protected readonly shiftRegimes = [
    '3 turnos (24h contínuo)',
    '2 turnos (06h às 22h)',
    'Turno administrativo (08h às 18h)',
  ] as const;

  protected readonly teamMembers: readonly TeamMemberRow[] = [
    {
      initials: 'JD',
      name: 'João Dias',
      role: 'Supervisor Industrial',
      permission: 'Administrador',
      active: true,
    },
    {
      initials: 'MC',
      name: 'Marina Costa',
      role: 'Engenharia de Confiabilidade',
      permission: 'Editor técnico',
      active: true,
    },
    {
      initials: 'CM',
      name: 'Carlos Mendes',
      role: 'Equipe Mecânica · Turno A',
      permission: 'Operador de sala',
      active: true,
    },
  ];

  private readonly log = localCollection<SettingsActivityEntry>(() => 'pulso-industrial.settings-log.v1');
  protected readonly activityLog = this.log.items;

  protected readonly filteredSections = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.sections;
    return this.sections.filter(
      (sec) =>
        sec.label.toLowerCase().includes(q) ||
        sec.keywords.some((kw) => kw.toLowerCase().includes(q)),
    );
  });

  private initialized = '';

  constructor() {
    effect(() => {
      const currentPlant = this.selectedPlant();
      const streaming = this.liveStreaming();
      const interval = this.updateIntervalSec();
      const tempLim = this.tempCriticalLimit();
      const vibLim = this.vibCriticalLimit();

      untracked(() => {
        if (this.initialized !== currentPlant.id) {
          const loaded = loadStoredPreferences(currentPlant.id);
          const synced: SystemPreferences = {
            ...loaded,
            defaultUnitId: currentPlant.id,
            autoRefresh: streaming,
            sampleIntervalSec: interval,
            tempCriticalLimit: tempLim,
            vibCriticalLimit: vibLim,
          };
          this.saved.set(synced);
          this.draft.set(synced);
          this.initialized = currentPlant.id;
        }
      });
    });
  }

  protected selectSection(id: SettingsSectionId, panel: HTMLElement): void {
    this.activeSection.set(id);
    this.statusMessage.set('');
    focusStackedDetail(panel);
  }

  protected onSearchInput(query: string): void {
    this.searchQuery.set(query);
    this.statusMessage.set('');
    const matches = this.filteredSections();
    if (matches.length > 0 && !matches.some((m) => m.id === this.activeSection())) {
      this.activeSection.set(matches[0].id);
    }
  }

  protected updateField<K extends keyof SystemPreferences>(
    key: K,
    value: SystemPreferences[K],
  ): void {
    this.statusMessage.set('');
    this.draft.update((curr) => ({ ...curr, [key]: value }));
  }

  protected toggleBooleanField(
    key:
      | 'autoRefresh'
      | 'requireCriticalApproval'
      | 'notifyInApp'
      | 'notifyEmailCritical'
      | 'notifyDailyDigest'
      | 'showChartGrid'
      | 'highContrastAnomalies'
      | 'requireTwoFactor'
      | 'restrictGuestExports',
  ): void {
    this.statusMessage.set('');
    this.draft.update((curr) => ({ ...curr, [key]: !curr[key] }));
  }

  protected cancelChanges(): void {
    this.draft.set({ ...this.saved() });
    this.statusMessage.set('Alterações descartadas.');
  }

  protected saveChanges(): void {
    const next = { ...this.draft() };
    const previous = this.saved();


    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      this.statusMessage.set('Não foi possível salvar as preferências neste navegador.');
      return;
    }

    this.saved.set(next);
    this.applied.emit(next);
    const matchingPlant = this.plants().find((p) => p.id === next.defaultUnitId);
    if (matchingPlant && matchingPlant.id !== this.selectedPlant().id) {
      this.plantChange.emit(matchingPlant);
    }

    if (next.autoRefresh !== previous.autoRefresh || next.autoRefresh !== this.liveStreaming()) {
      this.liveStreamingChange.emit(next.autoRefresh);
    }

    if (next.sampleIntervalSec !== previous.sampleIntervalSec) {
      this.updateIntervalChange.emit(next.sampleIntervalSec);
    }

    if (next.tempCriticalLimit !== previous.tempCriticalLimit) {
      this.tempLimitChange.emit(next.tempCriticalLimit);
    }

    if (next.vibCriticalLimit !== previous.vibCriticalLimit) {
      this.vibLimitChange.emit(next.vibCriticalLimit);
    }

    const sectionLabel =
      this.sections.find((s) => s.id === this.activeSection())?.label ?? 'Geral';
    const plantLabel = matchingPlant?.cityState ?? this.selectedPlant().cityState;

    this.log.save([
      {
        id: `act-${Date.now()}`,
        action: `Configurações atualizadas (${sectionLabel})`,
        detail: `${plantLabel} · ${next.tempUnit}, ${next.vibUnit}, ${next.pressureUnit}`,
        actor: 'Operador local',
        createdAt: Date.now(), timestamp: new Date().toLocaleString('pt-BR'),
      },
      ...this.activityLog().filter(e=>Date.now()-e.createdAt < Number(next.auditRetentionDays)*86400000),
    ]);

    this.statusMessage.set('Alterações salvas com sucesso.');
  }
}
