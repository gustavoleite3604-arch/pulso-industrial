import { Component, computed, input, linkedSignal, model, output, signal } from '@angular/core';
import {
  demoEquipment,
  normalize,
  readRegistrations,
  storageKey,
  typeOf,
  validTag,
} from './equipment-registration';
import { FormsModule } from '@angular/forms';
import catalog from '../../../telemetry/assets.json';
import { buildSmoothWavePaths } from './dashboard-chart.utils';
import type { EquipmentAsset, EquipmentHealth, PlantUnitOption } from './dashboard.models';
import type { SensorReading } from './telemetry-client';

import { photoPosition, photos } from './equipment-photos';
interface Trend {
  time?: number;
  temperature: number[];
  vibration: number[];
}

@Component({
  selector: 'app-equipment-catalog',
  imports: [FormsModule],
  templateUrl: './equipment-catalog.html',
  styleUrl: './equipment-catalog.css',
  host: {
    '(document:click)': 'closeMenu($event)',
    '(document:keydown.escape)': 'menu.set(null)',
  },
})
export class EquipmentCatalog {
  readonly assets = input.required<readonly EquipmentAsset[]>();
  readonly unit = input.required<PlantUnitOption>();
  readonly mode = input.required<'checking' | 'demo' | 'integrated'>();
  readonly readings = input.required<ReadonlyMap<string, SensorReading>>();
  readonly health = model<EquipmentHealth | 'all'>('all');
  readonly monitor = output<EquipmentAsset>();
  readonly inspect = output<EquipmentAsset>();
  readonly maintain = output<EquipmentAsset>();
  readonly registered = output<EquipmentAsset>();

  protected readonly query = signal('');
  protected readonly sector = signal('');
  protected readonly type = signal('');
  protected readonly list = signal(false);
  protected readonly menu = signal<string | null>(null);
  protected readonly expanded = signal(false);
  protected readonly minTemp = signal<number | null>(null);
  protected readonly minVib = signal<number | null>(null);
  protected readonly advancedCount = computed(
    () => Number(this.minTemp() !== null) + Number(this.minVib() !== null),
  );
  protected readonly error = signal('');
  protected readonly labels = {
    operational: 'Operacional',
    anomaly: 'Com anomalia',
    offline: 'Offline',
    maintenance: 'Em manutenção',
  };
  protected readonly sectors = computed(() =>
    [...new Set(this.assets().map((a) => a.sector))].sort(),
  );
  protected readonly types = computed(() => [...new Set(this.assets().map(typeOf))].sort());
  protected readonly tabs = computed(() => {
    const counts = this.assets();
    return (
      [
        { id: 'all', label: 'Todos', icon: 'layers' },
        { id: 'operational', label: 'Operacionais', icon: 'check-ring' },
        { id: 'anomaly', label: 'Com anomalia', icon: 'alert-triangle' },
        { id: 'offline', label: 'Offline', icon: 'clock-ring' },
        { id: 'maintenance', label: 'Em manutenção', icon: 'wrench' },
      ] as const
    )
      .map((tab) => ({
        ...tab,
        count: counts.filter((a) => tab.id === 'all' || a.health === tab.id).length,
      }))
      .filter(
        (t) => !['offline', 'maintenance'].includes(t.id) || t.count || t.id === this.health(),
      );
  });
  private readonly filters = computed(() => ({
    text: normalize(this.query()),
    health: this.health(),
    sector: this.sector(),
    type: this.type(),
    temp: this.minTemp(),
    vib: this.minVib(),
    unit: this.unit().id,
  }));
  private readonly results = computed(() => {
    const f = this.filters();
    return this.assets()
      .filter(
        (a) =>
          (f.health === 'all' || f.health === a.health) &&
          (!f.sector || a.sector === f.sector) &&
          (!f.type || typeOf(a) === f.type) &&
          (f.temp === null || a.temperature >= f.temp) &&
          (f.vib === null || a.vibration >= f.vib) &&
          normalize([a.code, a.name, a.id].join(' ')).includes(f.text),
      )
      .sort((a, b) => photos.indexOf(a.id) - photos.indexOf(b.id));
  });
  protected readonly page = linkedSignal({ source: this.filters, computation: () => 1 });
  protected readonly pages = computed(() =>
    Array.from({ length: Math.ceil(this.results().length / 6) }, (_, i) => i + 1),
  );
  protected readonly current = computed(() => Math.min(this.page(), this.pages().length || 1));
  protected readonly start = computed(() => (this.current() - 1) * 6);
  protected readonly total = computed(() => this.results().length);

