import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Dashboard } from './dashboard';
import {
  buildDonutChartView,
  buildSmoothWavePaths,
  buildTelemetryChartView,
  findNearestPointIndex,
} from './dashboard-chart.utils';

describe('Dashboard (Real-time telemetry, interactive charts & 3D Pump Viewer)', () => {
  let component: Dashboard;
  let fixture: ComponentFixture<Dashboard>;
  let mode: 'demo' | 'integrated';
  let unavailable: boolean;
  let recordedAgo: number;
  let receiptOffset: number | null;
  let alertEpisode: 'none' | 'open' | 'closed';
  let historyWithGap: boolean;
  let source: 'sensor' | 'simulator';
  let reviewQueries: URLSearchParams[];

  beforeEach(async () => {
    mode = 'demo';
    unavailable = false;
    recordedAgo = 0;
    receiptOffset = null;
    alertEpisode = 'none';
    historyWithGap = false;
    source = 'simulator';
    reviewQueries = [];
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.startsWith('/api/telemetry/review?')) {
        const query = new URLSearchParams(url.split('?')[1]);
        reviewQueries.push(query);
        if (unavailable) return new Response(null, { status: 503 });
        const readings = [
          { recordedAt: 3000, temperatureC: 85, vibrationMms: 5.5, source: 'sensor' },
          { recordedAt: 2000, temperatureC: 86, vibrationMms: 5.5, source: 'sensor' },
          { recordedAt: 1000, temperatureC: 90, vibrationMms: 6, source: 'simulator' },
        ];
        const index = ['all', 'any', 'both'].indexOf(query.get('filter')!);
        return Response.json({
          counts: { all: 3, any: 2, both: 1 },
          readings: readings.slice(index),
          nextBefore: null,
        });
      }
      if (!url.startsWith('/api/telemetry/snapshot?'))
        return Response.json({ user: null, google: false });
      if (unavailable) return new Response(null, { status: 503 });
      const params = Object.fromEntries(new URLSearchParams(url.split('?')[1]));
      const recordedAt = Date.now() - recordedAgo;
      const reading = {
        assetId: 'eq-102',
        recordedAt,
        receivedAt: receiptOffset === null ? null : recordedAt + receiptOffset,
        temperatureC: 93.2,
        vibrationMms: 6.4,
        source,
      };
      const samples = mode === 'integrated' ? [reading] : [];
      const older = { ...reading, recordedAt: recordedAt - 10 * 60_000 };
      const gap = { from: older.recordedAt, to: reading.recordedAt };
      const alerts = alertEpisode === 'none' ? [] : [{
        id: 7, assetId: 'eq-102', metric: 'temperatureC', value: 93.2, threshold: 85,
        source: 'simulator', openedAt: 1_799_000_000_000,
        closedAt: alertEpisode === 'closed' ? 1_799_000_120_000 : null,
      }];
      return Response.json({
        ...params, mode, latest: samples, alerts,
        history: historyWithGap ? [older, reading] : samples,
        ...(historyWithGap ? { chartGaps: [gap] } : {}),
        sensorMaxAgeMsByAsset: { 'eq-102': 2100000 },
        ...(params['cadence'] === '1' && mode === 'integrated' ? { observedIntervalMs: 1800000 } : {}),
      });
    });
    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Dashboard);
    component = fixture.componentInstance;
    await fixture.whenStable();
    const inspector = fixture.nativeElement.querySelector('dialog.modal-card') as HTMLDialogElement;
    inspector.showModal = () => inspector.setAttribute('open', '');
  });

  it.each([
    [12_000, '12 s após a coleta'],
    [-900, 'Coleta à frente do recebimento'],
    [null, 'Horário de recebimento indisponível'],
  ] as const)('shows the receipt status for an offset of %s', async (offset, label) => {
    fixture.destroy();
    mode = 'integrated';
    recordedAgo = 20_000;
    receiptOffset = offset;
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openMonitoring();
    expect(panel.querySelector('.collection-delivery')?.textContent?.trim()).toBe(label);
    const times = Array.from(panel.querySelectorAll<HTMLTimeElement>('.collection time'));
    expect(times).toHaveLength(offset === null ? 1 : 2);
    if (offset !== null) {
      expect(Date.parse(times[1].dateTime) - Date.parse(times[0].dateTime)).toBe(offset);
    }
  });

  afterEach(() => vi.unstubAllGlobals());

  it('closes the compact menu on Escape and when switching pages', async () => {
    const page: HTMLElement = fixture.nativeElement;
    const toggle = page.querySelector<HTMLButtonElement>('.menu-toggle')!;
    const nav = page.querySelector<HTMLElement>('#dashboard-navigation')!;
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(nav.classList.contains('expanded')).toBe(true);
    nav.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);

    toggle.click();
    fixture.detectChanges();
    await openCatalog();
    expect(nav.classList.contains('expanded')).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  async function openCatalog(): Promise<HTMLElement> {
    const page: HTMLElement = fixture.nativeElement;
    page.querySelectorAll<HTMLButtonElement>('.primary-nav button')[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    return page.querySelector<HTMLElement>('app-equipment-catalog')!;
  }

  it('paginates the fleet and keeps the filtered asset when opening monitoring', async () => {
    const catalog = await openCatalog();
    const click = (selector: string) => {
      catalog.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    };
    expect(catalog.querySelectorAll('article')).toHaveLength(6);
    expect(catalog.querySelectorAll('.spark')).toHaveLength(12);
    click('[aria-label="Próxima página"]');
    expect(catalog.querySelector('.pagination')?.textContent).toContain('7–12 de 12');
    click('.status-row .anomaly');
    expect(catalog.querySelectorAll('article')).toHaveLength(1);
    expect(catalog.querySelector('article h2')?.textContent).toContain('Motobomba #102');
    click('.status-row .all');
    click('.modes button:last-child');
    const input = catalog.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = 'eq-008';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(catalog.querySelectorAll('.list article')).toHaveLength(1);
    click('.open');
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[aria-label="Equipamento monitorado"]').value).toBe(
      'eq-008',
    );
  });

  it('keeps the catalog free of simulated curves when no sensor history has arrived', async () => {
    fixture.destroy();
    mode = 'integrated';
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const catalog = await openCatalog();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(catalog.querySelector('article.anomaly')?.textContent).toContain('93,2 °C');
      expect(catalog.querySelector('article.offline')?.textContent).toContain('—');
      expect(catalog.querySelector('.spark')).toBeNull();
    });
  });

  async function openMonitoring(): Promise<HTMLElement> {
    const page: HTMLElement = fixture.nativeElement;
    page.querySelectorAll<HTMLButtonElement>('.primary-nav button')[2].click();
    fixture.detectChanges();
    await fixture.whenStable();
    return page.querySelector<HTMLElement>('app-monitoring')!;
  }

  function openHistory(panel: HTMLElement) {
    const dialog = panel.querySelector<HTMLDialogElement>(
      'dialog[aria-labelledby="monitor-history"]',
    )!;
    dialog.showModal = () => dialog.setAttribute('open', '');
    panel.querySelector<HTMLButtonElement>('footer .actions button')!.click();
    fixture.detectChanges();
    return dialog;
  }

  it('shows two live curves and lets the operator pause, change range and select an asset', async () => {
    const panel = await openMonitoring();
    expect(panel.querySelector('.collection')).toBeNull();
    expect(panel.querySelector('app-pump-3d-viewer')).toBeTruthy();
    expect(panel.querySelectorAll('.curve')).toHaveLength(2);
    expect(panel.querySelector('footer')?.textContent).toContain('Temperatura do mancal');
    panel.querySelector<HTMLButtonElement>('.controls button')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('.live')?.textContent).toContain('Pausado');
    const history = openHistory(panel);
    const hourCount = history.querySelectorAll('tbody tr').length;
    expect(hourCount).toBeGreaterThan(0);
    history.dispatchEvent(new Event('close'));
    fixture.detectChanges();
    const period = panel.querySelector<HTMLSelectElement>('.period select')!;
    expect(period.value).toBe('1h');
    period.value = '12h';
    period.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(openHistory(panel).querySelectorAll('tbody tr').length).toBeGreaterThan(hourCount);
    expect(reviewQueries).toHaveLength(0);
    history.dispatchEvent(new Event('close'));
    const asset = panel.querySelector<HTMLSelectElement>('.equipment select')!;
    asset.value = 'eq-007';
    asset.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(panel.querySelector('.badge')?.textContent).toContain('Operacional');
    expect(panel.querySelector('footer')?.textContent).toContain('Operação normal');
  });

  it('uses sensor readings and never fills integrated charts with demo values', async () => {
    fixture.destroy();
    mode = 'integrated';
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openMonitoring();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(panel.querySelector('.chart strong')?.textContent).toContain('93,2 °C');
      expect(panel.querySelector('.blue strong')?.textContent).toContain('6,4 mm/s');
      expect(panel.querySelector('.stats strong')?.textContent).toBe('—');
      expect(panel.querySelector('.limit')?.textContent).toContain('85 °C');
      const collection = panel.querySelector('.collection');
      expect(collection?.textContent).toContain('Simulador externo');
      expect(collection?.querySelector('.collection-policy')?.textContent).toContain('Padrão do simulador');
      expect(collection?.textContent).toContain('30 min 0 s');
      expect(collection?.querySelector('time')?.dateTime).toMatch(/^\d{4}-/);
    });
  });

  it.each([
    ['sensor', 31 * 60_000, 'Configurado para este sensor', false],
    ['sensor', 36 * 60_000, 'Configurado para este sensor', true],
    ['simulator', 61_000, 'Padrão do simulador', true],
  ] as const)('uses the correct deadline for %s at %i ms', async (origin, age, label, stale) => {
    fixture.destroy();
    mode = 'integrated';
    source = origin;
    recordedAgo = age;
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openMonitoring();
    expect(panel.querySelector('.collection-policy')?.textContent).toContain(label);
    expect(panel.querySelector('.collection-note')?.textContent?.trim() ?? '')
      .toBe(stale ? 'Leitura desatualizada' : '');
    expect(panel.querySelector('header .badge')?.textContent?.trim()).toBe(stale ? 'Offline' : 'Com anomalia');
  });

  it('reviews raw readings on demand and keeps the same interval when filtering', async () => {
    fixture.destroy();
    mode = 'integrated';
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openMonitoring();
    expect(reviewQueries).toHaveLength(0);
    const dialog = openHistory(panel);
    await fixture.whenStable();
    expect(dialog.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(dialog.querySelectorAll('tr:first-child td.high')).toHaveLength(0);
    const buttons = dialog.querySelectorAll<HTMLButtonElement>('.filters button');
    buttons[1].click();
    await fixture.whenStable();
    expect(dialog.querySelectorAll('tbody tr')).toHaveLength(2);
    buttons[2].click();
    await fixture.whenStable();
    expect(buttons[2].getAttribute('aria-pressed')).toBe('true');
    expect(dialog.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(dialog.querySelectorAll('td.high')).toHaveLength(2);
    expect(dialog.querySelector('tbody')?.textContent).toContain('Simulador');
    expect(reviewQueries.map((q) => q.get('filter'))).toEqual(['all', 'any', 'both']);
    expect(new Set(reviewQueries.map((q) => q.get('until'))).size).toBe(1);
    expect(reviewQueries[0].get('assetId')).toBe('eq-102');
  });

  it('breaks both integrated curves and shows both isolated samples across a gap', async () => {
    fixture.destroy();
    mode = 'integrated';
    historyWithGap = true;
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openMonitoring();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(panel.querySelectorAll('.gap-band')).toHaveLength(2);
      expect(panel.querySelectorAll('.gap-legend')).toHaveLength(2);
      expect(panel.querySelectorAll('.plot .point')).toHaveLength(4);
      for (const line of panel.querySelectorAll('.curve path[vector-effect]')) {
        expect(line.getAttribute('d')).toMatch(/^M[^C]+ M[^C]+$/);
      }
    });
  });

  it('allows retry after a review error instead of substituting demo data', async () => {
    fixture.destroy();
    mode = 'integrated';
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openMonitoring();
    unavailable = true;
    const dialog = openHistory(panel);
    await fixture.whenStable();
    expect(dialog.querySelector('tbody')).toBeNull();
    unavailable = false;
    dialog.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    await fixture.whenStable();
    expect(dialog.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  async function openAnalytics(): Promise<HTMLElement> {
    const page: HTMLElement = fixture.nativeElement;
    page.querySelectorAll<HTMLButtonElement>('.primary-nav button')[3].click();
    fixture.detectChanges();
    await fixture.whenStable();
    return page.querySelector<HTMLElement>('app-analytics')!;
  }

  it('renders the analytics view with KPIs, dual trend charts, intelligent diagnosis and opens monitoring', async () => {
    const panel = await openAnalytics();
    expect(panel.querySelector('h1')?.textContent).toContain('Análises');
    expect(panel.querySelectorAll('.kpi-card')).toHaveLength(4);
    expect(panel.textContent).toContain('78,4 °C');
    expect(panel.textContent).toContain('4,2 mm/s');
    expect(panel.textContent).toContain('99,3%');
    expect(panel.textContent).toContain('Tendências do equipamento');
    expect(panel.textContent).toContain('Semana anterior');
    expect(panel.querySelectorAll('.curve')).toHaveLength(2);
    expect(panel.textContent).toContain('Aquecimento do mancal');
    expect(panel.textContent).toContain('Solicitar inspeção do mancal.');

    const periodSelect = panel.querySelector<HTMLSelectElement>('.period select')!;
    periodSelect.value = '30d';
    periodSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(panel.textContent).toContain('Mês anterior');

    const equipSelect = panel.querySelector<HTMLSelectElement>('.equipment select')!;
    equipSelect.value = 'eq-007';
    equipSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(panel.textContent).toContain('Operação dentro da faixa nominal');

    panel.querySelector<HTMLButtonElement>('.open-monitor-btn')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('app-monitoring')).toBeTruthy();
  });

  async function openAlerts(): Promise<HTMLElement> {
    const page: HTMLElement = fixture.nativeElement;
    page.querySelectorAll<HTMLButtonElement>('.primary-nav button')[4].click();
    fixture.detectChanges();
    await fixture.whenStable();
    return page.querySelector<HTMLElement>('app-alerts')!;
  }

  it('keeps an acknowledged integrated episode active until a recorded return to the limit', async () => {
    fixture.destroy();
    mode = 'integrated';
    alertEpisode = 'open';
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openAlerts();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(panel.querySelector('.episode-summary')?.textContent).toContain('Episódio em aberto');
    });
    const button = panel.querySelector<HTMLButtonElement>('.detail-actions .primary-action')!;
    button.click();
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(panel.querySelector('.status-tabs button.active')?.textContent).toContain('Ativos (1)');
    expect(panel.querySelector('.episode-summary time')).toBeTruthy();
    expect(panel.querySelector('.episode-summary')?.textContent).not.toContain('Duração registrada');
  });

  it('shows the closure and recorded duration for an unacknowledged historical episode', async () => {
    fixture.destroy();
    mode = 'integrated';
    alertEpisode = 'closed';
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const panel = await openAlerts();
    panel.querySelectorAll<HTMLButtonElement>('.status-tabs button')[1].click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const cycle = panel.querySelector('.episode-summary');
      expect(cycle?.textContent).toContain('Episódio encerrado');
      expect(cycle?.textContent).toContain('Simulador externo');
      expect(cycle?.textContent).toContain('2 min 0 s');
      expect(cycle?.querySelectorAll('time')).toHaveLength(2);
      expect(panel.querySelector('.detail-actions .primary-action')?.textContent).toContain('Reconhecer alerta');
    });
  });

  it('stores alert context and opens the same linked order after completion', async () => {
    const key = 'pulso-industrial.maintenance.v1';
    const orderKey = 'pulso-industrial.orders.v1.unit-sp1.demo';
    localStorage.removeItem(key);
    localStorage.removeItem(orderKey);
    try {
      const panel = await openAlerts();
      const page: HTMLElement = fixture.nativeElement;
      const dialog = page.querySelector<HTMLDialogElement>('dialog[aria-label="Agendar manutenção"]')!;
      dialog.showModal = () => dialog.setAttribute('open', '');
      dialog.close = () => {
        dialog.removeAttribute('open');
        dialog.dispatchEvent(new Event('close'));
      };
      panel.querySelector<HTMLButtonElement>('.detail-actions .secondary-action')!.click();
      fixture.detectChanges();
      const evidence = dialog.querySelector('[aria-label="Alerta vinculado"]');
      expect(evidence?.textContent).toContain('Demonstração');
      expect(evidence?.textContent).toContain('Temperatura do mancal elevada');
      expect(evidence?.textContent).toContain('91,2 °C');
      const date = dialog.querySelector<HTMLInputElement>('input[name="date"]')!;
      date.value = date.min;
      dialog.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
      fixture.detectChanges();
      expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toMatchObject([
        { alertContext: { source: 'demo', equipment: 'Motobomba #102', value: 91.2, limit: 85 } },
      ]);
      const alreadyLinked = panel.querySelector<HTMLButtonElement>('.detail-actions .secondary-action')!;
      expect(alreadyLinked.textContent).toContain('Ver ordem vinculada');
      alreadyLinked.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(page.querySelector('app-maintenance [aria-label="Alerta vinculado"]')?.textContent)
        .toContain('Temperatura do mancal elevada');
      const advance = page.querySelector<HTMLButtonElement>('app-maintenance .start-service-btn')!;
      advance.click();
      fixture.detectChanges();
      advance.click();
      fixture.detectChanges();
      const alertsAgain = await openAlerts();
      const completedLink = alertsAgain.querySelector<HTMLButtonElement>('.detail-actions .secondary-action')!;
      expect(completedLink.textContent).toContain('Ver ordem vinculada');
      completedLink.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(page.querySelector('app-maintenance .detail-code-row .status-pill')?.textContent)
        .toContain('Concluída');
      expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toEqual([]);
    } finally {
      localStorage.removeItem(key);
      localStorage.removeItem(orderKey);
    }
  });

  it('renders the master-detail alerts screen, switches selected alert, acknowledges to history and opens monitoring', async () => {
    const panel = await openAlerts();
    expect(panel.querySelector('h1')?.textContent).toContain('Alertas');
    expect(panel.querySelector('.status-tabs button.active')?.textContent).toContain('Ativos (4)');
    const cards = panel.querySelectorAll<HTMLButtonElement>('.alert-card');
    expect(cards).toHaveLength(4);
    expect(panel.querySelector('.detail-title')?.textContent).toContain(
      'Temperatura do mancal elevada',
    );
    expect(panel.textContent).toContain('6,2 °C acima do limite');
    expect(panel.textContent).toContain('Limite 85 °C');

    // Select 4th alert: Bateria do sensor baixa
    cards[3].click();
    fixture.detectChanges();
    expect(panel.querySelector('.detail-title')?.textContent).toContain('Bateria do sensor baixa');
    expect(panel.querySelector('.hero-reading strong')?.textContent).toContain('18%');

    // Acknowledge selected alert and verify active count drops from 4 to 3
    panel.querySelector<HTMLButtonElement>('.primary-action')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('.status-tabs button.active')?.textContent).toContain('Ativos (3)');
    expect(panel.querySelectorAll('.alert-card')).toHaveLength(3);

    // Switch to Histórico tab and verify acknowledged alerts are listed
    panel.querySelectorAll<HTMLButtonElement>('.status-tabs button')[1].click();
    fixture.detectChanges();
    expect(panel.querySelectorAll('.alert-card').length).toBeGreaterThanOrEqual(2);

    // Open monitoring from selected alert
    panel.querySelector<HTMLButtonElement>('.monitor-link')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('app-monitoring')).toBeTruthy();
  });

  async function openMaintenance(): Promise<HTMLElement> {
    const page: HTMLElement = fixture.nativeElement;
    page.querySelectorAll<HTMLButtonElement>('.primary-nav button')[5].click();
    fixture.detectChanges();
    await fixture.whenStable();
    return page.querySelector<HTMLElement>('app-maintenance')!;
  }

  it('renders work orders, paginates, tracks checklist steps, starts service and jumps to alerts', async () => {
    const panel = await openMaintenance();
    expect(panel.querySelector('h1')?.textContent).toContain('Manutenção');
    const kpiNumbers = Array.from(panel.querySelectorAll('.kpi-card strong')).map((n) =>
      n.textContent?.trim(),
    );
    expect(kpiNumbers).toEqual(['3', '2', '4', '18']);
    expect(panel.querySelectorAll('.order-row')).toHaveLength(5);
    expect(panel.querySelector('.pagination-summary')?.textContent).toContain('1–5 de 9');
    expect(panel.querySelector('.order-code')?.textContent).toContain('OS-0248');
    expect(panel.querySelector('.checklist-progress')?.textContent).toBe('0/3');

    // Check first checklist item -> 1/3
    const firstCheck = panel.querySelector<HTMLInputElement>('.check-row input[type=checkbox]')!;
    firstCheck.click();
    fixture.detectChanges();
    expect(panel.querySelector('.checklist-progress')?.textContent).toBe('1/3');

    // Click Iniciar serviço -> OS-0248 moves from Pendente (3->2) to Em andamento (2->3)
    panel.querySelector<HTMLButtonElement>('.start-service-btn')!.click();
    fixture.detectChanges();
    const updatedKpis = Array.from(panel.querySelectorAll('.kpi-card strong')).map((n) =>
      n.textContent?.trim(),
    );
    expect(updatedKpis).toEqual(['2', '3', '4', '18']);

    // Navigate to page 2 -> 6–9 de 9
    panel.querySelector<HTMLButtonElement>('[aria-label="Próxima página"]')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('.pagination-summary')?.textContent).toContain('6–9 de 9');
    expect(panel.querySelectorAll('.order-row')).toHaveLength(4);

    // Click Ver alerta on OS-0248 -> opens Alertas screen
    panel.querySelector<HTMLButtonElement>('.alert-link')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('app-alerts')).toBeTruthy();
  });

  async function openReports(): Promise<HTMLElement> {
    const page: HTMLElement = fixture.nativeElement;
    page.querySelectorAll<HTMLButtonElement>('.primary-nav button')[6].click();
    fixture.detectChanges();
    await fixture.whenStable();
    return page.querySelector<HTMLElement>('app-reports')!;
  }

  it('renders the reports library, paginates 12 reports, switches format preview and steps preview pages', async () => {
    const panel = await openReports();
    expect(panel.querySelector('h1')?.textContent).toContain('Relatórios');
    expect(panel.querySelector('.pagination-summary')?.textContent).toContain('1–5 de 12');
    const rows = panel.querySelectorAll<HTMLElement>('.report-row');
    expect(rows).toHaveLength(5);
    expect(panel.querySelector('.sheet-header h3')?.textContent).toContain('Desempenho semanal');
    expect(panel.textContent).toContain('78,4 °C');
    expect(panel.textContent).toContain('4,2 mm/s');
    expect(panel.textContent).toContain('99,3%');
    expect(panel.textContent).toContain('91,2 °C');
    expect(panel.textContent).toContain('Alerta térmico no mancal · OS-0248');
    expect(panel.querySelector('.sheet-pager')?.textContent).toContain('1 de 3');
    expect(panel.querySelector('.download-cta')?.textContent).toContain('Baixar PDF');

    // Select 2nd report (Histórico de alertas · XLSX) and verify CTA updates to Baixar XLSX
    rows[1].click();
    fixture.detectChanges();
    expect(panel.querySelector('.sheet-header h3')?.textContent).toContain('Histórico de alertas');
    expect(panel.querySelector('.download-cta')?.textContent).toContain('Baixar XLSX');

    // Step preview page to 2 de 3
    panel.querySelector<HTMLButtonElement>('[aria-label="Próxima página da prévia"]')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('.sheet-pager')?.textContent).toContain('2 de 3');
    expect(panel.querySelector('.sheet-table')).toBeTruthy();

    // Paginate library to page 2 -> 6–10 de 12
    panel.querySelector<HTMLButtonElement>('[aria-label="Próxima página"]')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('.pagination-summary')?.textContent).toContain('6–10 de 12');
    expect(panel.querySelectorAll('.report-row')).toHaveLength(5);
  });

  async function openSettings(): Promise<HTMLElement> {
    localStorage.removeItem('pulso-industrial.settings.v1');
    const page: HTMLElement = fixture.nativeElement;
    page.querySelectorAll<HTMLButtonElement>('.primary-nav button')[8].click();
    fixture.detectChanges();
    await fixture.whenStable();
    return page.querySelector<HTMLElement>('app-settings')!;
  }

  it('renders the 8-category settings screen, reverts draft edits on cancel and syncs saved preferences with the dashboard', async () => {
    const panel = await openSettings();
    expect(panel.querySelector('h1')?.textContent).toContain('Configurações');
    const navItems = Array.from(panel.querySelectorAll('.settings-nav-item')).map((btn) =>
      btn.textContent?.trim(),
    );
    expect(navItems).toEqual([
      'Geral',
      'Plantas e setores',
      'Usuários e permissões',
      'Monitoramento',
      'Alertas e notificações',
      'Aparência',
      'Segurança',
      'Registro de atividades',
    ]);
    expect(panel.querySelector('.settings-nav-item.active')?.textContent).toContain('Geral');
    expect(panel.querySelector('.detail-head h2')?.textContent).toContain('Configurações gerais');
    expect(panel.textContent).toContain('Defina as preferências da unidade monitorada.');
    expect(panel.textContent).toContain('São Paulo (UTC−03:00)');
    expect(panel.textContent).toContain('Português (Brasil)');
    expect(panel.textContent).toContain('DD/MM/AAAA');
    expect(panel.textContent).toContain('Unidades de medida');
    expect(panel.textContent).toContain('Celsius (°C)');
    expect(panel.textContent).toContain('Atualizar painel automaticamente');
    expect(panel.textContent).toContain('Exibir novas leituras a cada 2 s.');

    const autoRefreshSwitch = panel.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Atualizar painel automaticamente"]',
    )!;
    expect(autoRefreshSwitch.getAttribute('aria-checked')).toBe('true');

    // Toggle off then click Cancelar -> reverts to true
    autoRefreshSwitch.click();
    fixture.detectChanges();
    expect(autoRefreshSwitch.getAttribute('aria-checked')).toBe('false');

    panel.querySelector<HTMLButtonElement>('.cancel-btn')!.click();
    fixture.detectChanges();
    expect(autoRefreshSwitch.getAttribute('aria-checked')).toBe('true');

    // Change default unit + pause auto-refresh and click Salvar alterações
    const unitSelect = panel.querySelector<HTMLSelectElement>(
      'select[aria-label="Unidade padrão"]',
    )!;
    unitSelect.value = 'unit-cp2';
    unitSelect.dispatchEvent(new Event('change'));
    autoRefreshSwitch.click();
    panel.querySelector<HTMLButtonElement>('.save-btn')!.click();
    fixture.detectChanges();

    expect(
      (fixture.nativeElement.querySelector('select[aria-label="Unidade monitorada"]') as HTMLSelectElement)
        .value,
    ).toBe('unit-cp2');
    expect(fixture.nativeElement.querySelector('.system-chip')?.textContent).toContain(
      'Demonstração pausada',
    );

    // Search settings sidebar -> jumps to Segurança
    const searchInput = panel.querySelector<HTMLInputElement>(
      'input[aria-label="Buscar configuração"]',
    )!;
    searchInput.value = '2fa';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(panel.querySelector('.detail-head h2')?.textContent).toContain('Segurança');

    localStorage.removeItem('pulso-industrial.settings.v1');
  });

  it('uses the integrated readings and keeps the 3D viewer during a telemetry failure', async () => {
    fixture.destroy();
    mode = 'integrated';
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector('.chart-heading')?.textContent).toContain('93,2');
      expect(element.textContent).toContain('API · Simulador externo');
      expect(element.querySelector('app-pump-3d-viewer')).toBeTruthy();
    });
    unavailable = true;
    const range = element.querySelector(
      'select[aria-label="Período do gráfico"]',
    ) as HTMLSelectElement;
    range.value = '12h';
    range.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.textContent).toContain('API de telemetria indisponível');
      expect(element.textContent).toContain('Sem leituras no período selecionado.');
      expect(element.querySelector('app-pump-3d-viewer')).toBeTruthy();
    });
  });

  it('shows the plant overview, selected pump, telemetry and alerts', () => {
    const el: HTMLElement = fixture.nativeElement;
    const brandImg = el.querySelector('.brand img') as HTMLImageElement | null;
    expect(brandImg).toBeTruthy();
    expect(brandImg?.getAttribute('src')).toBe('/images/logo-pulso-gear.png');
    expect(brandImg?.getAttribute('alt')).toBe('Pulso Industrial');
    expect(el.querySelectorAll('.dashboard-header nav button')).toHaveLength(9);
    const accountLinks = el.querySelectorAll('.toolbar-actions a');
    expect(accountLinks).toHaveLength(1);
    expect(accountLinks[0].textContent?.trim()).toBe('Entrar ou Cadastrar');
    expect(accountLinks[0].getAttribute('href')).toBe('/conta');
    expect(el.querySelectorAll('.shortcut-chip')).toHaveLength(5);
    expect(el.querySelector('.search-ai-btn')?.textContent).toContain('IA');
    expect(el.querySelector('.search-mic-btn')).toBeTruthy();
    expect(el.querySelectorAll('.kpi')).toHaveLength(4);
    expect(el.querySelector('.pump-stage')).toBeNull();
    expect(el.querySelector('img[src="/images/pump-overview.webp"]')).toBeNull();
    expect(el.querySelector('app-pump-3d-viewer')).toBeTruthy();
    expect(el.querySelectorAll('.hotspot-pin')).toHaveLength(4);
    expect(el.querySelectorAll('.part-tabs .part-tab')).toHaveLength(4);
    expect(el.querySelectorAll('.alert-item')).toHaveLength(3);
    expect(el.querySelector('h1')?.textContent).toContain('Motobomba #102');
    expect(el.querySelector('.chart-heading')?.textContent).toContain('Temperatura (°C)');
    expect(el.textContent).toContain('Planta São Paulo #01');
    expect(el.textContent).toContain('Agendar manutenção');
  });

  it('navigates via quick shortcut chips beneath the search bar', async () => {
    const el: HTMLElement = fixture.nativeElement;
    const chips = el.querySelectorAll('.shortcut-chip');
    (chips[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('Bomba #03');

    (chips[3] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.textContent).toContain('Biblioteca de relatórios');
  });

  it('opens the asset found by search and switches its chart to load', () => {
    const el: HTMLElement = fixture.nativeElement;
    const search = el.querySelector('input[type=search]') as HTMLInputElement;
    search.dispatchEvent(new Event('focus'));
    search.value = 'esteira';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelector('.search-results button')?.textContent).toContain('Esteira #02');
    el.querySelector('.search-box')!.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('Esteira #02');
    expect(el.querySelector('.pump-stage')).toBeNull();
    expect(el.querySelector('app-pump-3d-viewer')).toBeTruthy();
    expect(el.textContent).toContain('Roletes & Cinta');
    (el.querySelectorAll('.metric-tabs button')[2] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.chart-heading')?.textContent).toContain('Carga (kW)');
  });

  it('keeps a scheduled visit on the asset after reopening the dashboard', async () => {
    const el: HTMLElement = fixture.nativeElement;
    const dialog = el.querySelector('dialog:has(input[type=date])') as HTMLDialogElement;
    const form = dialog.querySelector('form')!;
    // jsdom does not implement the native dialog methods.
    dialog.showModal = () => dialog.setAttribute('open', '');
    dialog.close = () => {};
    el.querySelector<HTMLButtonElement>('.asset-footer button')!.click();
    fixture.detectChanges();
    const date = form.querySelector('input')!;
    date.value = date.min;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    const dateLabel = date.value.split('-').reverse().join('/');
    expect(el.querySelector('.next-maint')?.textContent).toContain(dateLabel);
    fixture.destroy();
    fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.next-maint').textContent).toContain(dateLabel);
    localStorage.removeItem('pulso-industrial.maintenance.v1');
  });

  it('should switch 3D pump component specification tabs interactively and render 3D models for other pumps', async () => {
    const el = fixture.nativeElement as HTMLElement;
    const partTabs = el.querySelectorAll('.part-tabs .part-tab');
    expect(partTabs.length).toBe(4);

    // Click tab 1: Voluta
    (partTabs[0] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.textContent).toContain('Ferro Fundido Nodular GGG-40');

    // Click tab 2: Rotor Centrífugo
    (partTabs[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('.part-detail-card')?.textContent).toContain('Ø 260 mm');

    // Switch to Bomba #03 and verify its dedicated multistage 3D pump configuration
    const chips = el.querySelectorAll('.shortcut-chip');
    (chips[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('h1')?.textContent).toContain('Bomba #03');
    expect(el.textContent).toContain('Estágios (4x)');

    // Switch to Bomba #08 via search and verify its vertical in-line cooling tower 3D pump configuration
    const search = el.querySelector('input[type=search]') as HTMLInputElement;
    search.dispatchEvent(new Event('focus'));
    search.value = 'Bomba #08';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector('.search-box')!.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('h1')?.textContent).toContain('Bomba #08');
    expect(el.textContent).toContain('Voluta In-Line');
  });

  it('should toggle full-screen 3D visualization mode and exit with button or Escape', () => {
    const el = fixture.nativeElement as HTMLElement;
    const fsBtn = el.querySelector('.fullscreen-btn') as HTMLButtonElement;
    expect(fsBtn).toBeTruthy();
    expect(fsBtn.textContent).toContain('Tela cheia');
    expect(el.querySelector('.pump-viewer-root.fullscreen')).toBeNull();

    fsBtn.click();
    fixture.detectChanges();
    expect(el.querySelector('.pump-viewer-root.fullscreen')).toBeTruthy();
    expect(el.querySelector('.fs-asset-badge')?.textContent).toContain('Motobomba #102');
    expect(fsBtn.textContent).toContain('Sair da tela cheia');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el.querySelector('.pump-viewer-root.fullscreen')).toBeNull();
    expect(fsBtn.textContent).toContain('Tela cheia');
  });

  it('should advance live telemetry readings when simulation steps forward', async () => {
    const beforeBars = (
      component as unknown as { performanceBars: () => { id: number }[] }
    ).performanceBars();
    const lastIdBefore = beforeBars[beforeBars.length - 1]?.id;

    (component as unknown as { stepLiveSimulation: (d: Date) => void }).stepLiveSimulation(
      new Date(2026, 11, 9, 10, 30, 15),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    const afterBars = (
      component as unknown as { performanceBars: () => { id: number }[] }
    ).performanceBars();
    const lastIdAfter = afterBars[afterBars.length - 1]?.id;
    expect(lastIdAfter).toBeGreaterThan(lastIdBefore ?? 0);
  });

  it('should open full 3D technical datasheet modal and mitigate anomaly', async () => {
    const el = fixture.nativeElement as HTMLElement;
    const ctaBtn = el.querySelector('.anomaly-cta') as HTMLButtonElement;
    ctaBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.textContent).toContain('KSB MegaCPK 100-250');

    const mitigateBtn = el.querySelector('.secondary-modal-btn') as HTMLButtonElement;
    expect(mitigateBtn).toBeTruthy();
    mitigateBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.textContent).toContain('Operação estabilizada');
  });

  it('should compute nearest hovered chart index and donut arcs accurately', () => {
    const wave = buildSmoothWavePaths([10, 25, 18, 40], 200, 40);
    expect(wave.linePath.startsWith('M0 ')).toBe(true);

    const donut = buildDonutChartView([
      {
        id: 'op',
        healthKey: 'operational',
        label: 'Operacionais',
        count: 11,
        percentage: 92,
        stroke: '#22c55e',
        dotTone: 'green',
      },
    ]);
    expect(donut.centerPercentageText).toBe('92%');

    const chart = buildTelemetryChartView({
      id: 't1',
      kind: 'temp',
      title: 'Temperatura (°C)',
      ariaLabel: 'Temperatura',
      unit: '°C',
      yMin: 40,
      yMax: 100,
      yTicks: [100, 80, 60, 40],
      yLabelX: 26,
      warningThreshold: 82,
      criticalThreshold: 88,
      strokeColor: '#fb923c',
      areaGradientId: 'g1',
      areaStartColor: '#f59e0b',
      areaMidColor: '#f59e0b',
      glowFilterId: 'f1',
      dotHaloColor: '#000',
      dotFillColor: '#fff',
      dotStrokeColor: '#f59e0b',
      currentValue: '78.5',
      deltaText: '▲ +2.3%',
      deltaTone: 'orange',
      xLabels: ['00h', '12h', '20h'],
      samples: [
        { timestamp: '00:00', value: 70 },
        { timestamp: '12:00', value: 89 },
        { timestamp: '20:00', value: 78.5 },
      ],
    });
    expect(chart.points[1]?.statusTone).toBe('critical');

    const fakeRect = { left: 100, width: 360 } as DOMRect;
    expect(findNearestPointIndex(136, fakeRect, 11)).toBe(0);
    expect(findNearestPointIndex(445, fakeRect, 11)).toBe(10);
  });
});
