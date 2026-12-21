import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import type { EquipmentAsset } from './dashboard.models';

export type WorkOrderPriority = 'critical' | 'high' | 'medium';
export type WorkOrderStatus = 'pending' | 'in_progress' | 'scheduled' | 'completed';

export interface ChecklistStep {
  readonly id: string;
  readonly label: string;
  readonly done: boolean;
}

export interface WorkOrderItem {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly equipmentId: string;
  readonly equipment: string;
  readonly sector: string;
  readonly priority: WorkOrderPriority;
  readonly status: WorkOrderStatus;
  readonly deadline: string;
  readonly responsible: string;
  readonly alertBanner?: string;
  readonly checklist: readonly ChecklistStep[];
}

export interface ScheduledVisitInput {
  readonly assetId: string;
  readonly date: string;
  readonly task: string;
}

const PAGE_SIZE = 5;

const INITIAL_DEMO_ORDERS: readonly WorkOrderItem[] = [
  {
    id: 'wo-248',
    code: 'OS-0248',
    title: 'Inspeção do mancal',
    equipmentId: 'eq-102',
    equipment: 'Motobomba #102',
    sector: 'Utilidades',
    priority: 'critical',
    status: 'pending',
    deadline: 'Hoje, 11:00',
    responsible: 'Equipe mecânica',
    alertBanner: 'Temperatura elevada · 91,2 °C',
    checklist: [
      { id: 'c1', label: 'Revisar histórico de alarmes', done: false },
      { id: 'c2', label: 'Verificar condição do mancal', done: false },
      { id: 'c3', label: 'Registrar diagnóstico', done: false },
    ],
  },
  {
    id: 'wo-247',
    code: 'OS-0247',
    title: 'Troca de bateria',
    equipmentId: 'eq-003',
    equipment: 'Bomba #03',
    sector: 'Circuito Hidráulico',
    priority: 'medium',
    status: 'in_progress',
    deadline: 'Hoje, 14:00',
    responsible: 'Instrumentação',
    alertBanner: 'Bateria do sensor baixa · 18%',
    checklist: [
      { id: 'c1', label: 'Isolar nó de telemetria sem fio', done: true },
      { id: 'c2', label: 'Substituir célula de lítio 3,6V', done: false },
      { id: 'c3', label: 'Validar sinal RSSI no gateway', done: false },
    ],
  },
  {
    id: 'wo-246',
    code: 'OS-0246',
    title: 'Alinhamento do eixo',
    equipmentId: 'eq-007',
    equipment: 'Motor #104',
    sector: 'Laminação',
    priority: 'high',
    status: 'in_progress',
    deadline: '22 dez.',
    responsible: 'Equipe mecânica',
    checklist: [
      { id: 'c1', label: 'Bloquear acionamento elétrico (LOTO)', done: true },
      { id: 'c2', label: 'Aferir desalinhamento angular a laser', done: false },
      { id: 'c3', label: 'Ajustar calços calibrados na base', done: false },
    ],
  },
  {
    id: 'wo-245',
    code: 'OS-0245',
    title: 'Lubrificação',
    equipmentId: 'eq-102',
    equipment: 'Motobomba #105',
    sector: 'Bombeamento Auxiliar',
    priority: 'medium',
    status: 'pending',
    deadline: '23 dez.',
    responsible: 'Confiabilidade',
    checklist: [
      { id: 'c1', label: 'Drenar óleo oxidado do alojamento', done: false },
      { id: 'c2', label: 'Reabastecer lubrificante ISO VG 46', done: false },
      { id: 'c3', label: 'Inspecionar nível pelo visor', done: false },
    ],
  },
  {
    id: 'wo-244',
    code: 'OS-0244',
    title: 'Revisão preventiva',
    equipmentId: 'eq-007',
    equipment: 'Motor #101',
    sector: 'Laminação',
    priority: 'medium',
    status: 'scheduled',
    deadline: '24 dez.',
    responsible: 'Equipe elétrica',
    checklist: [
      { id: 'c1', label: 'Medir resistência de isolamento (Megôhmetro)', done: false },
      { id: 'c2', label: 'Limpar aletas e defletor traseiro', done: false },
      { id: 'c3', label: 'Reapertar bornes da caixa de ligação', done: false },
    ],
  },
  {
    id: 'wo-243',
    code: 'OS-0243',
    title: 'Análise termográfica',
    equipmentId: 'eq-004',
    equipment: 'Turbina #04',
    sector: 'Utilidades Térmicas',
    priority: 'high',
    status: 'pending',
    deadline: '26 dez.',
    responsible: 'Preditiva',
    checklist: [
      { id: 'c1', label: 'Capturar termograma da válvula governadora', done: false },
      { id: 'c2', label: 'Comparar delta térmico dos mancais', done: false },
      { id: 'c3', label: 'Emitir laudo termográfico', done: false },
    ],
  },
  {
    id: 'wo-242',
    code: 'OS-0242',
    title: 'Inspeção de selo mecânico',
    equipmentId: 'eq-008',
    equipment: 'Bomba #08',
    sector: 'Refrigeração',
    priority: 'medium',
    status: 'scheduled',
    deadline: '27 dez.',
    responsible: 'Equipe mecânica',
    checklist: [
      { id: 'c1', label: 'Verificar estanqueidade da lanterna', done: false },
      { id: 'c2', label: 'Checar pressão da linha de flushing', done: false },
      { id: 'c3', label: 'Registrar desgaste das faces SiC', done: false },
    ],
  },
  {
    id: 'wo-241',
    code: 'OS-0241',
    title: 'Troca de elemento separador',
    equipmentId: 'eq-001',
    equipment: 'Compressor #01',
    sector: 'Pneumática',
    priority: 'medium',
    status: 'scheduled',
    deadline: '28 dez.',
    responsible: 'Utilidades',
    checklist: [
      { id: 'c1', label: 'Despressurizar vaso separador ar/óleo', done: false },
      { id: 'c2', label: 'Instalar elemento coalescente novo', done: false },
      { id: 'c3', label: 'Conferir diferencial de pressão (< 0,2 bar)', done: false },
    ],
  },
  {
    id: 'wo-240',
    code: 'OS-0240',
    title: 'Balanceamento dinâmico',
    equipmentId: 'eq-009',
    equipment: 'Exaustor #09',
    sector: 'Ventilação',
    priority: 'medium',
    status: 'scheduled',
    deadline: '30 dez.',
    responsible: 'Preditiva',
    checklist: [
      { id: 'c1', label: 'Remover incrustações das pás do rotor', done: false },
      { id: 'c2', label: 'Medir fase e amplitude em 1x RPM', done: false },
      { id: 'c3', label: 'Aplicar massa de correção e revalidar', done: false },
    ],
  },
];