  // Keep a short rolling series per asset. The same snapshot can be polled multiple times.
  private readonly trends = linkedSignal({
    source: () => ({
      assets: this.assets(),
      mode: this.mode(),
      unit: this.unit().id,
      readings: this.readings(),
    }),
    computation: (source, previous): Map<string, Trend> => {
      const next = new Map<string, Trend>();
      const same = previous?.source.mode === source.mode && previous.source.unit === source.unit;
      for (const a of source.assets) {
        if (a.health === 'offline') continue;
        const last = same ? previous?.value.get(a.id) : undefined;
        const time = source.readings.get(a.id)?.recordedAt;
        if (source.mode !== 'demo' && last && last.time === time) {
          next.set(a.id, last);
          continue;
        }
        const append = (series: number[] | undefined, value: number, scale: number) => {
          if (series) return [...series.slice(-17), value];
          if (source.mode !== 'demo') return [value];
          const phase = value * scale + a.id.charCodeAt(a.id.length - 1);
          return Array.from({ length: 17 }, (_, i) =>
            i === 16
              ? value
              : value +
                scale * (Math.sin(i * 1.4 + phase) + 0.6 * Math.cos(i * 2.2) - (16 - i) * 0.24),
          );
        };
        next.set(a.id, {
          time,
          temperature: append(last?.temperature, a.temperature, 0.18),
          vibration: append(last?.vibration, a.vibration, 0.04),
        });
      }
      return next;
    },
  });
  protected readonly cards = computed(() =>
    this.results()
      .slice(this.start(), this.start() + 6)
      .map((asset) => {
        const series = this.trends().get(asset.id);
        const metrics = (['temperature', 'vibration'] as const).map((key) => {
          const temp = key === 'temperature';
          const values = series?.[key] ?? [];
          return {
            label: temp ? 'Temperatura' : 'Vibração',
            icon: temp ? 'thermometer' : 'pulse',
            value: Number.isFinite(asset[key])
              ? asset[key].toFixed(1).replace('.', ',') + (temp ? ' °C' : ' mm/s')
              : '—',
            gradient: key + '-' + asset.id,
            path: values.length > 1 ? buildSmoothWavePaths(values, 110, 36, 5, 14) : null,
          };
        });
        return {
          asset,
          metrics,
          position: photoPosition(asset.modelId ?? asset.id),
        };
      }),
  );

  protected closeMenu(event: Event): void {
    if (!(event.target as Element)?.closest?.('.actions')) this.menu.set(null);
  }

  protected reset(): void {
    this.query.set('');
    this.sector.set('');
    this.type.set('');
    this.health.set('all');
    this.minTemp.set(null);
    this.minVib.set(null);
    this.page.set(1);
  }

  protected register(event: SubmitEvent, dialog: HTMLDialogElement): void {
    event.preventDefault();
    if (this.mode() !== 'demo') return;
    const data = new FormData(event.target as HTMLFormElement);
    const type = String(data.get('type'));
    const tag = String(data.get('tag')).trim().toUpperCase();
    const name = String(data.get('name')).trim();
    const sector = String(data.get('sector')).trim();
    const modelId = (catalog as EquipmentAsset[]).find((a) => typeOf(a) === type)?.id;
    if (!name || !sector || !validTag.test(tag) || !modelId) {
      this.error.set('Confira o nome, o setor e a tag do equipamento.');
      return;
    }
    const unitId = this.unit().id;
    const entry = { tag, modelId, name, sector };
    const asset = demoEquipment(entry, unitId);
    const saved = readRegistrations(unitId);
    if (
      saved.some((a) => normalize(a.tag) === normalize(tag)) ||
      this.assets().some(
        (a) =>
          normalize(a.code.split('#')[1] ?? '') === normalize(tag) ||
          normalize(a.id) === normalize(tag),
      )
    ) {
      this.error.set('Esta tag já está cadastrada na unidade.');
      return;
    }
    try {
      localStorage.setItem(storageKey(unitId), JSON.stringify([entry, ...saved]));
    } catch {
      this.error.set('Não foi possível salvar neste navegador. Verifique o armazenamento local.');
      return;
    }
    this.registered.emit(asset);
    this.reset();
    dialog.close();
  }
}
