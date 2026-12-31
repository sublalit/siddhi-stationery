import prisma from '@/lib/prisma';

export function computeSuggestedRestockQuantity(
  currentStock: number,
  minStock: number
): number {
  return Math.max(minStock * 2 - currentStock, 1);
}

/**
 * Syncs low-stock / out-of-stock Products into NeedItem rows (source = LOW_STOCK)
 * without duplicates, and auto-resolves LOW_STOCK NeedItems once stock > minStock.
 * Never interferes with MANUAL / custom Need List entries.
 */
export async function syncLowStockNeedItems(
  scope: { isDemo: boolean },
  productIds?: string[]
): Promise<{ created: number; resolved: number; escalated: number }> {
  try {
    const uniqueProductIds =
      productIds && productIds.length > 0
        ? Array.from(new Set(productIds.filter(Boolean)))
        : undefined;

    if (productIds && productIds.length > 0 && (!uniqueProductIds || uniqueProductIds.length === 0)) {
      return { created: 0, resolved: 0, escalated: 0 };
    }

    const [products, activeNeedItems] = await Promise.all([
      prisma.product.findMany({
        where: {
          ...scope,
          ...(uniqueProductIds ? { id: { in: uniqueProductIds } } : {}),
        },
        select: {
          id: true,
          name: true,
          currentStock: true,
          minStock: true,
          isService: true,
          unit: true,
          category: { select: { name: true } },
          vendor: { select: { name: true } },
        },
      }),
      prisma.needItem.findMany({
        where: {
          ...scope,
          isPurchased: false,
          productId: uniqueProductIds ? { in: uniqueProductIds } : { not: null },
        },
        select: {
          id: true,
          productId: true,
          priority: true,
          source: true,
          quantityUnit: true,
        },
      }),
    ]);

    if (products.length === 0) {
      return { created: 0, resolved: 0, escalated: 0 };
    }

    const activeByProductId = new Map<
      string,
      Array<(typeof activeNeedItems)[number]>
    >();
    for (const item of activeNeedItems) {
      if (!item.productId) continue;
      const bucket = activeByProductId.get(item.productId) ?? [];
      bucket.push(item);
      activeByProductId.set(item.productId, bucket);
    }

    const toCreate: Array<{
      itemName: string;
      quantityUnit: string;
      categoryNote: string | null;
      priority: 'NORMAL' | 'URGENT';
      isPurchased: false;
      source: 'LOW_STOCK';
      productId: string;
      isDemo: boolean;
    }> = [];
    const toEscalateIds: string[] = [];
    const toResolveIds: string[] = [];

    for (const product of products) {
      const existingActive = activeByProductId.get(product.id) ?? [];

      // Service items (print/photocopy/digital) are never tracked for stock or low-stock alerts
      if (product.isService) {
        for (const existing of existingActive) {
          if (existing.source === 'LOW_STOCK') {
            toResolveIds.push(existing.id);
          }
        }
        continue;
      }

      const stock = Number(product.currentStock ?? 0);
      const rawThreshold =
        product.minStock !== null && product.minStock !== undefined
          ? Number(product.minStock)
          : NaN;
      const threshold = Number.isNaN(rawThreshold) ? 5 : rawThreshold;

      // Treat minStock === 0 as low-stock alert disabled (only flag if stock < 0)
      const isBelowThreshold = threshold > 0 ? stock <= threshold : stock < 0;

      if (isBelowThreshold) {
        const shouldBeUrgent = stock === 0;
        if (existingActive.length === 0) {
          const suggestedQty = computeSuggestedRestockQuantity(stock, threshold);
          const unitLabel = product.unit?.trim() || 'units';
          toCreate.push({
            itemName: product.name,
            quantityUnit: `${suggestedQty} ${unitLabel}`,
            categoryNote: product.vendor?.name || product.category?.name || null,
            priority: shouldBeUrgent ? 'URGENT' : 'NORMAL',
            isPurchased: false,
            source: 'LOW_STOCK',
            productId: product.id,
            isDemo: scope.isDemo,
          });
        } else if (shouldBeUrgent) {
          // Escalate existing active auto LOW_STOCK item to URGENT when stock hits 0
          for (const existing of existingActive) {
            if (existing.source === 'LOW_STOCK' && existing.priority !== 'URGENT') {
              toEscalateIds.push(existing.id);
            }
          }
        }
      } else {
        // Stock is healthy (> minStock): auto-resolve ONLY auto-generated LOW_STOCK items
        for (const existing of existingActive) {
          if (existing.source === 'LOW_STOCK') {
            toResolveIds.push(existing.id);
          }
        }
      }
    }

    const ops: Promise<unknown>[] = [];
    if (toCreate.length > 0) {
      ops.push(prisma.needItem.createMany({ data: toCreate }));
    }
    if (toEscalateIds.length > 0) {
      ops.push(
        prisma.needItem.updateMany({
          where: { id: { in: toEscalateIds }, ...scope, source: 'LOW_STOCK' },
          data: { priority: 'URGENT' },
        })
      );
    }
    if (toResolveIds.length > 0) {
      ops.push(
        prisma.needItem.updateMany({
          where: { id: { in: toResolveIds }, ...scope, source: 'LOW_STOCK', isPurchased: false },
          data: { isPurchased: true },
        })
      );
    }

    if (ops.length > 0) {
      await Promise.all(ops);
    }

    return {
      created: toCreate.length,
      resolved: toResolveIds.length,
      escalated: toEscalateIds.length,
    };
  } catch (error) {
    // Non-fatal so low-stock auto-sync never blocks sales or product edits
    console.error('syncLowStockNeedItems error:', error);
    return { created: 0, resolved: 0, escalated: 0 };
  }
}
