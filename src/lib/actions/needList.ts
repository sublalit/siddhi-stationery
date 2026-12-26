'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getScopeWhere } from '@/lib/dataScope';
import type { NeedItemDTO, NeedPriorityType } from '@/lib/exportNeedList';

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
  productId: string | null;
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
    productId: item.productId,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export async function getNeedListData(): Promise<{
  success: boolean;
  items: NeedItemDTO[];
  suggestions: InventorySuggestionItem[];
  error?: string;
}> {
  try {
    const needItem = getNeedItemDelegate();
    const scope = await getScopeWhere();

    const [rawItems, rawProducts] = await Promise.all([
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

    return { success: true, items: sortedItems, suggestions };
  } catch (error: unknown) {
    console.error('getNeedListData error:', error);
    return {
      success: false,
      items: [],
      suggestions: [],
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
  isPurchased: boolean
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

    const updated = await needItem.update({
      where: { id },
      data: { isPurchased: Boolean(isPurchased) },
    });

    revalidatePath('/need-list');

    return { success: true, item: serializeNeedItem(updated) };
  } catch (error: unknown) {
    console.error('toggleNeedItemPurchased error:', error);
    return {
      success: false,
      error: formatNeedListError(error, 'Failed to update item status'),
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