const shortMonthNames = [
  'jan.',
  'fev.',
  'mar.',
  'abr.',
  'mai.',
  'jun.',
  'jul.',
  'ago.',
  'set.',
  'out.',
  'nov.',
  'dez.',
];

function formatShortIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-').map((n) => Number.parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return iso;
  return `${String(d).padStart(2, '0')} ${shortMonthNames[m - 1] ?? ''}`.trim();
}

@Component({
  selector: 'app-maintenance',
  imports: [],
  templateUrl: './maintenance.html',
  styleUrl: './maintenance.css',
})
export class Maintenance {
  readonly fleet = input.required<readonly EquipmentAsset[]>();
  readonly visits = input.required<readonly ScheduledVisitInput[]>();
  readonly today = input.required<string>();
  readonly demo = input.required<boolean>();

  readonly openAlerts = output<void>();
  readonly visitCreated = output<ScheduledVisitInput>();

  private orderSeq = 249;
  private readonly baseOrders = signal<readonly WorkOrderItem[]>(INITIAL_DEMO_ORDERS);
  private readonly extraCompletedCount = signal<number>(0);

  protected readonly statusFilter = signal<WorkOrderStatus | 'all'>('all');
  protected readonly priorityFilter = signal<WorkOrderPriority | 'all'>('all');
  protected readonly searchFilter = signal<string>('');
  protected readonly showFiltersRow = signal<boolean>(false);
  protected readonly page = signal<number>(1);
  protected readonly editingOrder = signal<WorkOrderItem | null>(null);

  protected readonly priorityLabels: Readonly<Record<WorkOrderPriority, string>> = {
    critical: 'Crítica',
    high: 'Alta',
    medium: 'Média',
  };

