import catalog from '../../../telemetry/assets.json';
import type { EquipmentAsset } from './dashboard.models';

export const typeOf = (asset: EquipmentAsset) => asset.code.split(' ')[0];
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
export const storageKey = (unitId: string) => 'pulso-industrial.equipment.v1.' + unitId;
type Registration = { modelId: string; tag: string; sector: string; name: string };
export const validTag = /^[a-z0-9][a-z0-9_-]{0,19}$/i;

export function demoEquipment(entry: Registration, unitId: string): EquipmentAsset {
  const template = (catalog as EquipmentAsset[]).find((asset) => asset.id === entry.modelId)!;
  return {
    ...template,
    modelId: template.id,
    id: 'demo-' + unitId + '-' + entry.tag.toLowerCase(),
    code: typeOf(template) + ' #' + entry.tag,
    name: entry.name,
    sector: entry.sector,
    health: 'operational',
    temperature: 76.5,
    vibration: 4.3,
  };
}

export function readRegistrations(unitId: string): Registration[] {
  try {
    const entries: Registration[] = JSON.parse(localStorage.getItem(storageKey(unitId)) ?? '[]');
    return entries.filter(
      (item) =>
        item &&
        catalog.some((a) => a.id === item.modelId) &&
        typeof item.tag === 'string' &&
        validTag.test(item.tag) &&
        typeof item.name === 'string' &&
        typeof item.sector === 'string',
    );
  } catch {
    return [];
  }
}

export function loadDemoEquipment(unitId: string): EquipmentAsset[] {
  return readRegistrations(unitId).map((item) => demoEquipment(item, unitId));
}
