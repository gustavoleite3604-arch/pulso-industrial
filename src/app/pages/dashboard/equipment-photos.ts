// Row-major order of the product photos in catalogo.png.
export const photos = [
  'eq-102',
  'eq-007',
  'eq-003',
  'eq-001',
  'eq-004',
  'eq-008',
  'eq-009',
  'eq-002',
  'eq-005',
  'eq-010',
  'eq-006',
  'eq-011',
];

export function photoPosition(id: string): string {
  const photo = photos.indexOf(id);
  return (photo % 3) * 50 + '% ' + (Math.floor(photo / 3) * 100) / 3 + '%';
}
