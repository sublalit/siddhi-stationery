'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getScopeWhere } from '@/lib/dataScope';
import type { NeedItemDTO, NeedPriorityType } from '@/lib/exportNeedList';
import { parseNeedQuantity } from '@/lib/needListHelpers';
import { syncLowStockNeedItems } from '@/lib/lowStockNeedSync';

export interface SimpleCatalogOption {
  id: string;
  name: string;
}

export interface NeedListStockSyncResult {
  productId: string;
  productName: string;
  sku: string;
  addedQty: number;
  remainingStock: number;
  unit: string;
  createdNew: boolean;
}

export interface CreateProductFromNeedItemInput {
  needItemId: string;
  name: string;
  sku: string;
  categoryId: string;
  vendorId?: string | null;
  initialStock: number;
  sellingPrice?: number;
  costPrice?: number;
  unit?: string;
  rackLocation?: string;
  description?: string;
  performedBy?: string;
}

export interface InventorySuggestionItem {
  id: string;
  name: string;
  sku: string;
  currentStock: number;
  unit: string;
  categoryName: string | null;
  vendorName: string | null;
}

export interface CreateNeedItemInput {
  itemName: string;
  quantityUnit: string;
  categoryNote?: string;
  priority?: NeedPriorityType;
  productId?: string | null;
}

function getNeedItemDelegate() {
  const delegate = (prisma as unknown as { needItem?: typeof prisma.needItem })?.needItem;
  if (!delegate || typeof delegate.findMany !== 'function') {
    throw new Error(
      'NeedItem model is not available on Prisma Client. Run `npx prisma generate` and restart the server.'
    );
  }
  return delegate;
}