  protected readonly statusLabels: Readonly<Record<WorkOrderStatus, string>> = {
    pending: 'Pendente',
    in_progress: 'Em andamento',
    scheduled: 'Agendada',
    completed: 'Concluída',
  };

  // Merge base work orders with any visits scheduled from other dashboard screens
  protected readonly allOrders = computed<readonly WorkOrderItem[]>(() => {
    const base = this.demo()
      ? this.baseOrders()
      : this.baseOrders().filter((o) => o.id.startsWith('wo-custom-'));
    const fleetById = new Map(this.fleet().map((a) => [a.id, a]));
    const visitOrders: WorkOrderItem[] = this.visits().map((v, idx) => {
      const asset = fleetById.get(v.assetId);
      return {
        id: `visit-${v.assetId}-${v.date}-${idx}`,
        code: `OS-0${250 + idx}`,
        title: v.task,
        equipmentId: v.assetId,
        equipment: asset?.code ?? v.assetId.toUpperCase(),
        sector: asset?.sector ?? 'Planta Industrial',
        priority: 'medium',
        status: 'scheduled',
        deadline: formatShortIsoDate(v.date),
        responsible: 'Equipe mecânica',
        checklist: [
          { id: 'v1', label: 'Conferir bloqueio e segurança do ativo', done: false },
          { id: 'v2', label: `Executar ${v.task.toLowerCase()}`, done: false },
          { id: 'v3', label: 'Registrar liberação operacional', done: false },
        ],
      };
    });
    return [...base, ...visitOrders];
  });

  protected readonly kpis = computed(() => {
    const list = this.allOrders();
    const pending = list.filter((o) => o.status === 'pending').length;
    const inProgress = list.filter((o) => o.status === 'in_progress').length;
    const scheduled = list.filter((o) => o.status === 'scheduled').length;
    const completed =
      (this.demo() ? 18 : 0) +
      this.extraCompletedCount() +
      list.filter((o) => o.status === 'completed').length;
    return { pending, inProgress, scheduled, completed };
  });

