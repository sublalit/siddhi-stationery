import type { QuickSaleProductOption } from '@/lib/actions/sales';

const STALE_MS = 60_000;

interface CacheEntry {
  products: QuickSaleProductOption[];
  updatedAt: number;
}

let cachedEntry: CacheEntry | null = null;
let inflightPromise: Promise<QuickSaleProductOption[] | null> | null = null;

export function readQuickSaleProductsCache(): {
  products: QuickSaleProductOption[] | null;
  isStale: boolean;
} {
  if (!cachedEntry) return { products: null, isStale: true };
  return {
    products: cachedEntry.products,
    isStale: Date.now() - cachedEntry.updatedAt > STALE_MS,
  };
}

export function setQuickSaleProductsCache(products: QuickSaleProductOption[]): void {
  cachedEntry = {
    products,
    updatedAt: Date.now(),
  };
}

/**
 * Deduplicates concurrent stale-while-revalidate refreshes across Quick Sale mounts.
 */
export async function refreshQuickSaleProductsCache(
  fetcher: () => Promise<{ success: boolean; products: QuickSaleProductOption[] }>
): Promise<QuickSaleProductOption[] | null> {
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetcher()
    .then((res) => {
      if (res.success) {
        setQuickSaleProductsCache(res.products);
        return res.products;
      }
      return null;
    })
    .catch((err) => {
      console.error('Quick sale product cache refresh failed:', err);
      return null;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

/**
 * Optimistically update cached product stock counts in-place without re-fetching all products.
 */
export function applyQuickSaleStockUpdates(
  updates: Array<{ productId: string; remainingStock: number }>
): QuickSaleProductOption[] | null {
  if (!cachedEntry || updates.length === 0) return cachedEntry?.products ?? null;
  const byId = new Map(updates.map((u) => [u.productId, u.remainingStock]));
  cachedEntry = {
    products: cachedEntry.products.map((p) =>
      byId.has(p.id) ? { ...p, currentStock: byId.get(p.id)! } : p
    ),
    updatedAt: cachedEntry.updatedAt,
  };
  return cachedEntry.products;
}
