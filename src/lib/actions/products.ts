'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getScopeWhere } from '@/lib/dataScope';
import { syncLowStockNeedItems } from '@/lib/lowStockNeedSync';
import type { PaymentSourceType } from '@/lib/paymentSourceHelpers';

function formatProduct(p: any) {
  if (!p) return null;
  return {
    ...p,
    _id: p.id,
    category: p.category ? { ...p.category, _id: p.category.id } : null,
    vendor: p.vendor ? { ...p.vendor, _id: p.vendor.id } : null,
  };
}

async function assertInScope(
  scope: { isDemo: boolean },
  ids: { productId?: string; categoryId?: string | null; vendorId?: string | null }
) {
  if (ids.productId) {
    const found = await prisma.product.findFirst({ where: { id: ids.productId, ...scope }, select: { id: true } });
    if (!found) throw new Error('Product not found');
  }
  if (ids.categoryId) {
    const found = await prisma.category.findFirst({ where: { id: ids.categoryId, ...scope }, select: { id: true } });
    if (!found) throw new Error('Category not found');
  }
  if (ids.vendorId) {
    const found = await prisma.vendor.findFirst({ where: { id: ids.vendorId, ...scope }, select: { id: true } });
    if (!found) throw new Error('Vendor not found');
  }
}

function parseTagsInput(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((t) => String(t).trim())
          .filter(Boolean)
      )
    );
  }
  if (typeof raw === 'string') {
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      )
    );
  }
  return [];
}

