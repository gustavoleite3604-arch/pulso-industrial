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
  });

  it('should render two-row horizontal navbar, fleet KPIs, live charts, and 3D pump viewer', () => {
    expect(component).toBeTruthy();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.pulso-navbar')).toBeTruthy();
    expect(el.querySelectorAll('.horizontal-nav .nav-item').length).toBe(6);
    expect(el.textContent).toContain('Planta São Paulo #01');
    expect(el.textContent).toContain('Pulso');
    expect(el.textContent).toContain('12');
    expect(el.textContent).toContain('78.5');
    expect(el.textContent).toContain('4.8');
    expect(el.textContent).toContain('312 kW');
    expect(el.textContent).toContain('Anomalia Detectada');
    expect(el.textContent).toContain('Motobomba #102');
    expect(el.textContent).toContain('m³/h');
    expect(el.textContent).toContain('RPM');
    expect(el.textContent).toContain('Raio-X');
    expect(el.textContent).toContain('Explodir');
  });

  it('should switch 3D pump component specification tabs interactively', async () => {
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
    expect(el.textContent).toContain('Ø 260 mm');
  });

  it('should advance live telemetry readings when simulation steps forward', async () => {
    const beforeBars = (component as unknown as { performanceBars: () => { id: number }[] }).performanceBars();
    const lastIdBefore = beforeBars[beforeBars.length - 1]?.id;

    (component as unknown as { stepLiveSimulation: (d: Date) => void }).stepLiveSimulation(
      new Date(2026, 11, 9, 10, 30, 15),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    const afterBars = (component as unknown as { performanceBars: () => { id: number }[] }).performanceBars();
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

    expect(el.textContent).toContain('Estabilização Ativa');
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
