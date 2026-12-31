import { Component, computed, input } from '@angular/core';
import type { MaintenanceAlertContext as AlertContext } from './dashboard.models';
import type { SystemPreferences } from './preferences';

@Component({
  selector: 'app-maintenance-alert-context',
  template: `
    <section class="evidence" aria-label="Alerta vinculado">
      <div class="label">
        <svg aria-hidden="true"><use href="/icons.svg#alert-triangle" /></svg>
        Alerta vinculado <span>{{ view().source }}</span>
      </div>
      <strong>{{ context().title }}</strong>
      <small>{{ context().equipment }} @if (view().time) { · {{ view().time }} }</small>
      @if (view().value || view().limit) {
        <dl>
          @if (view().value) { <div><dt>Valor no alerta</dt><dd>{{ view().value }}</dd></div> }
          @if (view().limit) { <div><dt>Limite no alerta</dt><dd>{{ view().limit }}</dd></div> }
        </dl>
      }
    </section>
  `,
  styles: `
    :host { display: block; margin-block: 0.875em; min-width: 0; }
    .evidence {
      padding: 0.85em 1em;
      border: 1px solid #e8cda5;
      border-radius: 10px;
      color: #152840;
      background: #fff8ed;
      overflow-wrap: anywhere;
    }
    .label { display: flex; align-items: center; flex-wrap: wrap; gap: 0.45em; margin-bottom: 0.4em; color: #75410d; font-size: 0.86em; font-weight: 700; }
    .label svg { width: 1.15em; height: 1.15em; fill: none; stroke: currentColor; stroke-width: 1.6; }
    .label span { background: #f5e3c8; color: #62390e; border-radius: 5px; padding: 0.2em 0.5em; }
    small { display: block; margin-top: 0.3em; color: #41546a; }
    dl { display: flex; flex-wrap: wrap; gap: 0.55em 1.55em; margin: 0.65em 0 0; padding-top: 0.55em; border-top: 1px solid #e8cda5; }
    dt { color: #41546a; font-size: 0.84em; }
    dd { margin: 0.12em 0 0; font-weight: 700; font-variant-numeric: tabular-nums; }
  `,
})
export class MaintenanceAlertContext {
  readonly context = input.required<AlertContext>();
  readonly preferences = input.required<SystemPreferences>();

  protected readonly view = computed(() => {
    const entry = this.context();
    const prefs = this.preferences();
    const labels = { sensor: 'Sensor', simulator: 'Simulador externo', demo: 'Demonstração' };
    const time = entry.openedAt === undefined ? entry.demoTime : new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short', timeStyle: 'short', timeZone: prefs.timezone,
    }).format(entry.openedAt);
    const format = (value: number | undefined) => {
      if (!Number.isFinite(value)) return '';
      let converted = value!;
      let unit = entry.unit;
      if (unit === '°C' && prefs.tempUnit === 'Fahrenheit (°F)') {
        converted = converted * 1.8 + 32;
        unit = '°F';
      } else if (unit === '°C' && prefs.tempUnit === 'Kelvin (K)') {
        converted += 273.15;
        unit = 'K';
      } else if (unit === 'mm/s' && prefs.vibUnit === 'in/s') {
        converted /= 25.4;
        unit = 'in/s';
      }
      return [converted.toLocaleString('pt-BR', { maximumFractionDigits: unit === 'in/s' ? 3 : 2 }), unit]
        .filter(Boolean).join(' ');
    };
    return { source: labels[entry.source], time, value: format(entry.value), limit: format(entry.limit) };
  });
}
