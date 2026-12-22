import { focusStackedDetail } from './stacked-detail';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { EquipmentAsset, PlantUnitOption } from './dashboard.models';
import { photoPosition } from './equipment-photos';
import { fetchTelemetry, type SensorReading } from './telemetry-client';

const protocols = {
  mqtt: { label: 'Gateway MQTT', description: 'Sensores · Setor de Utilidades', node: 'Gateway' },
  opc: { label: 'OPC UA', description: 'CLP · Linha de produção', node: 'CLP' },
  modbus: { label: 'Modbus TCP', description: 'Inversores de frequência', node: 'Inversor' },
  rest: { label: 'API REST', description: 'Sistema de manutenção', node: 'API REST' },
  webhook: { label: 'Webhook', description: 'Notificações de alertas', node: 'Webhook' },
};
type Protocol = keyof typeof protocols;
type Status = 'connected' | 'retry' | 'offline' | 'disabled';
interface Connection {
  id: string;
  name: string;
  description: string;
  protocol: Protocol;
  assetId: string;
  enabled: boolean;
  seconds: number;
  latency?: number;
  reconnecting?: boolean;
}
interface ConnectionEvent {
  time: number;
  connectionId: string;
  name: string;
  message: string;
  status: Status;
}
interface Registry {
  connections: Connection[];
  events: ConnectionEvent[];
}

const kinds = Object.keys(protocols) as Protocol[];
const normalize = (value: string) =>
  value
    .trim()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function template(protocol: Protocol, assetId: string): Connection {
  const item = protocols[protocol];
  return {
    id: '',
    name: item.label,
    description: item.description,
    protocol,
    assetId,
    enabled: true,
    seconds: 5,
  };
}

function defaults(demo: boolean): Registry {
  if (!demo)
    return {
      connections: [
        {
          ...template('rest', 'eq-102'),
          id: 'api',
          description: 'Telemetria · Temperatura e vibração',
        },
      ],
      events: [],
    };
  const sample = (id: Protocol, assetId: string, seconds: number, latency?: number) => ({
    ...template(id, assetId),
    id,
    seconds,
    latency,
  });
  return {
    connections: [
      sample('mqtt', 'eq-102', 5, 42),
      sample('opc', 'eq-007', 2, 18),
      sample('modbus', 'eq-003', 10, 29),
      sample('rest', 'eq-001', 30, 65),
      { ...sample('webhook', 'eq-102', 15), reconnecting: true },
    ],
    events: [],
  };
}

function restore(key: string, demo: boolean): Registry {
  try {
    const saved: Registry = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      saved?.connections?.length &&
      Array.isArray(saved.events) &&
      saved.events.every((e) => Number.isFinite(e.time) && typeof e.message === 'string') &&
      saved.connections.every(
        (c) =>
          kinds.includes(c.protocol) &&
          (demo || c.protocol === 'rest') &&
          typeof c.id === 'string' &&
          typeof c.name === 'string' &&
          typeof c.description === 'string' &&
          Number.isInteger(c.seconds) &&
          c.seconds > 0,
      )
    )
      return saved;
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  return defaults(demo);
}

