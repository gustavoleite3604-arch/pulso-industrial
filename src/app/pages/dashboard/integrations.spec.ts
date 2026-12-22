import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import assets from '../../../telemetry/assets.json';
import { Integrations } from './integrations';

describe('Integrações', () => {
  let fixture: ComponentFixture<Integrations>;
  let el: HTMLElement;
  const key = 'pulso.integrations.v1.unit-test';
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Integrations] }).compileComponents();
    fixture = TestBed.createComponent(Integrations);
    el = fixture.nativeElement;
    const inputs = {
      unit: { id: 'unit-test', cityState: 'Unidade de teste' },
      fleet: assets,
      demo: true,
      unavailable: false,
      readings: new Map(),
      sampleTime: Date.now(),
      interval: 2,
    };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  });
  afterEach(() => {
    for (const suffix of ['.demo', '.api']) localStorage.removeItem(key + suffix);
    vi.unstubAllGlobals();
  });
  async function change(selector: string, value: string) {
    const field = el.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input'));
    await fixture.whenStable();
  }
  it('filters connections, selects matching readings and resets to the catalog', async () => {
    await fixture.whenStable();
    expect(el.querySelectorAll('.row')).toHaveLength(5);
    expect(el.querySelector('.detail h2')?.textContent).toContain('Gateway MQTT');
    expect(el.querySelector('.temperature')?.textContent).toContain('91,4');
    await change('.tools input', 'manutencao');
    expect(el.querySelector('.detail h2')?.textContent).toContain('API REST');
    await change('.tools select', 'retry');
    expect(el.querySelector('.metrics')).toBeNull();
    el.querySelector<HTMLButtonElement>('.empty button')!.click();
    await fixture.whenStable();
    await change('.tools select', 'retry');
    expect(el.querySelector('.detail h2')?.textContent).toContain('Webhook');
    expect(el.querySelector('.last')?.textContent).toContain('Sem leitura');
    el.querySelector<HTMLButtonElement>('.tabs button:last-child')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('.row')).toHaveLength(5);
    expect(el.querySelector('.intro')).toBeTruthy();
  });
  it('keeps demo connections and tests out of the integrated unit', async () => {
    await fixture.whenStable();
    const fetch = vi
      .fn()
      .mockResolvedValue(Response.json({ unitId: 'unit-test', mode: 'demo', latest: [] }));
    vi.stubGlobal('fetch', fetch);
    el.querySelector<HTMLButtonElement>('.test')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.notice')?.textContent).toContain('Teste demonstrativo');
    });
    expect(fetch.mock.calls[0][0]).toContain(
      '/api/telemetry/snapshot?unitId=unit-test&assetId=eq-102',
    );
    expect(localStorage.getItem(key + '.demo')).toContain('Teste demonstrativo');
    fixture.componentRef.setInput('demo', false);
    fixture.componentRef.setInput(
      'readings',
      new Map([['eq-102', { recordedAt: Date.now(), temperatureC: 64.2, vibrationMms: 3.8 }]]),
    );
    await fixture.whenStable();
    expect(el.querySelectorAll('.row')).toHaveLength(1);
    expect(el.querySelector('.detail h2')?.textContent).toContain('API REST');
    expect(el.querySelector('.temperature')?.textContent).toContain('64,2');
    expect(el.querySelector('.vibration')?.textContent).toContain('3,8');
    expect(el.querySelector('.log')?.textContent).not.toContain('Teste demonstrativo');
    fixture.componentRef.setInput('unavailable', true);
    await fixture.whenStable();
    expect(el.querySelector('.detail .badge')?.textContent).toContain('Sem sinal');
  });
});