export async function getProducts(
  search?: string,
  categoryId?: string,
  stockStatus?: string,
  vendorId?: string,
  subCategory?: string,
  tag?: string
) {
  try {
    const scope = await getScopeWhere();
    const where: any = { ...scope };

    // Keep low-stock / out-of-stock products synced with Need List on load (deduplicated)
    await syncLowStockNeedItems(scope);

    if (search && search.trim() !== '') {
      const q = search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
        { subCategory: { contains: q, mode: 'insensitive' } },
        { tags: { has: q } },
      ];
    }

    if (categoryId && categoryId !== 'all') {
      where.categoryId = categoryId;
    }

    if (subCategory && subCategory !== 'all') {
      where.subCategory = subCategory;
    }

    if (tag && tag !== 'all') {
      where.tags = { has: tag };
    }

    if (vendorId && vendorId !== 'all') {
      where.vendorId = vendorId;
    }

    if (stockStatus && stockStatus !== 'all') {
      if (stockStatus === 'services') {
        where.isService = true;
      } else if (stockStatus === 'in-stock') {
        where.isService = false;
        where.currentStock = { gt: 5 };
      } else if (stockStatus === 'low-stock') {
        where.isService = false;
        where.currentStock = { lte: 5 };
      } else if (stockStatus === 'out-of-stock') {
        where.isService = false;
        where.currentStock = 0;
      }
    }

    const products = await prisma.product.findMany({
      where,
      include: {
        category: true,
        vendor: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return products.map(formatProduct);
  } catch (error: any) {
    console.error('getProducts error:', error);
    return [];
  }
}

export async function createProduct(data: any, userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Unauthorized: Staff role has view-only access and cannot create products.');
  }

  try {
    const scope = await getScopeWhere();
    await assertInScope(scope, { categoryId: data.category, vendorId: data.vendor || null });

    const generatedBarcode =
      data.barcode || `890${Math.floor(100000000 + Math.random() * 900000000)}`;

    const rawMinStock = data.minStock;
    const parsedMinStock =
      rawMinStock !== null && rawMinStock !== undefined && String(rawMinStock).trim() !== ''
        ? Number(rawMinStock)
        : NaN;

    const isService = Boolean(data.isService);
    const rawUnitsPerPack = Number(data.unitsPerPack);
    const unitsPerPack =
      !isNaN(rawUnitsPerPack) && rawUnitsPerPack >= 1 ? Math.floor(rawUnitsPerPack) : 1;

    const newProduct = await prisma.product.create({
      data: {
        name: data.name,
        sku: data.sku,
        barcode: generatedBarcode,
        categoryId: data.category,
        subCategory: data.subCategory?.trim() || null,
        tags: parseTagsInput(data.tags),
        currentStock: isService ? 0 : Number(data.currentStock) || 0,
        minStock: isService
          ? 0
          : Number.isNaN(parsedMinStock)
            ? 5
            : Math.max(0, Math.floor(parsedMinStock)),
        maxStock: Number(data.maxStock) || 500,
        sellingPrice: Number(data.sellingPrice) || 0,
        costPrice: isService ? Number(data.costPrice) || 0 : Number(data.costPrice) || 0,
        unit: data.unit || data.unitType || 'piece',
        unitType: data.unitType || 'piece',
        unitsPerPack,
        isService,
        rackLocation: data.rackLocation || (isService ? 'COUNTER' : 'A1-B1-S1'),
        vendorId: data.vendor || null,
        imageUrl:
          data.imageUrl ||
          'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?w=500&auto=format&fit=crop',
        description: data.description || '',
        isCustomPrinting: Boolean(data.isCustomPrinting || isService),
        isDemo: scope.isDemo,
      },
      include: {
        category: true,
        vendor: true,
      },
    });

    if (data.category) {
      await prisma.category
        .update({
          where: { id: data.category },
          data: { productCount: { increment: 1 } },
        })
        .catch(() => {});
    }

    if (newProduct.currentStock > 0) {
      await prisma.inventoryLog
        .create({
          data: {
            productId: newProduct.id,
            productName: newProduct.name,
            sku: newProduct.sku,
            type: 'Stock In',
            quantity: newProduct.currentStock,
            remaining: newProduct.currentStock,
            unitPrice: newProduct.costPrice,
            supplier: 'Initial Supplier',
            batch: `B${Date.now()}`,
            reason: 'Initial Product Intake',
            performedBy: 'Admin User',
            isDemo: scope.isDemo,
          },
        })
        .catch(() => {});
    }

    await syncLowStockNeedItems(scope, [newProduct.id]);

    revalidatePath('/products');
    revalidatePath('/need-list');
    revalidatePath('/');
    return formatProduct(newProduct);
  } catch (error: any) {
    console.error('createProduct error:', error);
    throw error;
  }
}

export async function updateProduct(id: string, data: any, userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Unauthorized: Staff role has view-only access and cannot edit products.');
  }

  try {
    const scope = await getScopeWhere();
    await assertInScope(scope, { productId: id, categoryId: data.category, vendorId: data.vendor || null });

    const rawMinStock = data.minStock;
    const parsedMinStock =
      rawMinStock !== null && rawMinStock !== undefined && String(rawMinStock).trim() !== ''
        ? Number(rawMinStock)
        : NaN;

    const isService =
      data.isService !== undefined ? Boolean(data.isService) : undefined;
    const rawUnitsPerPack =
      data.unitsPerPack !== undefined ? Number(data.unitsPerPack) : NaN;
    const unitsPerPack =
      !isNaN(rawUnitsPerPack) && rawUnitsPerPack >= 1 ? Math.floor(rawUnitsPerPack) : undefined;

    const updated = await prisma.product.update({
      where: { id },
      data: {
        name: data.name,
        sku: data.sku,
        barcode: data.barcode,
        categoryId: data.category,
        subCategory:
          data.subCategory !== undefined ? data.subCategory?.trim() || null : undefined,
        tags: data.tags !== undefined ? parseTagsInput(data.tags) : undefined,
        currentStock: isService === true ? 0 : Number(data.currentStock),
        minStock:
          isService === true
            ? 0
            : Number.isNaN(parsedMinStock)
              ? undefined
              : Math.max(0, Math.floor(parsedMinStock)),
        sellingPrice: Number(data.sellingPrice),
        costPrice: Number(data.costPrice),
        unit: data.unit,
        unitType: data.unitType !== undefined ? data.unitType || 'piece' : undefined,
        unitsPerPack,
        isService,
        rackLocation: data.rackLocation,
        vendorId: data.vendor || null,
        imageUrl: data.imageUrl || undefined,
        description: data.description,
      },
      include: {
        category: true,
        vendor: true,
      },
    });

    await syncLowStockNeedItems(scope, [updated.id]);

    revalidatePath('/products');
    revalidatePath('/need-list');
    revalidatePath('/');
    return formatProduct(updated);
  } catch (error: any) {
    console.error('updateProduct error:', error);
    throw error;
  }
}

export async function deleteProduct(id: string, userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Unauthorized: Staff role has view-only access and cannot delete products.');
  }

  try {
    const scope = await getScopeWhere();
    const product = await prisma.product.findFirst({ where: { id, ...scope } });
    if (!product) throw new Error('Product not found');

    if (product.categoryId) {
      await prisma.category
        .update({
          where: { id: product.categoryId },
          data: { productCount: { decrement: 1 } },
        })
        .catch(() => {});
    }

    await prisma.product.delete({ where: { id } });

    revalidatePath('/products');
    revalidatePath('/');
    return { success: true };
  } catch (error: any) {
    console.error('deleteProduct error:', error);
    throw error;
  }
}