function formatNeedListError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code?: unknown }).code);
    if (code === 'P2021' || code === 'P2022') {
      return 'Need List table is not synced in the database. Run `npx prisma db push` and restart the server.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

function serializeNeedItem(item: {
  id: string;
  itemName: string;
  quantityUnit: string;
  categoryNote: string | null;
  priority: 'NORMAL' | 'URGENT';
  isPurchased: boolean;
  source?: 'MANUAL' | 'LOW_STOCK';
  productId: string | null;
  purchasedAddedToProductId?: string | null;
  stockSyncedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): NeedItemDTO {
  return {
    id: item.id,
    itemName: item.itemName,
    quantityUnit: item.quantityUnit,
    categoryNote: item.categoryNote,
    priority: item.priority,
    isPurchased: item.isPurchased,
    source: item.source ?? 'MANUAL',
    productId: item.productId,
    purchasedAddedToProductId: item.purchasedAddedToProductId ?? null,
    stockSyncedAt: item.stockSyncedAt ? item.stockSyncedAt.toISOString() : null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export async function getNeedListData(): Promise<{
  success: boolean;
  items: NeedItemDTO[];
  suggestions: InventorySuggestionItem[];
  categories: SimpleCatalogOption[];
  vendors: SimpleCatalogOption[];
  error?: string;
}> {
  try {
    const needItem = getNeedItemDelegate();
    const scope = await getScopeWhere();

    // Auto-sync existing low-stock / out-of-stock products before loading (deduplicated)
    await syncLowStockNeedItems(scope);

    const [rawItems, rawProducts, rawCategories, rawVendors] = await Promise.all([
      needItem.findMany({
        where: scope,
        orderBy: [{ isPurchased: 'asc' }, { createdAt: 'desc' }],
      }),
      prisma?.product
        ? prisma.product.findMany({
            where: scope,
            select: {
              id: true,
              name: true,
              sku: true,
              currentStock: true,
              unit: true,
              category: { select: { name: true } },
              vendor: { select: { name: true } },
            },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
      prisma?.category
        ? prisma.category.findMany({
            where: scope,
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
      prisma?.vendor
        ? prisma.vendor.findMany({
            where: scope,
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    const sortedItems = rawItems.map(serializeNeedItem).sort((a, b) => {
      if (a.isPurchased !== b.isPurchased) {
        return a.isPurchased ? 1 : -1;
      }
      if (!a.isPurchased && a.priority !== b.priority) {
        return a.priority === 'URGENT' ? -1 : 1;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const suggestions: InventorySuggestionItem[] = rawProducts.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      currentStock: p.currentStock,
      unit: p.unit,
      categoryName: p.category?.name ?? null,
      vendorName: p.vendor?.name ?? null,
    }));

    return {
      success: true,
      items: sortedItems,
      suggestions,
      categories: rawCategories,
      vendors: rawVendors,
    };
  } catch (error: unknown) {
    console.error('getNeedListData error:', error);
    return {
      success: false,
      items: [],
      suggestions: [],
      categories: [],
      vendors: [],
      error: formatNeedListError(error, 'Failed to load need list'),
    };
  }
}

export async function createNeedItem(input: CreateNeedItemInput): Promise<{
  success: boolean;
  item?: NeedItemDTO;
  error?: string;
}> {
  try {
    const needItem = getNeedItemDelegate();
    const itemName = input.itemName?.trim();
    const quantityUnit = input.quantityUnit?.trim();
    const categoryNote = input.categoryNote?.trim() || null;
    const priority: NeedPriorityType = input.priority === 'URGENT' ? 'URGENT' : 'NORMAL';

    if (!itemName) {
      return { success: false, error: 'Item name is required.' };
    }

    if (!quantityUnit) {
      return { success: false, error: 'Quantity / unit is required.' };
    }

    const scope = await getScopeWhere();

    let productId: string | null = input.productId?.trim() || null;
    if (productId && prisma?.product) {
      const productInScope = await prisma.product.findFirst({
        where: { id: productId, ...scope },
        select: { id: true },
      });
      if (!productInScope) {
        productId = null;
      }
    }

    const created = await needItem.create({
      data: {
        itemName,
        quantityUnit,
        categoryNote,
        priority,
        productId,
        isDemo: scope.isDemo,
      },
    });

    revalidatePath('/need-list');

    return { success: true, item: serializeNeedItem(created) };
  } catch (error: unknown) {
    console.error('createNeedItem error:', error);
    return {
      success: false,
      error: formatNeedListError(error, 'Failed to add item to need list'),
    };
  }
}

export async function toggleNeedItemPurchased(
  id: string,
  isPurchased: boolean,
  options?: {
    syncToProducts?: boolean;
    quantityOverride?: number;
    performedBy?: string;
  }
): Promise<{
  success: boolean;
  item?: NeedItemDTO;
  stockSynced?: NeedListStockSyncResult | null;
  alreadySynced?: boolean;
  error?: string;
}> {
  try {
    const needItem = getNeedItemDelegate();
    const scope = await getScopeWhere();
    const nextPurchased = Boolean(isPurchased);

    if (!nextPurchased || !options?.syncToProducts) {
      const existing = await needItem.findFirst({
        where: { id, ...scope },
        select: { id: true },
      });

      if (!existing) {
        return { success: false, error: 'Need list item not found.' };
      }

      // Preserve purchasedAddedToProductId & stockSyncedAt when un-ticking so re-ticking never double-increments!
      const updated = await needItem.update({
        where: { id },
        data: { isPurchased: nextPurchased },
      });

      revalidatePath('/need-list');

      return { success: true, item: serializeNeedItem(updated), stockSynced: null };
    }

    // Marking Purchased WITH stock sync enabled: increment linked Product inside one atomic transaction
    const txResult = await prisma.$transaction(async (tx) => {
      const existing = await tx.needItem.findFirst({
        where: { id, ...scope },
      });

      if (!existing) {
        throw new Error('Need list item not found.');
      }

      // If already synced previously, never increment stock again — just ensure isPurchased = true
      if (existing.stockSyncedAt) {
        const updated = await tx.needItem.update({
          where: { id },
          data: { isPurchased: true },
        });
        return { updated, stockSynced: null as NeedListStockSyncResult | null, alreadySynced: true };
      }

      // If unlinked, simply mark Purchased (caller opens Add-to-Products modal for unlinked items)
      if (!existing.productId) {
        const updated = await tx.needItem.update({
          where: { id },
          data: { isPurchased: true },
        });
        return { updated, stockSynced: null as NeedListStockSyncResult | null, alreadySynced: false };
      }

      const product = await tx.product.findFirst({
        where: { id: existing.productId, ...scope },
        select: { id: true, name: true, sku: true, unit: true, costPrice: true },
      });

      if (!product) {
        const updated = await tx.needItem.update({
          where: { id },
          data: { isPurchased: true },
        });
        return { updated, stockSynced: null as NeedListStockSyncResult | null, alreadySynced: false };
      }

      // Atomic conditional claim on stockSyncedAt === null guards against concurrent double-clicks
      const claim = await tx.needItem.updateMany({
        where: { id, ...scope, stockSyncedAt: null },
        data: {
          isPurchased: true,
          purchasedAddedToProductId: product.id,
          stockSyncedAt: new Date(),
        },
      });

      if (claim.count === 0) {
        const current = await tx.needItem.findUniqueOrThrow({ where: { id } });
        return { updated: current, stockSynced: null as NeedListStockSyncResult | null, alreadySynced: true };
      }

      const parsed = parseNeedQuantity(existing.quantityUnit);
      const override = options.quantityOverride;
      const qtyToAdd =
        typeof override === 'number' && Number.isFinite(override) && override > 0
          ? Math.max(1, Math.round(override))
          : parsed.quantity;

      const updatedProduct = await tx.product.update({
        where: { id: product.id },
        data: { currentStock: { increment: qtyToAdd } },
        select: { currentStock: true },
      });

      await tx.inventoryLog.create({
        data: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          type: 'Stock In',
          quantity: qtyToAdd,
          remaining: updatedProduct.currentStock,
          unitPrice: product.costPrice,
          supplier: existing.categoryNote || 'Need List Restock',
          batch: `NL-${Date.now()}`,
          reason: 'Restocked from Need List',
          referenceId: existing.id,
          performedBy: options.performedBy || 'Admin User',
          isDemo: scope.isDemo,
        },
      });

      const updated = await tx.needItem.findUniqueOrThrow({ where: { id } });
      return {
        updated,
        alreadySynced: false,
        stockSynced: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          addedQty: qtyToAdd,
          remainingStock: updatedProduct.currentStock,
          unit: product.unit,
          createdNew: false,
        },
      };
    });

    revalidatePath('/need-list');
    if (txResult.stockSynced) {
      revalidatePath('/products');
      revalidatePath('/');
    }

    return {
      success: true,
      item: serializeNeedItem(txResult.updated),
      stockSynced: txResult.stockSynced,
      alreadySynced: txResult.alreadySynced,
    };
  } catch (error: unknown) {
    console.error('toggleNeedItemPurchased error:', error);
    return {
      success: false,
      error: formatNeedListError(error, 'Failed to update item status'),
    };
  }
}

/**
 * Create a brand-new Product catalog record from an unlinked Need List item,
 * log initial Stock In, and atomically mark the NeedItem Purchased + synced.
 */
export async function createProductFromNeedItem(
  input: CreateProductFromNeedItemInput
): Promise<{
  success: boolean;
  item?: NeedItemDTO;
  stockSynced?: NeedListStockSyncResult;
  suggestion?: InventorySuggestionItem;
  error?: string;
}> {
  try {
    const scope = await getScopeWhere();
    const name = input.name?.trim();
    const sku = input.sku?.trim().toUpperCase();
    const categoryId = input.categoryId?.trim();
    const vendorId = input.vendorId?.trim() || null;
    const initialStock = Math.max(0, Math.round(Number(input.initialStock) || 0));
    const sellingPrice = Math.max(0, Number(input.sellingPrice) || 0);
    const costPrice = Math.max(0, Number(input.costPrice) || 0);
    const unit = input.unit?.trim() || 'units';
    const rackLocation = input.rackLocation?.trim() || 'A1-B1-S1';
    const description = input.description?.trim() || '';

    if (!name) return { success: false, error: 'Product name is required.' };
    if (!sku) return { success: false, error: 'SKU is required.' };
    if (!categoryId) return { success: false, error: 'Please select a category.' };

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.needItem.findFirst({
        where: { id: input.needItemId, ...scope },
      });
      if (!existing) throw new Error('Need list item not found.');
      if (existing.stockSyncedAt) {
        throw new Error('This Need List item has already been synced to Products.');
      }

      const category = await tx.category.findFirst({
        where: { id: categoryId, ...scope },
        select: { id: true, name: true },
      });
      if (!category) throw new Error('Selected category not found.');

      let vendorName: string | null = null;
      if (vendorId) {
        const vendor = await tx.vendor.findFirst({
          where: { id: vendorId, ...scope },
          select: { id: true, name: true },
        });
        if (!vendor) throw new Error('Selected vendor not found.');
        vendorName = vendor.name;
      }

      const newProduct = await tx.product.create({
        data: {
          name,
          sku,
          barcode: `890${Math.floor(100000000 + Math.random() * 900000000)}`,
          categoryId: category.id,
          vendorId,
          currentStock: initialStock,
          minStock: Math.max(1, Math.min(5, initialStock || 5)),
          maxStock: Math.max(500, initialStock * 5),
          sellingPrice,
          costPrice,
          unit,
          rackLocation,
          imageUrl:
            'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?w=500&auto=format&fit=crop',
          description,
          isDemo: scope.isDemo,
        },
      });

      // Atomic claim prevents duplicate creation on double click
      const claim = await tx.needItem.updateMany({
        where: { id: existing.id, ...scope, stockSyncedAt: null },
        data: {
          isPurchased: true,
          productId: newProduct.id,
          purchasedAddedToProductId: newProduct.id,
          stockSyncedAt: new Date(),
        },
      });
      if (claim.count === 0) {
        throw new Error('This Need List item was already synced.');
      }

      await tx.category.update({
        where: { id: category.id },
        data: { productCount: { increment: 1 } },
      });

      if (initialStock > 0) {
        await tx.inventoryLog.create({
          data: {
            productId: newProduct.id,
            productName: newProduct.name,
            sku: newProduct.sku,
            type: 'Stock In',
            quantity: initialStock,
            remaining: initialStock,
            unitPrice: costPrice,
            supplier: vendorName || existing.categoryNote || 'Need List',
            batch: `NL-${Date.now()}`,
            reason: 'Added from Need List',
            referenceId: existing.id,
            performedBy: input.performedBy || 'Admin User',
            isDemo: scope.isDemo,
          },
        });
      }

      const updatedItem = await tx.needItem.findUniqueOrThrow({ where: { id: existing.id } });
      return {
        updatedItem,
        stockSynced: {
          productId: newProduct.id,
          productName: newProduct.name,
          sku: newProduct.sku,
          addedQty: initialStock,
          remainingStock: initialStock,
          unit: newProduct.unit,
          createdNew: true,
        },
        suggestion: {
          id: newProduct.id,
          name: newProduct.name,
          sku: newProduct.sku,
          currentStock: newProduct.currentStock,
          unit: newProduct.unit,
          categoryName: category.name,
          vendorName,
        },
      };
    });

    revalidatePath('/need-list');
    revalidatePath('/products');
    revalidatePath('/');

    return {
      success: true,
      item: serializeNeedItem(result.updatedItem),
      stockSynced: result.stockSynced,
      suggestion: result.suggestion,
    };
  } catch (error: unknown) {
    console.error('createProductFromNeedItem error:', error);
    return {
      success: false,
      error: formatNeedListError(error, 'Failed to add product from Need List'),
    };
  }
}

export async function updateNeedItem(
  id: string,
  data: {
    quantityUnit?: string;
    priority?: NeedPriorityType;
    categoryNote?: string | null;
  }
): Promise<{ success: boolean; item?: NeedItemDTO; error?: string }> {
  try {
    const needItem = getNeedItemDelegate();
    const scope = await getScopeWhere();
    const existing = await needItem.findFirst({
      where: { id, ...scope },
      select: { id: true },
    });

    if (!existing) {
      return { success: false, error: 'Need list item not found.' };
    }

    const updateData: {
      quantityUnit?: string;
      priority?: 'NORMAL' | 'URGENT';
      categoryNote?: string | null;
    } = {};

    if (data.quantityUnit !== undefined) {
      const trimmedQty = data.quantityUnit.trim();
      if (!trimmedQty) {
        return { success: false, error: 'Quantity / unit cannot be empty.' };
      }
      updateData.quantityUnit = trimmedQty;
    }

    if (data.priority !== undefined) {
      updateData.priority = data.priority === 'URGENT' ? 'URGENT' : 'NORMAL';
    }

    if (data.categoryNote !== undefined) {
      updateData.categoryNote = data.categoryNote?.trim() || null;
    }

    const updated = await needItem.update({
      where: { id },
      data: updateData,
    });

    revalidatePath('/need-list');

    return { success: true, item: serializeNeedItem(updated) };
  } catch (error: unknown) {
    console.error('updateNeedItem error:', error);
    return {
      success: false,
      error: formatNeedListError(error, 'Failed to update item'),
    };
  }
}

export async function deleteNeedItem(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const needItem = getNeedItemDelegate();
    const scope = await getScopeWhere();
    const { count } = await needItem.deleteMany({
      where: { id, ...scope },
    });

    if (count === 0) {
      return { success: false, error: 'Need list item not found.' };
    }

    revalidatePath('/need-list');

    return { success: true };
  } catch (error: unknown) {
    console.error('deleteNeedItem error:', error);
    return {
      success: false,
      error: formatNeedListError(error, 'Failed to delete item'),
    };
  }
}

export async function clearPurchasedNeedItems(): Promise<{
  success: boolean;
  deletedCount?: number;
  error?: string;
}> {
  try {
    const needItem = getNeedItemDelegate();
    const scope = await getScopeWhere();
    const { count } = await needItem.deleteMany({
      where: { ...scope, isPurchased: true },
    });

    revalidatePath('/need-list');

    return { success: true, deletedCount: count };
  } catch (error: unknown) {
    console.error('clearPurchasedNeedItems error:', error);
    return {
      success: false,
      error: formatNeedListError(error, 'Failed to clear purchased items'),
    };
  }
}
