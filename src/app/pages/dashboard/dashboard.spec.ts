import { ComponentFixture, TestBed } from '@angular/core/testing';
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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard],
    }).compileComponents();

    fixture = TestBed.createComponent(Dashboard);
    component = fixture.componentInstance;
    await fixture.whenStable();
    const inspector = fixture.nativeElement.querySelector('dialog.modal-card') as HTMLDialogElement;
    inspector.showModal = () => inspector.setAttribute('open', '');
  });

  it('shows the plant overview, selected pump, telemetry and alerts', () => {
    const el: HTMLElement = fixture.nativeElement;
    const brandImg = el.querySelector('.brand img') as HTMLImageElement | null;
    expect(brandImg).toBeTruthy();
    expect(brandImg?.getAttribute('src')).toBe('/images/logo-pulso-industrial.png');
    expect(brandImg?.getAttribute('alt')).toBe('Pulso Industrial');
    expect(el.querySelectorAll('.dashboard-header nav button')).toHaveLength(9);
    expect(el.querySelectorAll('.shortcut-chip')).toHaveLength(5);
    expect(el.querySelector('.search-ai-btn')?.textContent).toContain('IA');
    expect(el.querySelector('.search-mic-btn')).toBeTruthy();
    expect(el.querySelectorAll('.kpi')).toHaveLength(4);
    expect(el.querySelectorAll('.hotspot')).toHaveLength(4);
    expect(el.querySelectorAll('.alert-item')).toHaveLength(3);
    expect(el.querySelector('h1')?.textContent).toContain('Motobomba #102');
    expect(el.querySelector('.chart-heading')?.textContent).toContain('Temperatura (°C)');
    expect(el.textContent).toContain('Planta São Paulo #01');
    expect(el.textContent).toContain('Agendar manutenção');
  });

  it('navigates via quick shortcut chips beneath the search bar', () => {
    const el: HTMLElement = fixture.nativeElement;
    const chips = el.querySelectorAll('.shortcut-chip');
    (chips[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('Bomba #03');

    (chips[3] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Relatórios & Exportação de Telemetria');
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
    (el.querySelectorAll('.metric-tabs button')[2] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.chart-heading')?.textContent).toContain('Carga (kW)');
  });

  it('keeps a scheduled visit on the asset after reopening the dashboard', async () => {
    const el: HTMLElement = fixture.nativeElement;
    const dialog = el.querySelector('dialog:has(input[type=date])') as HTMLDialogElement;
    const form = dialog.querySelector('form')!;
    // jsdom does not implement HTMLDialogElement.close.
    dialog.close = () => {};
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

  it('should switch 3D pump component specification tabs interactively', async () => {
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.spot-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.part-detail-card')?.textContent).toContain('Ø 260 mm');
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
    expect(el.textContent).toContain('Ø 260 mm');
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