  protected readonly filteredOrders = computed<readonly WorkOrderItem[]>(() => {
    const st = this.statusFilter();
    const pr = this.priorityFilter();
    const q = this.searchFilter().trim().toLowerCase();

    return this.allOrders().filter((o) => {
      if (st === 'all' && o.status === 'completed') return false;
      if (st !== 'all' && o.status !== st) return false;
      if (pr !== 'all' && o.priority !== pr) return false;
      if (q) {
        const hay = `${o.code} ${o.title} ${o.equipment} ${o.sector} ${o.responsible}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredOrders().length / PAGE_SIZE)),
  );

  protected readonly pageNumbers = computed<readonly number[]>(() =>
    Array.from({ length: this.totalPages() }, (_, i) => i + 1),
  );

  protected readonly currentPage = computed(() => Math.min(this.page(), this.totalPages()));

  protected readonly pagedOrders = computed<readonly WorkOrderItem[]>(() => {
    const start = (this.currentPage() - 1) * PAGE_SIZE;
    return this.filteredOrders().slice(start, start + PAGE_SIZE);
  });

  protected readonly rangeSummary = computed<string>(() => {
    const total = this.filteredOrders().length;
    if (!total) return '0 de 0';
    const start = (this.currentPage() - 1) * PAGE_SIZE + 1;
    const end = Math.min(total, start + PAGE_SIZE - 1);
    return `${start}–${end} de ${total}`;
  });

  protected readonly selectedId = linkedSignal<readonly WorkOrderItem[], string | null>({
    source: () => this.filteredOrders(),
    computation: (list, prev) => {
      if (prev?.value && list.some((item) => item.id === prev.value)) {
        return prev.value;
      }
      return list[0]?.id ?? null;
    },
  });

  protected readonly selectedOrder = computed<WorkOrderItem | null>(() => {
    const id = this.selectedId();
    const list = this.filteredOrders();
    return list.find((o) => o.id === id) ?? list[0] ?? null;
  });

  protected readonly completedChecklistCount = computed<number>(
    () => this.selectedOrder()?.checklist.filter((s) => s.done).length ?? 0,
  );

  protected readonly agendaOrders = computed<readonly WorkOrderItem[]>(() =>
    this.allOrders().filter((o) => o.status !== 'completed'),
  );

  protected setStatusFilter(value: string): void {
    if (
      value === 'all' ||
      value === 'pending' ||
      value === 'in_progress' ||
      value === 'scheduled' ||
      value === 'completed'
    ) {
      this.statusFilter.set(value);
      this.page.set(1);
    }
  }

  protected setPriorityFilter(value: string): void {
    if (value === 'all' || value === 'critical' || value === 'high' || value === 'medium') {
      this.priorityFilter.set(value);
      this.page.set(1);
    }
  }

  protected toggleFiltersPanel(): void {
    this.showFiltersRow.update((v) => !v);
  }

  protected goToPage(targetPage: number): void {
    const clamped = Math.max(1, Math.min(this.totalPages(), targetPage));
    this.page.set(clamped);
  }

  protected selectOrder(order: WorkOrderItem): void {
    this.selectedId.set(order.id);
  }

  protected toggleChecklistStep(orderId: string, stepId: string): void {
    this.baseOrders.update((orders) =>
      orders.map((o) =>
        o.id !== orderId
          ? o
          : {
              ...o,
              checklist: o.checklist.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)),
            },
      ),
    );
  }

  protected advanceOrderStatus(order: WorkOrderItem): void {
    const nextStatus: WorkOrderStatus =
      order.status === 'pending' || order.status === 'scheduled' ? 'in_progress' : 'completed';

    if (order.id.startsWith('visit-')) {
      if (nextStatus === 'completed') {
        this.extraCompletedCount.update((c) => c + 1);
      }
      // Promote scheduled visit into an editable in-progress order
      this.baseOrders.update((list) => [{ ...order, id: `wo-custom-${Date.now()}`, status: nextStatus }, ...list]);
      return;
    }

    this.baseOrders.update((orders) =>
      orders.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)),
    );
  }

  protected openNewOrderDialog(form: HTMLFormElement, dialog: HTMLDialogElement): void {
    this.editingOrder.set(null);
    form.reset();
    dialog.showModal();
  }

  protected openEditOrderDialog(order: WorkOrderItem, dialog: HTMLDialogElement): void {
    this.editingOrder.set(order);
    dialog.showModal();
  }

  protected saveOrderForm(
    event: SubmitEvent,
    form: HTMLFormElement,
    dialog: HTMLDialogElement,
  ): void {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const title = String(data.get('title') ?? '').trim();
    const equipmentId = String(data.get('equipmentId') ?? 'eq-102');
    const priority = (data.get('priority') as WorkOrderPriority) || 'medium';
    const responsible = String(data.get('responsible') ?? 'Equipe mecânica').trim();
    const deadlineRaw = String(data.get('deadline') ?? '').trim();
    if (!title) return;

    const asset = this.fleet().find((a) => a.id === equipmentId) ?? this.fleet()[0];
    const deadlineLabel = /^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw)
      ? formatShortIsoDate(deadlineRaw)
      : deadlineRaw || 'Hoje, 16:00';

    const existing = this.editingOrder();
    if (existing) {
      this.baseOrders.update((orders) =>
        orders.map((o) =>
          o.id === existing.id
            ? {
                ...o,
                title,
                equipmentId: asset.id,
                equipment: asset.code,
                sector: asset.sector,
                priority,
                responsible,
                deadline: deadlineLabel,
              }
            : o,
        ),
      );
      this.editingOrder.set(null);
      dialog.close();
      return;
    }

    const code = `OS-0${this.orderSeq++}`;
    const newOrder: WorkOrderItem = {
      id: `wo-custom-${Date.now()}`,
      code,
      title,
      equipmentId: asset.id,
      equipment: asset.code,
      sector: asset.sector,
      priority,
      status: 'pending',
      deadline: deadlineLabel,
      responsible: responsible || 'Equipe mecânica',
      checklist: [
        { id: 'c1', label: 'Inspecionar condições operacionais do ativo', done: false },
        { id: 'c2', label: `Executar serviço: ${title}`, done: false },
        { id: 'c3', label: 'Registrar diagnóstico e liberar operação', done: false },
      ],
    };

    this.baseOrders.update((list) => [newOrder, ...list]);
    this.selectedId.set(newOrder.id);
    this.page.set(1);

    if (/^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw)) {
      this.visitCreated.emit({ assetId: asset.id, date: deadlineRaw, task: title });
    }
    dialog.close();
  }
}
