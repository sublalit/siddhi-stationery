export const PRODUCT_UNIT_OPTIONS = [
  'units',
  'packs',
  'boxes',
  'reams',
  'sets',
  'bundles',
] as const;

export function parseNeedQuantity(quantityUnit: string): {
  quantity: number;
  unit: string;
} {
  const trimmed = (quantityUnit || '').trim();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  const rawQty = match ? parseFloat(match[1]) : 1;
  const quantity = !isNaN(rawQty) && rawQty > 0 ? Math.max(1, Math.round(rawQty)) : 1;

  const rawUnit = (match ? match[2] : trimmed).trim().toLowerCase();
  if (!rawUnit) return { quantity, unit: 'units' };
  if (rawUnit.includes('bundle')) return { quantity, unit: 'bundles' };
  if (rawUnit.includes('ream')) return { quantity, unit: 'reams' };
  if (rawUnit.includes('box')) return { quantity, unit: 'boxes' };
  if (rawUnit.includes('pack') || rawUnit.includes('pkt')) return { quantity, unit: 'packs' };
  if (rawUnit.includes('set')) return { quantity, unit: 'sets' };
  return { quantity, unit: 'units' };
}

export function generateProductSku(name: string): string {
  const letters = (name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 3);
  const prefix = letters.length >= 2 ? letters : (name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'PRD');
  const suffix = String(Math.floor(100 + Math.random() * 900));
  return `${prefix}-${suffix}`;
}