@Component({
  selector: 'app-integrations',
  imports: [FormsModule],
  templateUrl: './integrations.html',
  styleUrl: './integrations.css',
})
export class Integrations {
  readonly unit = input.required<PlantUnitOption>();
  readonly fleet = input.required<readonly EquipmentAsset[]>();
  readonly demo = input.required<boolean>();
  readonly unavailable = input.required<boolean>();
  readonly readings = input.required<ReadonlyMap<string, SensorReading>>();
  readonly sampleTime = input.required<number>();
  readonly interval = input.required<number>();
  private readonly scope = computed(
    () => 'pulso.integrations.v1.' + this.unit().id + (this.demo() ? '.demo' : '.api'),
  );
  private readonly registry = linkedSignal(() => restore(this.scope(), this.demo()));
  protected readonly connections = computed(() => this.registry().connections);
  protected readonly statusNames: Record<Status, string> = {
    connected: 'Conectado',
    retry: 'Reconectando',
    offline: 'Sem sinal',
    disabled: 'Desativado',
  };
  protected readonly states = Object.keys(this.statusNames) as Status[];
  protected readonly protocols = protocols;
  protected readonly kinds = kinds;
  protected readonly photoPosition = photoPosition;
  protected readonly catalog = signal(false);
  protected readonly search = signal('');
  protected readonly filter = signal<Status | ''>('');
  protected readonly selection = linkedSignal({ source: this.scope, computation: () => '' });
  protected readonly draft = signal<Connection>(template('mqtt', 'eq-102'));
  protected readonly error = signal('');
  protected readonly notice = linkedSignal({ source: this.scope, computation: () => '' });
  protected readonly testing = signal('');
  protected readonly eventFilter = signal('');
  protected readonly clock = new Intl.DateTimeFormat('pt-BR', {
    timeStyle: 'medium',
    timeZone: 'America/Sao_Paulo',
  });
  protected readonly date = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'medium',
    timeZone: 'America/Sao_Paulo',
  });
  protected readonly format = (n: number | undefined) =>
    n !== undefined && Number.isFinite(n) ? n.toFixed(1).replace('.', ',') : '—';
  private readonly controller = new AbortController();
  private readonly testFailure = linkedSignal({
    source: this.scope,
    computation: () => new Map<string, number>(),
  });
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => this.controller.abort());
    let observedScope = '';
    const observed = new Map<string, Status>();
    effect(() => {
      if (observedScope !== this.scope()) {
        observed.clear();
        observedScope = this.scope();
      }
      const { connections, events } = this.registry();
      const changes: ConnectionEvent[] = [];
      for (const c of connections) {
        const status = this.status(c);
        if (observed.get(c.id) === status) continue;
        observed.set(c.id, status);
        const last = events.find((e) => e.connectionId === c.id);
        if (last?.status === status) continue;
        changes.push({
          connectionId: c.id,
          name: c.name,
          time: Date.now(),
          status,
          message: last ? 'Status atualizado.' : 'Primeira verificação nesta unidade.',
        });
      }
      if (changes.length)
        this.store({ connections, events: [...changes, ...events].slice(0, 100) });
    });
  }

  private status(c: Connection): Status {
    if (!c.enabled) return 'disabled';
    const failedAt = this.testFailure().get(c.id);
    if (this.unavailable() || (failedAt && (this.demo() || this.sampleTime() <= failedAt)))
      return 'offline';
    const asset = this.fleet().find((a) => a.id === c.assetId);
    if (!asset || asset.health === 'offline') return 'offline';
    if (this.demo() && c.reconnecting) return 'retry';
    return 'connected';
  }

  protected readonly filtered = computed(() => {
    const query = normalize(this.search());
    return this.connections()
      .map((c) => ({ ...c, status: this.status(c) }))
      .filter(
        (c) =>
          (!this.filter() || c.status === this.filter()) &&
          normalize([c.name, c.description, protocols[c.protocol].label].join(' ')).includes(query),
      );
  });
  protected readonly selected = computed(
    () => this.filtered().find((c) => c.id === this.selection()) ?? this.filtered().at(0),
  );
  protected readonly asset = computed(() =>
    this.fleet().find((a) => a.id === this.selected()?.assetId),
  );
  protected readonly catalogItems = computed(() =>
    kinds.filter((k) =>
      normalize(protocols[k].label + ' ' + protocols[k].description).includes(
        normalize(this.search()),
      ),
    ),
  );
  protected readonly events = computed(() =>
    this.registry().events.filter(
      (e) => !this.eventFilter() || e.connectionId === this.eventFilter(),
    ),
  );

  // Keep each demo connection's latest sample at its own configured cadence.
  private readonly samples = linkedSignal({
    source: () => ({
      scope: this.scope(),
      time: this.sampleTime(),
      assets: this.fleet(),
      connections: this.connections(),
    }),
    computation: (source, previous): Map<string, SensorReading> => {
      const next = new Map<string, SensorReading>();
      if (!this.demo()) return next;
      for (const c of source.connections) {
        const a = source.assets.find((item) => item.id === c.assetId);
        if (!a || !c.enabled || this.status(c) !== 'connected') continue;
        const last = previous?.source.scope === source.scope ? previous.value.get(c.id) : undefined;
        next.set(
          c.id,
          last && last.assetId === a.id && source.time - last.recordedAt < c.seconds * 1000
            ? last
            : {
                assetId: a.id,
                recordedAt: source.time,
                temperatureC: a.temperature,
                vibrationMms: a.vibration,
                source: 'simulator',
              },
        );
      }
      return next;
    },
  });
  protected readonly reading = computed(() => {
    const c = this.selected();
    if (!c?.enabled) return undefined;
    return this.demo() ? this.samples().get(c.id) : this.readings().get(c.assetId);
  });

  protected resetFilters(): void {
    this.search.set('');
    this.filter.set('');
  }
  protected changeTab(catalog: boolean): void {
    this.catalog.set(catalog);
    this.notice.set('');
    this.resetFilters();
  }
  protected select(id: string, panel: HTMLElement): void {
    this.selection.set(id);
    this.notice.set('');
    focusStackedDetail(panel);
  }
  private newDraft(protocol: Protocol): Connection {
    const draft = template(protocol, this.fleet()[0].id);
    const names = new Set(this.connections().map((c) => normalize(c.name)));
    let suffix = 2;
    while (names.has(normalize(draft.name)))
      draft.name = protocols[protocol].label + ' ' + suffix++;
    return draft;
  }
  protected openEditor(dialog: HTMLDialogElement, protocol: Protocol, existing?: Connection): void {
    this.draft.set(existing ? { ...existing } : this.newDraft(protocol));
    this.error.set('');
    dialog.showModal();
  }
  protected changeProtocol(kind: Protocol): void {
    this.draft.set({ ...this.newDraft(kind), assetId: this.draft().assetId });
  }
  protected openEvents(dialog: HTMLDialogElement, id = ''): void {
    this.eventFilter.set(id);
    dialog.showModal();
  }
  private record(c: Connection, message: string): void {
    const event = {
      time: Date.now(),
      connectionId: c.id,
      name: c.name,
      message,
      status: this.status(c),
    };
    const current = this.registry();
    const connections = [...current.connections];
    const index = connections.findIndex((item) => item.id === c.id);
    if (index < 0) connections.unshift(c);
    else connections[index] = c;
    this.notice.set(c.name + ' · ' + message);
    this.store({ connections, events: [event, ...current.events].slice(0, 100) });
  }
  private store(registry: Registry): void {
    this.registry.set(registry);
    try {
      localStorage.setItem(this.scope(), JSON.stringify(registry));
    } catch {
      this.notice.set('Alterações disponíveis apenas nesta sessão.');
    }
  }
  protected save(event: SubmitEvent, dialog: HTMLDialogElement): void {
    event.preventDefault();
    const draft = this.draft();
    const name = draft.name.trim();
    const description = draft.description.trim();
    if (
      !name ||
      !description ||
      (!this.demo() && draft.protocol !== 'rest') ||
      !this.fleet().some((a) => a.id === draft.assetId)
    ) {
      this.error.set('Informe o nome, a descrição e o equipamento.');
      return;
    }
    if (
      this.connections().some((c) => c.id !== draft.id && normalize(c.name) === normalize(name))
    ) {
      this.error.set('Já existe uma conexão com esse nome nesta unidade.');
      return;
    }
    const c = { ...draft, name, description, id: draft.id || crypto.randomUUID() };
    this.changeTab(false);
    this.record(c, draft.id ? 'Integração atualizada.' : 'Integração criada.');
    this.selection.set(c.id);
    dialog.close();
  }

  protected async test(): Promise<void> {
    const selected = this.selected();
    if (!selected?.enabled || this.testing()) return;
    const connection = this.connections().find((item) => item.id === selected.id)!;
    const key = this.scope();
    const query = new URLSearchParams({
      unitId: this.unit().id,
      assetId: connection.assetId,
      range: '1h',
    });
    this.testing.set(connection.id);
    this.notice.set('');
    const start = performance.now();
    try {
      const result = await fetchTelemetry(
        query.toString(),
        AbortSignal.any([this.controller.signal, AbortSignal.timeout(6000)]),
      );
      if (this.scope() !== key || this.controller.signal.aborted) return;
      if (result.unitId !== this.unit().id || result.mode !== (this.demo() ? 'demo' : 'integrated'))
        throw Error();
      const latency = Math.round(performance.now() - start);
      const sample = result.latest.find((s) => s.assetId === connection.assetId);
      const message = this.demo()
        ? 'Teste demonstrativo concluído. API local disponível.'
        : sample && Date.now() - sample.recordedAt <= 60000
          ? 'API conectada. Leitura recente recebida.'
          : 'API disponível, sem leitura recente deste equipamento.';
      this.testFailure.update((map) => {
        const next = new Map(map);
        next.delete(connection.id);
        return next;
      });
      this.record({ ...connection, latency, reconnecting: false }, message);
    } catch {
      if (this.scope() !== key || this.controller.signal.aborted) return;
      this.testFailure.update((map) => new Map(map).set(connection.id, Date.now()));
      this.record({ ...connection, latency: undefined }, 'Falha no teste da API de telemetria.');
    } finally {
      if (
        this.scope() === key &&
        this.filter() &&
        !this.filtered().some((c) => c.id === connection.id)
      ) {
        this.resetFilters();
        this.selection.set(connection.id);
      }
      this.testing.set('');
    }
  }
}
