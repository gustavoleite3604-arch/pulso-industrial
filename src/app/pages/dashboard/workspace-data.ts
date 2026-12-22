import { linkedSignal, signal } from '@angular/core';

/** Local collections are isolated by plant and source. Never write during prerender. */
export function localCollection<T>(key: () => string, initial: readonly T[] = []) {
  const warning = signal('');
  const items = linkedSignal<readonly T[]>(() => {
    const name = key();
    try {
      const data: unknown = JSON.parse(localStorage.getItem(name) ?? 'null');
      if (Array.isArray(data)) return data;
    } catch { /* Storage unavailable or invalid. */ }
    return initial;
  });
  function save(next: readonly T[]) {
    items.set(next);
    try {
      localStorage.setItem(key(), JSON.stringify(next));
      warning.set('');
    } catch {
      warning.set('Armazenamento indisponível. As alterações valem apenas nesta tela.');
    }
  }
  return { items: items.asReadonly(), save, warning: warning.asReadonly() };
}