export async function recordPurchase(
  productId: string,
  quantity: number,
  costPrice: number,
  supplier?: string,
  userRole?: string,
  paymentSource: PaymentSourceType = 'DRAWER_CASH',
  userEmail?: string
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Unauthorized: Staff role cannot record inventory purchases.');
  }
  const safeSource: PaymentSourceType =
    paymentSource === 'OWNER_HOME_CASH' || paymentSource === 'OWNER_BANK_UPI'
      ? paymentSource
      : 'DRAWER_CASH';

  try {
    const scope = await getScopeWhere();
    const batchCode = `B${Date.now()}`;
    const supplierName = supplier && supplier.trim() !== '' ? supplier.trim() : 'General Supplier';
    const qty = Number(quantity);
    if (isNaN(qty) || qty <= 0) {
      throw new Error('Quantity must be greater than 0');
    }

    let userId: string | null = null;
    if (userEmail) {
      const user = await prisma.user.findUnique({ where: { email: userEmail }, select: { id: true } });
      if (user) userId = user.id;
    }

    const updatedProduct = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, ...scope } });
      if (!product) throw new Error('Product not found');

      const unitCost = Number(costPrice) > 0 ? Number(costPrice) : product.costPrice;
      const purchaseTotal = Number((qty * unitCost).toFixed(2));

      const nextProduct = await tx.product.update({
        where: { id: productId },
        data: {
          currentStock: { increment: qty },
          costPrice: Number(costPrice) > 0 ? Number(costPrice) : product.costPrice,
        },
        include: {
          category: true,
          vendor: true,
        },
      });

      const invLog = await tx.inventoryLog.create({
        data: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          type: 'Stock In',
          quantity: qty,
          remaining: nextProduct.currentStock,
          unitPrice: unitCost,
          supplier: supplierName,
          batch: batchCode,
          reason: 'Purchase Intake',
          paymentSource: safeSource,
          performedBy: userRole || 'Admin User',
          isDemo: scope.isDemo,
        },
      });

      // Mirror purchase payout into Expense so EOD drawer math & Owner Capital tracking stay single-source-of-truth:
      // DRAWER_CASH deducts from Galla; OWNER_HOME_CASH / OWNER_BANK_UPI track under Owner Capital (never touching drawer).
      if (purchaseTotal > 0) {
        await tx.expense.create({
          data: {
            amount: purchaseTotal,
            reason: `Purchase: ${product.name} × ${qty} (${supplierName}) [Ref:${invLog.batch}]`,
            paymentSource: safeSource,
            userId,
            isDemo: scope.isDemo,
          },
        });
      }

      return nextProduct;
    });

    await syncLowStockNeedItems(scope, [updatedProduct.id]);

    revalidatePath('/products');
    revalidatePath('/daily-sales');
    revalidatePath('/need-list');
    revalidatePath('/');
    return formatProduct(updatedProduct);
  } catch (error: any) {
    console.error('recordPurchase error:', error);
    throw error;
  }
}

export async function getProductPurchaseHistory(productId: string, sku?: string) {
  try {
    const scope = await getScopeWhere();
    const logs = await prisma.inventoryLog.findMany({
      where: {
        ...scope,
        type: 'Stock In',
        OR: [
          { productId: productId },
          { sku: sku || productId },
        ],
      },
      orderBy: { timestamp: 'desc' },
    });

    return logs.map((l) => ({
      ...l,
      _id: l.id,
      product: l.productId,
    }));
  } catch (error: any) {
    console.error('getProductPurchaseHistory error:', error);
    return [];
  }
}

export async function getProductPriceHistory(productId: string, sku?: string) {
  try {
    const scope = await getScopeWhere();
    const product = await prisma.product.findFirst({ where: { id: productId, ...scope } });
    const purchases = await prisma.inventoryLog.findMany({
      where: {
        ...scope,
        type: 'Stock In',
        OR: [
          { productId: productId },
          { sku: sku || productId },
        ],
      },
      orderBy: { timestamp: 'desc' },
    });

    const priceList: any[] = [];
    if (product) {
      priceList.push({
        id: 'sale-current',
        date: new Date().toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }),
        price: Number(product.sellingPrice) || 0,
        type: 'Sale Price',
      });
    }

    for (const pur of purchases) {
      priceList.push({
        id: pur.id,
        date: new Date(pur.timestamp).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }),
        price: Number(pur.unitPrice) || Number(product?.costPrice) || 0,
        type: 'Purchase Price',
      });
    }

    return priceList;
  } catch (error: any) {
    console.error('getProductPriceHistory error:', error);
    return [];
  }
}
