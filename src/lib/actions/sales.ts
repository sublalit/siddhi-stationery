'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getScopeWhere } from '@/lib/dataScope';
import { syncLowStockNeedItems } from '@/lib/lowStockNeedSync';
import { resolveTransactionSplit } from '@/lib/udharHelpers';
import { isOwnerFundedSource, type PaymentSourceType } from '@/lib/paymentSourceHelpers';

export type PaymentModeType = 'CASH' | 'UPI';
export type TransactionPaymentModeType = 'CASH' | 'UPI' | 'SPLIT';
export type SalePaymentStatusType =
  | 'PAID'
  | 'PARTIAL'
  | 'CREDIT'
  | 'SETTLED'
  | 'ADVANCE_OPEN'
  | 'ADVANCE_SETTLED';
export type UdharFilterType = 'ALL' | 'PENDING' | 'PARTIAL' | 'SETTLED' | 'ADVANCE';

export interface QuickSaleProductOption {
  id: string;
  name: string;
  sku: string;
  barcode?: string | null;
  sellingPrice: number;
  currentStock: number;
  minStock: number;
  unit: string;
  unitType?: string;
  unitsPerPack?: number;
  isService?: boolean;
  categoryId?: string;
  categoryName?: string | null;
  subCategory?: string | null;
  tags?: string[];
}

export interface QuickSaleCartItemInput {
  productId: string;
  quantity: number;
}

export interface CreateQuickTransactionInput {
  amount: number; // Total sale bill amount (e.g. ₹200) or Advance deposit amount
  paymentMode: TransactionPaymentModeType;
  cashAmount?: number; // Required when paymentMode === 'SPLIT'
  upiAmount?: number; // Required when paymentMode === 'SPLIT'
  note?: string;
  isAdvance?: boolean; // True when recording a Customer Advance / Deposit (no stock deducted yet)
  isPartialPayment?: boolean;
  receivedAmount?: number; // Amount actually received now (e.g. ₹120); defaults to full amount
  customerName?: string; // Required when pending balance > 0 or isAdvance === true
  customerPhone?: string; // Optional 10-digit Indian mobile number
  items?: QuickSaleCartItemInput[]; // Multi-product cart items (all decremented atomically)
  productId?: string | null; // Backwards-compatible single-product link
  quantity?: number; // Quantity sold when using legacy single-product fields
  performedBy?: string; // Operator label for InventoryLog
}

export interface AdjustAdvanceOrderInput {
  advanceTransactionId: string;
  finalBillAmount: number;
  paymentMode: TransactionPaymentModeType; // CASH | UPI | SPLIT for collection; CASH | UPI for refund
  cashAmount?: number;
  upiAmount?: number;
  note?: string;
  items?: QuickSaleCartItemInput[];
  performedBy?: string;
}

/**
 * Fetch lightweight product list for the optional Quick Sale searchable dropdown
 * Accessible to STAFF, MANAGER, and ADMIN
 */
export async function getQuickSaleProducts(): Promise<{
  success: boolean;
  products: QuickSaleProductOption[];
}> {
  try {
    const scope = await getScopeWhere();
    const products = await prisma.product.findMany({
      where: scope,
      select: {
        id: true,
        name: true,
        sku: true,
        barcode: true,
        sellingPrice: true,
        currentStock: true,
        minStock: true,
        unit: true,
        unitType: true,
        unitsPerPack: true,
        isService: true,
        categoryId: true,
        subCategory: true,
        tags: true,
        category: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });
    return {
      success: true,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        sellingPrice: p.sellingPrice,
        currentStock: p.currentStock,
        minStock: p.minStock,
        unit: p.unit,
        unitType: p.unitType,
        unitsPerPack: p.unitsPerPack,
        isService: p.isService,
        categoryId: p.categoryId,
        categoryName: p.category?.name ?? null,
        subCategory: p.subCategory,
        tags: p.tags,
      })),
    };
  } catch (error) {
    console.error('getQuickSaleProducts error:', error);
    return { success: false, products: [] };
  }
}

export interface SettleUdharInput {
  transactionId: string;
  amount: number;
  paymentMode: PaymentModeType;
  note?: string;
}

export interface CloseDayEndInput {
  totalCash: number;
  totalUPI: number;
  openingBalance?: number;
  totalExpenses?: number;
  totalOwnerFunds?: number;
  netExpectedCash?: number;
  totalReceivables?: number;
  isManualEntry?: boolean;
  closedByRole?: string;
  date?: string | Date;
}

function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

export interface RecordExpenseInput {
  amount: number;
  reason: string;
  paymentSource?: PaymentSourceType;
  userEmail?: string;
}

/**
 * Phase 2: Save Quick Sale transaction instantly
 * Accessible to STAFF, MANAGER, and ADMIN
 */
export async function createQuickTransaction(data: CreateQuickTransactionInput) {
  try {
    const rawTotal = Number(data.amount);
    if (isNaN(rawTotal) || rawTotal <= 0) {
      return { success: false, error: 'Total sale amount must be greater than 0' };
    }

    if (
      data.paymentMode !== 'CASH' &&
      data.paymentMode !== 'UPI' &&
      data.paymentMode !== 'SPLIT'
    ) {
      return { success: false, error: 'Payment mode must be CASH, UPI, or SPLIT' };
    }

    const totalAmount = roundMoney(rawTotal);
    const isAdvance = Boolean(data.isAdvance);
    const hasCustomReceived =
      !isAdvance && (Boolean(data.isPartialPayment) || data.receivedAmount !== undefined);

    let receivedAmount = totalAmount;
    if (hasCustomReceived) {
      const parsedReceived = Number(data.receivedAmount);
      if (isNaN(parsedReceived) || parsedReceived < 0) {
        return {
          success: false,
          error: 'Amount received now must be ₹0 or greater',
        };
      }
      receivedAmount = roundMoney(parsedReceived);
      if (receivedAmount > totalAmount) {
        return {
          success: false,
          error: 'Amount received now cannot exceed the total sale amount',
        };
      }
    }

    let cashAmount = 0;
    let upiAmount = 0;
    if (data.paymentMode === 'SPLIT') {
      if (receivedAmount <= 0) {
        return {
          success: false,
          error: 'Split payment requires an amount received greater than ₹0.',
        };
      }
      const parsedCash = Number(data.cashAmount);
      const parsedUpi = Number(data.upiAmount);
      if (isNaN(parsedCash) || isNaN(parsedUpi) || parsedCash < 0 || parsedUpi < 0) {
        return {
          success: false,
          error: 'Cash and UPI amounts must be valid non-negative numbers.',
        };
      }
      if (parsedCash <= 0 || parsedUpi <= 0) {
        return {
          success: false,
          error: 'Both Cash and UPI amounts must be greater than ₹0 for a split payment.',
        };
      }
      if (Math.abs(parsedCash + parsedUpi - receivedAmount) > 0.01) {
        return {
          success: false,
          error: `Cash (₹${roundMoney(parsedCash).toFixed(2)}) + UPI (₹${roundMoney(parsedUpi).toFixed(2)}) must equal ₹${receivedAmount.toFixed(2)}.`,
        };
      }
      cashAmount = roundMoney(parsedCash);
      upiAmount = roundMoney(receivedAmount - cashAmount);
    } else if (data.paymentMode === 'CASH') {
      cashAmount = receivedAmount;
      upiAmount = 0;
    } else {
      cashAmount = 0;
      upiAmount = receivedAmount;
    }

    const pendingAmount = roundMoney(Math.max(0, totalAmount - receivedAmount));
    const trimmedCustomer = data.customerName?.trim() || '';
    const rawPhone = data.customerPhone?.trim() || '';
    const normalizedPhone = rawPhone.replace(/\D/g, '');
    const trimmedNote = data.note?.trim() || '';

    if (rawPhone && (normalizedPhone.length !== 10 || rawPhone !== normalizedPhone)) {
      return {
        success: false,
        error: 'Customer mobile must be a valid 10-digit number (digits only).',
      };
    }

    if (isAdvance && !trimmedCustomer) {
      return {
        success: false,
        error: 'Customer name is required when recording an advance / deposit.',
      };
    }

    if (pendingAmount > 0 && !trimmedCustomer) {
      return {
        success: false,
        error: 'Customer name is required for partial / credit (udhar) sales.',
      };
    }

    const paymentStatus: SalePaymentStatusType = isAdvance
      ? 'ADVANCE_OPEN'
      : pendingAmount <= 0
        ? 'PAID'
        : receivedAmount <= 0
          ? 'CREDIT'
          : 'PARTIAL';

    // Never deduct product stock when recording an advance deposit; stock is deducted on delivery adjustment.
    const rawItems: QuickSaleCartItemInput[] = isAdvance
      ? []
      : data.items && data.items.length > 0
        ? data.items
        : data.productId?.trim()
          ? [{ productId: data.productId.trim(), quantity: Number(data.quantity ?? 1) }]
          : [];

    // Merge duplicate productId rows by summing quantity
    const mergedMap = new Map<string, number>();
    for (const item of rawItems) {
      const pid = item.productId?.trim();
      const qty = Number(item.quantity);
      if (!pid) continue;
      if (!Number.isInteger(qty) || qty < 1) {
        return {
          success: false,
          error: 'Each product quantity must be a whole number of at least 1.',
        };
      }
      mergedMap.set(pid, (mergedMap.get(pid) ?? 0) + qty);
    }

    const cartEntries = Array.from(mergedMap.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));

    const scope = await getScopeWhere();

    if (cartEntries.length === 0) {
      const transaction = await prisma.transaction.create({
        data: {
          // `amount` strictly stores cash/UPI RECEIVED NOW so EOD drawer math only counts collected money.
          amount: receivedAmount,
          totalAmount,
          pendingAmount,
          customerName: trimmedCustomer || null,
          customerPhone: normalizedPhone || null,
          paymentStatus,
          isDemo: scope.isDemo,
          paymentMode: data.paymentMode,
          cashAmount,
          upiAmount,
          note: trimmedNote || null,
        },
        include: {
          settlements: {
            orderBy: { settledAt: 'desc' },
          },
        },
      });

      revalidatePath('/quick-sale');
      revalidatePath('/daily-sales');
      revalidatePath('/');

      return { success: true, transaction, stockInfo: null, stockUpdates: [] };
    }

    // Multi-product Quick Sale: atomically decrement EVERY item's stock in one transaction
    const { transaction, stockUpdates } = await prisma.$transaction(async (tx) => {
      const productIds = cartEntries.map((c) => c.productId);
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, ...scope },
        select: {
          id: true,
          name: true,
          sku: true,
          sellingPrice: true,
          currentStock: true,
          minStock: true,
          unit: true,
          isService: true,
        },
      });
      const productById = new Map(products.map((p) => [p.id, p]));

      const prepared: Array<{
        product: (typeof products)[number];
        quantity: number;
        remainingStock: number;
      }> = [];

      for (const entry of cartEntries) {
        const product = productById.get(entry.productId);
        if (!product) {
          throw new Error('One of the selected products was not found.');
        }

        // Service items (isService === true) never decrement stock or fail on stock count
        if (product.isService) {
          prepared.push({
            product,
            quantity: entry.quantity,
            remainingStock: product.currentStock,
          });
          continue;
        }

        const decremented = await tx.product.updateMany({
          where: {
            id: product.id,
            ...scope,
            currentStock: { gte: entry.quantity },
          },
          data: {
            currentStock: { decrement: entry.quantity },
          },
        });

        if (decremented.count === 0) {
          throw new Error(
            `Insufficient stock for ${product.name} (${product.currentStock} ${product.unit} available, ${entry.quantity} requested).`
          );
        }

        prepared.push({
          product,
          quantity: entry.quantity,
          remainingStock: product.currentStock - entry.quantity,
        });
      }

      const defaultNote =
        prepared.length === 1
          ? `${prepared[0].product.name} (${prepared[0].product.sku}) × ${prepared[0].quantity}`
          : prepared
              .map((p) => `${p.product.name} × ${p.quantity}`)
              .join(', ')
              .slice(0, 240);

      const single = prepared.length === 1 ? prepared[0] : null;

      const createdTx = await tx.transaction.create({
        data: {
          amount: receivedAmount,
          totalAmount,
          pendingAmount,
          customerName: trimmedCustomer || null,
          customerPhone: normalizedPhone || null,
          paymentStatus,
          isDemo: scope.isDemo,
          paymentMode: data.paymentMode,
          cashAmount,
          upiAmount,
          note: trimmedNote || defaultNote,
          // Keep legacy single-product fields populated when exactly 1 item is sold
          productId: single ? single.product.id : null,
          quantitySold: single ? single.quantity : null,
          items: {
            create: prepared.map((p) => ({
              productId: p.product.id,
              productName: p.product.name,
              sku: p.product.sku,
              quantity: p.quantity,
              unitPrice: Number(p.product.sellingPrice) || 0,
              isDemo: scope.isDemo,
            })),
          },
        },
        include: {
          items: true,
          settlements: {
            orderBy: { settledAt: 'desc' },
          },
        },
      });

      const physicalPrepared = prepared.filter((p) => !p.product.isService);
      if (physicalPrepared.length > 0) {
        const reasonLabel = pendingAmount > 0 ? 'Quick Sale (Partial / Udhar)' : 'Quick Sale';
        await tx.inventoryLog.createMany({
          data: physicalPrepared.map((p) => ({
            productId: p.product.id,
            productName: p.product.name,
            sku: p.product.sku,
            type: 'Stock Out',
            quantity: p.quantity,
            remaining: p.remainingStock,
            unitPrice: roundMoney(
              prepared.length === 1
                ? totalAmount / p.quantity
                : Number(p.product.sellingPrice) || 0
            ),
            reason: reasonLabel,
            referenceId: createdTx.id,
            performedBy: data.performedBy || 'Counter Staff',
            isDemo: scope.isDemo,
          })),
        });
      }

      const updates = physicalPrepared.map((p) => ({
        productId: p.product.id,
        productName: p.product.name,
        sku: p.product.sku,
        quantitySold: p.quantity,
        remainingStock: p.remainingStock,
        minStock: p.product.minStock,
        unit: p.product.unit,
        isLowStock: p.product.minStock > 0 && p.remainingStock <= p.product.minStock,
      }));

      return { transaction: createdTx, stockUpdates: updates };
    });

    await syncLowStockNeedItems(
      scope,
      stockUpdates.map((u) => u.productId)
    );

    revalidatePath('/quick-sale');
    revalidatePath('/daily-sales');
    revalidatePath('/products');
    revalidatePath('/need-list');
    revalidatePath('/');

    return {
      success: true,
      transaction,
      stockInfo: stockUpdates[0] ?? null,
      stockUpdates,
    };
  } catch (error: any) {
    console.error('createQuickTransaction error:', error);
    return { success: false, error: error.message || 'Failed to record transaction' };
  }
}

/**
 * Adjust / Complete an open Customer Advance / Deposit on delivery.
 * Keeps the original advance row's cash/UPI/amount/createdAt immutable so past day-end ledgers
 * never change; records ONLY the net delta (finalBill - advance) on today's date so revenue
 * and Cash/UPI drawer totals are never double-counted. Deducts optional product stock atomically.
 */
export async function adjustAdvanceOrder(input: AdjustAdvanceOrderInput) {
  try {
    const rawFinalBill = Number(input.finalBillAmount);
    if (isNaN(rawFinalBill) || rawFinalBill < 0) {
      return { success: false, error: 'Final bill amount must be ₹0 or greater.' };
    }
    const finalBillAmount = roundMoney(rawFinalBill);

    if (
      input.paymentMode !== 'CASH' &&
      input.paymentMode !== 'UPI' &&
      input.paymentMode !== 'SPLIT'
    ) {
      return { success: false, error: 'Payment mode must be CASH, UPI, or SPLIT.' };
    }

    // Merge duplicate cart items if any products were selected for stock deduction on delivery
    const mergedMap = new Map<string, number>();
    for (const item of input.items ?? []) {
      const pid = item.productId?.trim();
      const qty = Number(item.quantity);
      if (!pid) continue;
      if (!Number.isInteger(qty) || qty < 1) {
        return {
          success: false,
          error: 'Each product quantity must be a whole number of at least 1.',
        };
      }
      mergedMap.set(pid, (mergedMap.get(pid) ?? 0) + qty);
    }
    const cartEntries = Array.from(mergedMap.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));

    const scope = await getScopeWhere();

    const { updatedAdvance, adjustmentTx, delta, stockUpdates } = await prisma.$transaction(
      async (tx) => {
        const original = await tx.transaction.findFirst({
          where: { id: input.advanceTransactionId, ...scope },
        });

        if (!original) {
          throw new Error('Advance deposit record not found.');
        }
        if (original.isVoid) {
          throw new Error('Cannot adjust a voided advance deposit.');
        }
        if (original.paymentStatus !== 'ADVANCE_OPEN') {
          throw new Error('This advance deposit has already been settled/completed.');
        }

        const advanceAmount = roundMoney(Number(original.amount) || 0);
        const netDelta = roundMoney(finalBillAmount - advanceAmount);

        // Validate payment mode & split for the net delta ONLY
        let deltaMode: TransactionPaymentModeType = input.paymentMode;
        let deltaCash = 0;
        let deltaUpi = 0;

        if (netDelta > 0) {
          if (input.paymentMode === 'SPLIT') {
            const parsedCash = Number(input.cashAmount);
            const parsedUpi = Number(input.upiAmount);
            if (isNaN(parsedCash) || isNaN(parsedUpi) || parsedCash < 0 || parsedUpi < 0) {
              throw new Error('Cash and UPI amounts must be valid non-negative numbers.');
            }
            if (parsedCash <= 0 || parsedUpi <= 0) {
              throw new Error(
                'Both Cash and UPI amounts must be greater than ₹0 for a split payment.'
              );
            }
            if (Math.abs(parsedCash + parsedUpi - netDelta) > 0.01) {
              throw new Error(
                `Cash (₹${roundMoney(parsedCash).toFixed(2)}) + UPI (₹${roundMoney(parsedUpi).toFixed(2)}) must equal ₹${netDelta.toFixed(2)}.`
              );
            }
            deltaCash = roundMoney(parsedCash);
            deltaUpi = roundMoney(netDelta - deltaCash);
          } else if (input.paymentMode === 'CASH') {
            deltaCash = netDelta;
            deltaUpi = 0;
          } else {
            deltaCash = 0;
            deltaUpi = netDelta;
          }
        } else if (netDelta < 0) {
          if (input.paymentMode === 'SPLIT') {
            throw new Error('Refunds must be paid via either Cash or UPI.');
          }
          const refundAmt = Math.abs(netDelta);
          deltaMode = input.paymentMode;
          deltaCash = input.paymentMode === 'CASH' ? -refundAmt : 0;
          deltaUpi = input.paymentMode === 'UPI' ? -refundAmt : 0;
        } else {
          deltaMode = 'CASH';
          deltaCash = 0;
          deltaUpi = 0;
        }

        // Atomic status lock prevents double-settlement on duplicate clicks
        const lockRes = await tx.transaction.updateMany({
          where: {
            id: original.id,
            ...scope,
            isVoid: false,
            paymentStatus: 'ADVANCE_OPEN',
          },
          data: {
            paymentStatus: 'ADVANCE_SETTLED',
            totalAmount: finalBillAmount,
          },
        });

        if (lockRes.count === 0) {
          throw new Error('This advance deposit has already been settled or voided.');
        }

        const refreshedOriginal = await tx.transaction.findUnique({
          where: { id: original.id },
        });

        // Deduct optional products atomically on delivery
        const prepared: Array<{
          id: string;
          name: string;
          sku: string;
          sellingPrice: number;
          minStock: number;
          unit: string;
          quantity: number;
          remainingStock: number;
        }> = [];

        if (cartEntries.length > 0) {
          const products = await tx.product.findMany({
            where: { id: { in: cartEntries.map((c) => c.productId) }, ...scope },
            select: {
              id: true,
              name: true,
              sku: true,
              sellingPrice: true,
              currentStock: true,
              minStock: true,
              unit: true,
              isService: true,
            },
          });
          const productById = new Map(products.map((p) => [p.id, p]));

          for (const entry of cartEntries) {
            const product = productById.get(entry.productId);
            if (!product) {
              throw new Error('One of the selected products was not found.');
            }
            if (product.isService) continue;
            const dec = await tx.product.updateMany({
              where: {
                id: product.id,
                ...scope,
                currentStock: { gte: entry.quantity },
              },
              data: { currentStock: { decrement: entry.quantity } },
            });
            if (dec.count === 0) {
              throw new Error(
                `Insufficient stock for ${product.name} (${product.currentStock} ${product.unit} available, ${entry.quantity} requested).`
              );
            }
            prepared.push({
              id: product.id,
              name: product.name,
              sku: product.sku,
              sellingPrice: Number(product.sellingPrice) || 0,
              minStock: product.minStock,
              unit: product.unit,
              quantity: entry.quantity,
              remainingStock: product.currentStock - entry.quantity,
            });
          }
        }

        let createdAdjustment = null;
        if (netDelta !== 0 || prepared.length > 0) {
          const baseLabel = input.note?.trim() || original.note?.trim() || 'Order Delivered';
          const prefix =
            netDelta > 0
              ? 'Advance Adjusted'
              : netDelta < 0
                ? 'Advance Refund'
                : 'Advance Completed';
          const summaryNote = `${prefix}: ${baseLabel} (Bill ₹${finalBillAmount.toFixed(0)} − Adv ₹${advanceAmount.toFixed(0)})`;
          const single = prepared.length === 1 ? prepared[0] : null;

          createdAdjustment = await tx.transaction.create({
            data: {
              amount: netDelta,
              totalAmount: finalBillAmount,
              pendingAmount: 0,
              customerName: original.customerName,
              customerPhone: original.customerPhone,
              paymentStatus: 'ADVANCE_SETTLED',
              paymentMode: deltaMode,
              cashAmount: deltaCash,
              upiAmount: deltaUpi,
              advanceRefId: original.id,
              note: summaryNote.slice(0, 240),
              isDemo: scope.isDemo,
              productId: single ? single.id : null,
              quantitySold: single ? single.quantity : null,
              ...(prepared.length > 0
                ? {
                    items: {
                      create: prepared.map((p) => ({
                        productId: p.id,
                        productName: p.name,
                        sku: p.sku,
                        quantity: p.quantity,
                        unitPrice: p.sellingPrice,
                        isDemo: scope.isDemo,
                      })),
                    },
                  }
                : {}),
            },
            include: {
              items: true,
              settlements: {
                orderBy: { settledAt: 'desc' },
              },
            },
          });

          if (prepared.length > 0) {
            await tx.inventoryLog.createMany({
              data: prepared.map((p) => ({
                productId: p.id,
                productName: p.name,
                sku: p.sku,
                type: 'Stock Out',
                quantity: p.quantity,
                remaining: p.remainingStock,
                unitPrice: p.sellingPrice,
                reason: 'Advance Order Completed',
                referenceId: createdAdjustment!.id,
                performedBy: input.performedBy || 'Counter Staff',
                isDemo: scope.isDemo,
              })),
            });
          }
        }

        const updates = prepared.map((p) => ({
          productId: p.id,
          productName: p.name,
          sku: p.sku,
          quantitySold: p.quantity,
          remainingStock: p.remainingStock,
          minStock: p.minStock,
          unit: p.unit,
          isLowStock: p.minStock > 0 && p.remainingStock <= p.minStock,
        }));

        return {
          updatedAdvance: refreshedOriginal,
          adjustmentTx: createdAdjustment,
          delta: netDelta,
          stockUpdates: updates,
        };
      }
    );

    if (stockUpdates.length > 0) {
      await syncLowStockNeedItems(
        scope,
        stockUpdates.map((u) => u.productId)
      );
    }

    revalidatePath('/quick-sale');
    revalidatePath('/daily-sales');
    revalidatePath('/products');
    revalidatePath('/need-list');
    revalidatePath('/');

    return {
      success: true,
      updatedAdvance,
      transaction: adjustmentTx,
      delta,
      stockUpdates,
    };
  } catch (error: unknown) {
    console.error('adjustAdvanceOrder error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to adjust advance order.',
    };
  }
}

/**
 * Void a Quick Sale transaction (Soft Delete)
 * Marks isVoid = true so it remains visible for auditing,
 * but its amount is deducted / excluded from the daily total.
 */
export async function voidSale(id: string, userRole?: string) {
  try {
    const scope = await getScopeWhere();

    const { voidedTx, restoredItems } = await prisma.$transaction(async (tx) => {
      // Re-read settlements, advance link & cart items inside the transaction to close any race window
      const current = await tx.transaction.findFirst({
        where: { id, ...scope },
        select: {
          id: true,
          productId: true,
          quantitySold: true,
          isVoid: true,
          paymentStatus: true,
          advanceRefId: true,
          items: {
            select: {
              productId: true,
              quantity: true,
            },
          },
          _count: { select: { settlements: true } },
        },
      });

      if (!current) {
        throw new Error('Transaction not found');
      }
      if (current.isVoid) {
        throw new Error('Transaction is already voided');
      }
      if (current._count.settlements > 0) {
        throw new Error(
          'Cannot void a sale that already has Udhar settlement recoveries recorded.'
        );
      }
      if (current.paymentStatus === 'ADVANCE_SETTLED' && !current.advanceRefId) {
        const linkedAdjustment = await tx.transaction.findFirst({
          where: { ...scope, advanceRefId: current.id, isVoid: false },
          select: { id: true },
        });
        if (linkedAdjustment) {
          throw new Error(
            'Cannot void an advance deposit that has already been completed. Void the adjustment entry first.'
          );
        }
      }

      // Atomic conditional UPDATE prevents duplicate clicks/requests from restoring stock twice
      const markResult = await tx.transaction.updateMany({
        where: { id, ...scope, isVoid: false },
        data: { isVoid: true },
      });

      if (markResult.count === 0) {
        throw new Error('Transaction is already voided');
      }

      // If voiding an advance completion/refund adjustment row, reopen the original advance deposit
      if (current.advanceRefId) {
        const origAdvance = await tx.transaction.findFirst({
          where: { id: current.advanceRefId, ...scope },
          select: { id: true, amount: true, isVoid: true },
        });
        if (origAdvance && !origAdvance.isVoid) {
          await tx.transaction.update({
            where: { id: origAdvance.id },
            data: {
              paymentStatus: 'ADVANCE_OPEN',
              totalAmount: origAdvance.amount,
            },
          });
        }
      }

      const updatedTx = await tx.transaction.findUnique({
        where: { id },
      });

      const itemsToRestore: Array<{ productId: string; quantity: number }> = [];
      if (current.items.length > 0) {
        for (const item of current.items) {
          if (item.productId && item.quantity > 0) {
            itemsToRestore.push({ productId: item.productId, quantity: item.quantity });
          }
        }
      } else if (current.productId) {
        const qtyToRestore = current.quantitySold ?? 1;
        if (qtyToRestore > 0) {
          itemsToRestore.push({ productId: current.productId, quantity: qtyToRestore });
        }
      }

      const restored: Array<{
        productId: string;
        productName: string;
        sku: string;
        quantityRestored: number;
        remainingStock: number;
      }> = [];

      for (const entry of itemsToRestore) {
        const product = await tx.product.findFirst({
          where: { id: entry.productId, ...scope },
          select: { id: true, name: true, sku: true, isService: true },
        });
        if (!product || product.isService) continue;

        const updatedProduct = await tx.product.update({
          where: { id: product.id },
          data: { currentStock: { increment: entry.quantity } },
          select: { currentStock: true },
        });
        await tx.inventoryLog.create({
          data: {
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            type: 'Stock In',
            quantity: entry.quantity,
            remaining: updatedProduct.currentStock,
            reason: 'Quick Sale Voided (Stock Restored)',
            referenceId: current.id,
            performedBy: userRole || 'Counter Staff',
            isDemo: scope.isDemo,
          },
        });
        restored.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantityRestored: entry.quantity,
          remainingStock: updatedProduct.currentStock,
        });
      }

      return { voidedTx: updatedTx, restoredItems: restored };
    });

    if (restoredItems.length > 0) {
      await syncLowStockNeedItems(
        scope,
        restoredItems.map((r) => r.productId)
      );
    }

    revalidatePath('/quick-sale');
    revalidatePath('/daily-sales');
    revalidatePath('/products');
    revalidatePath('/need-list');
    revalidatePath('/');

    return {
      success: true,
      transaction: voidedTx,
      restoredStock: restoredItems[0] ?? null,
      restoredItems,
    };
  } catch (error: any) {
    console.error('voidSale error:', error);
    return { success: false, error: error.message || 'Failed to void transaction' };
  }
}

/**
 * Alias for voidSale
 */
export async function deleteQuickTransaction(id: string, userRole?: string) {
  return voidSale(id, userRole);
}

/**
 * Toggle Payment Mode (CASH <-> UPI) for an active Quick Sale transaction
 */
export async function togglePaymentMode(id: string, userRole?: string) {
  try {
    const scope = await getScopeWhere();
    const existing = await prisma.transaction.findFirst({
      where: { id, ...scope },
    });

    if (!existing) {
      return { success: false, error: 'Transaction not found' };
    }

    if (existing.isVoid) {
      return { success: false, error: 'Cannot change payment mode of a voided transaction' };
    }

    if (existing.amount === 0) {
      return {
        success: false,
        error: 'Cannot change payment mode when ₹0 was collected.',
      };
    }

    if (existing.amount < 0) {
      return {
        success: false,
        error: 'Cannot change payment mode of an advance refund entry.',
      };
    }

    if (existing.paymentMode === 'SPLIT') {
      return {
        success: false,
        error: 'Split payment transactions cannot be switched between Cash and UPI.',
      };
    }

    const nextMode: PaymentModeType = existing.paymentMode === 'CASH' ? 'UPI' : 'CASH';

    const updated = await prisma.transaction.update({
      where: { id },
      data: {
        paymentMode: nextMode,
        cashAmount: nextMode === 'CASH' ? existing.amount : 0,
        upiAmount: nextMode === 'UPI' ? existing.amount : 0,
      },
    });

    revalidatePath('/quick-sale');
    revalidatePath('/daily-sales');
    revalidatePath('/');

    return {
      success: true,
      transaction: updated,
      previousMode: existing.paymentMode,
      nextMode,
    };
  } catch (error: any) {
    console.error('togglePaymentMode error:', error);
    return { success: false, error: error.message || 'Failed to switch payment mode' };
  }
}


const DEFAULT_NOTE_PRESETS = [
  'Photocopy / Xerox',
  'Printout',
  'Notebooks',
  'Pens / Stationery',
  'Binding',
];

export interface QuickNotePresetItem {
  id: string;
  text: string;
  order: number;
}

/**
 * Fetch all quick note presets. If none exist in DB, seeds the initial defaults.
 */
export async function getQuickNotePresets(): Promise<{
  success: boolean;
  presets: QuickNotePresetItem[];
  error?: string;
}> {
  try {
    const scope = await getScopeWhere();
    let presets = await prisma.quickNotePreset.findMany({
      where: scope,
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });

    if (presets.length === 0) {
      // Seed default presets
      await prisma.quickNotePreset.createMany({
        data: DEFAULT_NOTE_PRESETS.map((text, idx) => ({
          text,
          order: idx,
          isDemo: scope.isDemo,
        })),
        skipDuplicates: true,
      });

      presets = await prisma.quickNotePreset.findMany({
        where: scope,
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      });
    }

    return {
      success: true,
      presets: presets.map((p) => ({ id: p.id, text: p.text, order: p.order })),
    };
  } catch (error: any) {
    console.error('getQuickNotePresets error:', error);
    return {
      success: false,
      error: error.message || 'Failed to fetch quick note presets',
      presets: DEFAULT_NOTE_PRESETS.map((text, idx) => ({
        id: `default-${idx}`,
        text,
        order: idx,
      })),
    };
  }
}

/**
 * Create a new quick note preset
 */
export async function createQuickNotePreset(text: string): Promise<{
  success: boolean;
  preset?: QuickNotePresetItem;
  alreadyExisted?: boolean;
  error?: string;
}> {
  try {
    const trimmed = text?.trim();
    if (!trimmed) {
      return { success: false, error: 'Preset text cannot be empty' };
    }

    if (trimmed.length > 60) {
      return { success: false, error: 'Preset text must be 60 characters or less' };
    }

    // Check for existing case-insensitively
    const scope = await getScopeWhere();
    const existing = await prisma.quickNotePreset.findFirst({
      where: {
        ...scope,
        text: {
          equals: trimmed,
          mode: 'insensitive',
        },
      },
    });

    if (existing) {
      return {
        success: true,
        preset: { id: existing.id, text: existing.text, order: existing.order },
        alreadyExisted: true,
      };
    }

    const count = await prisma.quickNotePreset.count({ where: scope });
    const preset = await prisma.quickNotePreset.create({
      data: {
        text: trimmed,
        order: count,
        isDemo: scope.isDemo,
      },
    });

    revalidatePath('/quick-sale');
    revalidatePath('/');

    return {
      success: true,
      preset: { id: preset.id, text: preset.text, order: preset.order },
      alreadyExisted: false,
    };
  } catch (error: any) {
    console.error('createQuickNotePreset error:', error);
    return { success: false, error: error.message || 'Failed to create preset' };
  }
}

/**
 * Delete a quick note preset
 */
export async function deleteQuickNotePreset(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const scope = await getScopeWhere();
    const { count } = await prisma.quickNotePreset.deleteMany({
      where: { id, ...scope },
    });
    if (count === 0) {
      return { success: false, error: 'Preset not found' };
    }

    revalidatePath('/quick-sale');
    revalidatePath('/');

    return { success: true };
  } catch (error: any) {
    console.error('deleteQuickNotePreset error:', error);
    return { success: false, error: error.message || 'Failed to delete preset' };
  }
}


/**
 * Record Daily Petty Cash Expense
 * RBAC Guard: Strictly ensures only ADMIN and MANAGER can add expenses.
 */
export async function recordExpense(data: RecordExpenseInput, userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot record expenses.');
  }

  try {
    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) {
      return { success: false, error: 'Amount must be greater than 0' };
    }

    if (!data.reason || !data.reason.trim()) {
      return { success: false, error: 'Reason for expense is required' };
    }

    let userId: string | null = null;
    if (data.userEmail) {
      const user = await prisma.user.findUnique({
        where: { email: data.userEmail },
      });
      if (user) {
        userId = user.id;
      }
    }

    const scope = await getScopeWhere();
    const safeSource: PaymentSourceType =
      data.paymentSource === 'OWNER_HOME_CASH' || data.paymentSource === 'OWNER_BANK_UPI'
        ? data.paymentSource
        : 'DRAWER_CASH';
    const expense = await prisma.expense.create({
      data: {
        amount,
        reason: data.reason.trim(),
        paymentSource: safeSource,
        userId,
        isDemo: scope.isDemo,
      },
      include: {
        addedBy: {
          select: { name: true, email: true, role: true },
        },
      },
    });

    revalidatePath('/daily-sales');
    revalidatePath('/quick-sale');
    revalidatePath('/');

    return { success: true, expense };
  } catch (error: any) {
    console.error('recordExpense error:', error);
    if (error.message?.includes('403')) throw error;
    return { success: false, error: error.message || 'Failed to record expense' };
  }
}

/**
 * Update Petty Cash Expense with Time-Lock Guard
 * RBAC Guard: Admin & Manager only.
 * Time-Lock: If the day is already closed in DailyLedger, edits are strictly rejected.
 */
export async function updateExpense(
  id: string,
  data: { amount: number; reason: string; paymentSource?: PaymentSourceType },
  userRole?: string
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot edit expenses.');
  }

  try {
    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) {
      return { success: false, error: 'Amount must be greater than 0' };
    }
    if (!data.reason || !data.reason.trim()) {
      return { success: false, error: 'Reason is required' };
    }

    const scope = await getScopeWhere();
    const existing = await prisma.expense.findFirst({ where: { id, ...scope } });
    if (!existing) {
      return { success: false, error: 'Expense voucher not found' };
    }

    // Time-Lock Check: Check if Day-End Close has already been executed for this expense's date
    const { start, end } = getDayBounds(new Date(existing.createdAt));
    const ledger = await prisma.dailyLedger.findFirst({
      where: {
        ...scope,
        date: {
          gte: start,
          lte: end,
        },
      },
    });

    if (ledger) {
      return {
        success: false,
        error: 'Locked: This day has already been closed. Petty cash vouchers cannot be edited after day-end closing.',
      };
    }

    const safeSource: PaymentSourceType =
      data.paymentSource === 'OWNER_HOME_CASH' || data.paymentSource === 'OWNER_BANK_UPI'
        ? data.paymentSource
        : data.paymentSource === 'DRAWER_CASH'
          ? 'DRAWER_CASH'
          : (existing.paymentSource as PaymentSourceType);

    const updated = await prisma.expense.update({
      where: { id },
      data: {
        amount,
        reason: data.reason.trim(),
        paymentSource: safeSource,
      },
    });

    revalidatePath('/daily-sales');
    revalidatePath('/quick-sale');
    revalidatePath('/');

    return { success: true, expense: updated };
  } catch (error: any) {
    console.error('updateExpense error:', error);
    if (error.message?.includes('403')) throw error;
    return { success: false, error: error.message || 'Failed to update expense' };
  }
}

/**
 * Delete Petty Cash Expense with Time-Lock Guard
 * RBAC Guard: Admin & Manager only.
 * Time-Lock: If the day is already closed in DailyLedger, deletion is strictly rejected.
 */
export async function deleteExpense(id: string, userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot delete expenses.');
  }

  try {
    const scope = await getScopeWhere();
    const existing = await prisma.expense.findFirst({ where: { id, ...scope } });
    if (!existing) {
      return { success: false, error: 'Expense voucher not found' };
    }

    // Time-Lock Check: Check if Day-End Close has already been executed for this expense's date
    const { start, end } = getDayBounds(new Date(existing.createdAt));
    const ledger = await prisma.dailyLedger.findFirst({
      where: {
        ...scope,
        date: {
          gte: start,
          lte: end,
        },
      },
    });

    if (ledger) {
      return {
        success: false,
        error: 'Locked: This day has already been closed. Petty cash vouchers cannot be deleted after day-end closing.',
      };
    }

    await prisma.expense.delete({ where: { id } });

    revalidatePath('/daily-sales');
    revalidatePath('/quick-sale');
    revalidatePath('/');

    return { success: true };
  } catch (error: any) {
    console.error('deleteExpense error:', error);
    if (error.message?.includes('403')) throw error;
    return { success: false, error: error.message || 'Failed to delete expense' };
  }
}

/**
 * Set Opening Cash Balance for the Day
 * RBAC Guard: Admin & Manager only
 */
export async function setOpeningCashBalance(
  data: { date?: string | Date; openingBalance: number },
  userRole?: string
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot set opening cash balance.');
  }

  try {
    const openingBalance = Number(data.openingBalance);
    if (isNaN(openingBalance) || openingBalance < 0) {
      return { success: false, error: 'Opening cash balance must be a valid non-negative number.' };
    }

    const targetDate = data.date ? new Date(data.date) : new Date();
    const { start, end, normalized } = getDayBounds(targetDate);
    const scope = await getScopeWhere();

    const existing = await prisma.dailyLedger.findFirst({
      where: {
        ...scope,
        date: {
          gte: start,
          lte: end,
        },
      },
    });

    if (existing) {
      const netExpectedCash = Number(
        (openingBalance + existing.totalCash - existing.totalExpenses).toFixed(2)
      );
      await prisma.dailyLedger.update({
        where: { id: existing.id },
        data: {
          openingBalance,
          netExpectedCash,
        },
      });
    } else {
      await prisma.dailyLedger.create({
        data: {
          date: normalized,
          openingBalance,
          totalCash: 0,
          totalUPI: 0,
          totalSales: 0,
          totalExpenses: 0,
          netExpectedCash: openingBalance,
          isManualEntry: false,
          closedByRole: userRole || 'ADMIN',
          isDemo: scope.isDemo,
        },
      });
    }

    revalidatePath('/daily-sales');
    revalidatePath('/');

    return { success: true, openingBalance };
  } catch (error: any) {
    console.error('setOpeningCashBalance error:', error);
    if (error.message?.includes('403')) throw error;
    return { success: false, error: error.message || 'Failed to update opening cash balance' };
  }
}

/**
 * Fetch recent quick transactions (for counter feed and instant cashier verification)
 * Accessible to all roles
 */
/**
 * Record a full or partial recovery against an existing Udhar / Partial sale.
 * Keeps original Transaction.amount immutable so past day-end ledgers never change;
 * creates a UdharSettlement dated on the settlement date so the recovered Cash/UPI
 * enters today's drawer without double-counting as a new sale.
 */
export async function settleUdharPayment(
  input: SettleUdharInput,
  userRole?: string
) {
  try {
    const rawAmount = Number(input.amount);
    if (isNaN(rawAmount) || rawAmount <= 0) {
      return { success: false, error: 'Recovery amount must be greater than ₹0.' };
    }
    if (input.paymentMode !== 'CASH' && input.paymentMode !== 'UPI') {
      return { success: false, error: 'Payment mode must be CASH or UPI.' };
    }

    const settleAmount = roundMoney(rawAmount);
    const scope = await getScopeWhere();

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findFirst({
        where: { id: input.transactionId, ...scope },
      });

      if (!existing) {
        throw new Error('Sale / Udhar record not found.');
      }
      if (existing.isVoid) {
        throw new Error('Cannot settle a voided transaction.');
      }
      const currentPending = roundMoney(Number(existing.pendingAmount) || 0);
      if (currentPending <= 0) {
        throw new Error('This sale has no pending balance left to settle.');
      }
      if (settleAmount > currentPending) {
        throw new Error(
          `Recovery amount (₹${settleAmount.toFixed(2)}) exceeds pending balance (₹${currentPending.toFixed(2)}).`
        );
      }

      const nextPending = roundMoney(Math.max(0, currentPending - settleAmount));
      const nextStatus: SalePaymentStatusType = nextPending <= 0 ? 'SETTLED' : 'PARTIAL';

      const settlement = await tx.udharSettlement.create({
        data: {
          transactionId: existing.id,
          amount: settleAmount,
          paymentMode: input.paymentMode,
          note: input.note?.trim() || null,
          settledByRole: userRole || 'STAFF',
          isDemo: scope.isDemo,
          settledAt: new Date(),
        },
      });

      const updatedTransaction = await tx.transaction.update({
        where: { id: existing.id },
        data: {
          pendingAmount: nextPending,
          paymentStatus: nextStatus,
        },
        include: {
          settlements: {
            orderBy: { settledAt: 'desc' },
          },
        },
      });

      return { settlement, transaction: updatedTransaction };
    });

    revalidatePath('/quick-sale');
    revalidatePath('/daily-sales');
    revalidatePath('/');

    return { success: true, ...result };
  } catch (error: unknown) {
    console.error('settleUdharPayment error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to settle Udhar payment.',
    };
  }
}

/**
 * Fetch recent Quick Sale transactions with optional Udhar filter & customer name/mobile search
 */
export async function getRecentTransactions(
  limit = 15,
  filter: UdharFilterType = 'ALL',
  search?: string
) {
  try {
    const scope = await getScopeWhere();
    const trimmedSearch = search?.trim() || '';
    const digitSearch = trimmedSearch.replace(/\D/g, '');

    const where: Record<string, unknown> = { ...scope };
    if (filter === 'PENDING') {
      where.isVoid = false;
      where.pendingAmount = { gt: 0 };
    } else if (filter === 'PARTIAL') {
      where.isVoid = false;
      where.paymentStatus = 'PARTIAL';
    } else if (filter === 'SETTLED') {
      where.isVoid = false;
      where.paymentStatus = 'SETTLED';
    } else if (filter === 'ADVANCE') {
      where.isVoid = false;
      where.paymentStatus = { in: ['ADVANCE_OPEN', 'ADVANCE_SETTLED'] };
    }

    if (trimmedSearch) {
      where.OR = [
        { customerName: { contains: trimmedSearch, mode: 'insensitive' } },
        { note: { contains: trimmedSearch, mode: 'insensitive' } },
        ...(digitSearch ? [{ customerPhone: { contains: digitSearch } }] : []),
      ];
    }

    const transactions = await prisma.transaction.findMany({
      where,
      take: limit,
      include: {
        settlements: {
          orderBy: { settledAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return transactions;
  } catch (error: any) {
    console.error('getRecentTransactions error:', error);
    return [];
  }
}

/**
 * Fetch sales/receivables records for the EOD Udhar & Settlements view with filtering and search
 */
export async function getUdharLedgerRecords(
  filter: UdharFilterType = 'PENDING',
  search?: string,
  userRole?: string
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot access the EOD Udhar ledger.');
  }

  try {
    const scope = await getScopeWhere();
    const trimmedSearch = search?.trim() || '';
    const digitSearch = trimmedSearch.replace(/\D/g, '');

    const where: Record<string, unknown> = {
      ...scope,
      isVoid: false,
    };

    if (filter === 'PENDING') {
      where.pendingAmount = { gt: 0 };
    } else if (filter === 'PARTIAL') {
      where.paymentStatus = 'PARTIAL';
    } else if (filter === 'SETTLED') {
      where.paymentStatus = 'SETTLED';
    } else if (filter === 'ADVANCE') {
      where.paymentStatus = { in: ['ADVANCE_OPEN', 'ADVANCE_SETTLED'] };
    }

    if (trimmedSearch) {
      where.OR = [
        { customerName: { contains: trimmedSearch, mode: 'insensitive' } },
        { note: { contains: trimmedSearch, mode: 'insensitive' } },
        ...(digitSearch ? [{ customerPhone: { contains: digitSearch } }] : []),
      ];
    }

    const [records, pendingAgg, openAdvanceAgg] = await Promise.all([
      prisma.transaction.findMany({
        where,
        include: {
          settlements: {
            orderBy: { settledAt: 'desc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 250,
      }),
      prisma.transaction.findMany({
        where: {
          ...scope,
          isVoid: false,
          pendingAmount: { gt: 0 },
        },
        select: { pendingAmount: true },
      }),
      prisma.transaction.findMany({
        where: {
          ...scope,
          isVoid: false,
          paymentStatus: 'ADVANCE_OPEN',
        },
        select: { amount: true },
      }),
    ]);

    const totalPendingAmount = roundMoney(
      pendingAgg.reduce((sum, r) => sum + (Number(r.pendingAmount) || 0), 0)
    );
    const openAdvanceTotal = roundMoney(
      openAdvanceAgg.reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
    );

    return {
      success: true as const,
      records,
      totalPendingAmount,
      totalPendingCount: pendingAgg.length,
      openAdvanceTotal,
      openAdvanceCount: openAdvanceAgg.length,
    };
  } catch (error: unknown) {
    console.error('getUdharLedgerRecords error:', error);
    const message = error instanceof Error ? error.message : 'Failed to load Udhar records';
    if (message.includes('403')) throw error;
    return {
      success: false as const,
      records: [],
      totalPendingAmount: 0,
      totalPendingCount: 0,
      openAdvanceTotal: 0,
      openAdvanceCount: 0,
      error: message,
    };
  }
}

/**
 * Helper to get local start and end of a date
 */
function getDayBounds(targetDate = new Date()) {
  const start = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 0, 0, 0, 0);
  const end = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 23, 59, 59, 999);
  const normalized = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 0, 0, 0, 0);
  return { start, end, normalized };
}

function getMonthBounds(year: number, month: number) {
  const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const end = new Date(year, month, 0, 23, 59, 59, 999);
  return { start, end };
}

function getExportRangeBounds(range: DailyLedgerExportRange) {
  if (range.kind === 'CALENDAR_YEAR') {
    const start = new Date(range.year, 0, 1, 0, 0, 0, 0);
    const end = new Date(range.year, 11, 31, 23, 59, 59, 999);
    return { start, end };
  }
  const start = new Date(range.startYear, 3, 1, 0, 0, 0, 0);
  const end = new Date(range.startYear + 1, 2, 31, 23, 59, 59, 999);
  return { start, end };
}

export type DailyLedgerExportRange =
  | { kind: 'CALENDAR_YEAR'; year: number }
  | { kind: 'FINANCIAL_YEAR'; startYear: number };

/**
 * Phase 3: Fetch today's total CASH, UPI, EXPENSES, and OPENING BALANCE
 * Formula: Net Cash in Drawer = (Opening Cash + Total Cash Sales) - Total Expenses
 * RBAC Guard: Strictly blocks STAFF from accessing this server action
 */
export async function getTodaySalesStats(userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot access Daily Sales EOD stats.');
  }

  try {
    const { start, end, normalized } = getDayBounds();
    const scope = await getScopeWhere();

    // Fetch today's transactions, expenses, all outstanding receivables, open advances, today's settlements, today's ledger, AND cumulative Owner Capital in ONE parallel wave
    const [
      transactions,
      expenses,
      pendingReceivables,
      openAdvances,
      todaySettlements,
      existingLedger,
      ownerCapitalAgg,
    ] = await Promise.all([
        prisma.transaction.findMany({
          where: {
            ...scope,
            createdAt: {
              gte: start,
              lte: end,
            },
          },
          select: {
            id: true,
            amount: true,
            totalAmount: true,
            pendingAmount: true,
            customerName: true,
            customerPhone: true,
            paymentStatus: true,
            paymentMode: true,
            cashAmount: true,
            upiAmount: true,
            advanceRefId: true,
            note: true,
            isVoid: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.expense.findMany({
          where: {
            ...scope,
            createdAt: {
              gte: start,
              lte: end,
            },
          },
          select: {
            id: true,
            amount: true,
            reason: true,
            paymentSource: true,
            createdAt: true,
            addedBy: {
              select: { name: true, email: true, role: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.transaction.findMany({
          where: {
            ...scope,
            isVoid: false,
            pendingAmount: {
              gt: 0,
            },
          },
          select: {
            id: true,
            pendingAmount: true,
          },
        }),
        prisma.transaction.findMany({
          where: {
            ...scope,
            isVoid: false,
            paymentStatus: 'ADVANCE_OPEN',
          },
          select: {
            id: true,
            amount: true,
          },
        }),
        prisma.udharSettlement.findMany({
          where: {
            ...scope,
            settledAt: {
              gte: start,
              lte: end,
            },
          },
          select: {
            id: true,
            amount: true,
            paymentMode: true,
            settledAt: true,
          },
          orderBy: { settledAt: 'desc' },
        }),
        prisma.dailyLedger.findFirst({
          where: {
            ...scope,
            date: {
              gte: start,
              lte: end,
            },
          },
          select: {
            id: true,
            date: true,
            openingBalance: true,
            totalCash: true,
            totalUPI: true,
            totalSales: true,
            totalExpenses: true,
            totalOwnerFunds: true,
            netExpectedCash: true,
            totalReceivables: true,
            isManualEntry: true,
            isShopClosed: true,
            closedReason: true,
            closedByRole: true,
            createdAt: true,
          },
        }),
        prisma.expense.aggregate({
          where: {
            ...scope,
            paymentSource: {
              in: ['OWNER_HOME_CASH', 'OWNER_BANK_UPI'],
            },
          },
          _sum: { amount: true },
          _count: { _all: true },
        }),
      ]);

    let salesCashToday = 0;
    let salesUpiToday = 0;
    let cashCount = 0;
    let upiCount = 0;
    let totalPendingToday = 0;
    let pendingTodayCount = 0;

    for (const tx of transactions) {
      if (tx.isVoid) continue; // Exclude voided/soft-deleted sales from drawer totals
      // `tx.amount` holds only the money actually received/refunded today (negative for advance refund deltas).
      if (tx.amount !== 0) {
        const split = resolveTransactionSplit(tx);
        if (split.cash !== 0) {
          salesCashToday += split.cash;
          if (split.cash > 0) cashCount += 1;
        }
        if (split.upi !== 0) {
          salesUpiToday += split.upi;
          if (split.upi > 0) upiCount += 1;
        }
      }
      if (tx.pendingAmount > 0) {
        totalPendingToday += tx.pendingAmount;
        pendingTodayCount += 1;
      }
    }

    let settledCashToday = 0;
    let settledUpiToday = 0;
    for (const st of todaySettlements) {
      if (st.paymentMode === 'CASH') settledCashToday += st.amount;
      else if (st.paymentMode === 'UPI') settledUpiToday += st.amount;
    }

    // Strictly separate Shop Drawer (Galla Cash) payouts from Owner / Home funds.
    // ONLY DRAWER_CASH deducts from today's Total Expenses and Net Cash in Drawer.
    let totalExpenses = 0;
    let ownerFundsToday = 0;
    let ownerHomeCashToday = 0;
    let ownerBankUpiToday = 0;
    let drawerExpenseCount = 0;
    let ownerFundsTodayCount = 0;
    for (const exp of expenses) {
      if (isOwnerFundedSource(exp.paymentSource)) {
        ownerFundsToday += exp.amount;
        ownerFundsTodayCount += 1;
        if (exp.paymentSource === 'OWNER_HOME_CASH') ownerHomeCashToday += exp.amount;
        else if (exp.paymentSource === 'OWNER_BANK_UPI') ownerBankUpiToday += exp.amount;
      } else {
        totalExpenses += exp.amount;
        drawerExpenseCount += 1;
      }
    }

    salesCashToday = roundMoney(salesCashToday);
    salesUpiToday = roundMoney(salesUpiToday);
    settledCashToday = roundMoney(settledCashToday);
    settledUpiToday = roundMoney(settledUpiToday);
    const totalSettledToday = roundMoney(settledCashToday + settledUpiToday);

    // Physical drawer & UPI collections include today's received sales + today's Udhar recoveries
    const totalCash = roundMoney(salesCashToday + settledCashToday);
    const totalUPI = roundMoney(salesUpiToday + settledUpiToday);
    // `totalSales` strictly represents collected NEW sales revenue today (never double-counting old Udhar recoveries).
    const totalSales = roundMoney(salesCashToday + salesUpiToday);
    totalExpenses = roundMoney(totalExpenses);
    ownerFundsToday = roundMoney(ownerFundsToday);
    ownerHomeCashToday = roundMoney(ownerHomeCashToday);
    ownerBankUpiToday = roundMoney(ownerBankUpiToday);
    const ownerCapitalTotal = roundMoney(Number(ownerCapitalAgg._sum.amount) || 0);
    const ownerCapitalCount = ownerCapitalAgg._count._all;
    totalPendingToday = roundMoney(totalPendingToday);
    const totalBilledToday = roundMoney(totalSales + totalPendingToday);
    const allPendingTotal = roundMoney(
      pendingReceivables.reduce((sum, tx) => sum + (Number(tx.pendingAmount) || 0), 0)
    );
    const openAdvanceTotal = roundMoney(
      openAdvances.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0)
    );

    const openingBalance = existingLedger?.openingBalance ?? 0;
    // Formula: Net Cash in Drawer = (Opening Cash + Cash Collected Today) - Total Expenses
    // Pending receivables (udhar) are intentionally excluded from both drawer cash and expenses.
    const netExpectedCash = roundMoney(openingBalance + totalCash - totalExpenses);

    // A day is formally closed if it has been closed via day-end (collected sales, receivables, or marked Shop Closed)
    const isClosed = !!(
      existingLedger &&
      (existingLedger.isShopClosed ||
        existingLedger.totalSales > 0 ||
        existingLedger.totalReceivables > 0)
    );

    return {
      success: true,
      openingBalance,
      totalCash,
      totalUPI,
      salesCashToday,
      salesUpiToday,
      settledCashToday,
      settledUpiToday,
      totalSettledToday,
      settlementCountToday: todaySettlements.length,
      todaySettlements,
      totalSales,
      totalExpenses,
      drawerExpenseCount,
      ownerFundsToday,
      ownerFundsTodayCount,
      ownerHomeCashToday,
      ownerBankUpiToday,
      ownerCapitalTotal,
      ownerCapitalCount,
      netExpectedCash,
      totalPendingToday,
      pendingTodayCount,
      totalBilledToday,
      allPendingTotal,
      allPendingCount: pendingReceivables.length,
      openAdvanceTotal,
      openAdvanceCount: openAdvances.length,
      pendingReceivables,
      totalCount: transactions.filter((t) => !t.isVoid).length,
      cashCount,
      upiCount,
      transactions,
      expenses,
      isClosed,
      closedLedger: existingLedger,
      todayDate: normalized.toISOString(),
    };
  } catch (error: any) {
    console.error('getTodaySalesStats error:', error);
    if (error.message?.includes('403')) throw error;
    return {
      success: false,
      error: error.message || 'Failed to fetch sales stats',
      openingBalance: 0,
      totalCash: 0,
      totalUPI: 0,
      salesCashToday: 0,
      salesUpiToday: 0,
      settledCashToday: 0,
      settledUpiToday: 0,
      totalSettledToday: 0,
      settlementCountToday: 0,
      todaySettlements: [],
      totalSales: 0,
      totalExpenses: 0,
      drawerExpenseCount: 0,
      ownerFundsToday: 0,
      ownerFundsTodayCount: 0,
      ownerHomeCashToday: 0,
      ownerBankUpiToday: 0,
      ownerCapitalTotal: 0,
      ownerCapitalCount: 0,
      netExpectedCash: 0,
      totalPendingToday: 0,
      pendingTodayCount: 0,
      totalBilledToday: 0,
      allPendingTotal: 0,
      allPendingCount: 0,
      openAdvanceTotal: 0,
      openAdvanceCount: 0,
      pendingReceivables: [],
      totalCount: 0,
      cashCount: 0,
      upiCount: 0,
      transactions: [],
      expenses: [],
      isClosed: false,
      closedLedger: null,
      todayDate: new Date().toISOString(),
    };
  }
}

/**
 * Alias for getTodaySalesStats
 */
export const getTodaySales = getTodaySalesStats;

/**
 * Prompt 1: Check for any missed / unclosed past days before today
 * RBAC Guard: Strictly blocks STAFF
 */
export async function checkPendingDayClosings(userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot check pending day closings.');
  }

  try {
    const { start: todayStart } = getDayBounds(new Date());
    const scope = await getScopeWhere();

    // Fetch all past records & existing ledgers in ONE parallel round-trip (eliminates N+1 per-day queries)
    const [pastTransactions, pastExpenses, pastSettlements, pastLedgers] = await Promise.all([
      prisma.transaction.findMany({
        where: {
          ...scope,
          createdAt: {
            lt: todayStart,
          },
          isVoid: false,
        },
        select: {
          id: true,
          amount: true,
          pendingAmount: true,
          paymentMode: true,
          cashAmount: true,
          upiAmount: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.expense.findMany({
        where: {
          ...scope,
          createdAt: {
            lt: todayStart,
          },
        },
        select: {
          id: true,
          amount: true,
          paymentSource: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.udharSettlement.findMany({
        where: {
          ...scope,
          settledAt: {
            lt: todayStart,
          },
        },
        select: {
          id: true,
          amount: true,
          paymentMode: true,
          settledAt: true,
        },
        orderBy: { settledAt: 'desc' },
      }),
      prisma.dailyLedger.findMany({
        where: {
          ...scope,
          date: {
            lt: todayStart,
          },
        },
        select: {
          date: true,
          openingBalance: true,
          totalSales: true,
          totalCash: true,
          totalReceivables: true,
          isShopClosed: true,
        },
      }),
    ]);

    const toDateKey = (input: Date | string) => {
      const d = new Date(input);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    // Index existing ledgers by YYYY-MM-DD in O(n) for instant lookup
    const ledgerByDateKey = new Map<string, (typeof pastLedgers)[number]>();
    for (const ledger of pastLedgers) {
      ledgerByDateKey.set(toDateKey(ledger.date), ledger);
    }

    // Group activity dates by YYYY-MM-DD
    const dateMap = new Map<string, Date>();
    for (const tx of pastTransactions) {
      const d = new Date(tx.createdAt);
      const key = toDateKey(d);
      if (!dateMap.has(key)) dateMap.set(key, d);
    }
    for (const exp of pastExpenses) {
      const d = new Date(exp.createdAt);
      const key = toDateKey(d);
      if (!dateMap.has(key)) dateMap.set(key, d);
    }
    for (const st of pastSettlements) {
      const d = new Date(st.settledAt);
      const key = toDateKey(d);
      if (!dateMap.has(key)) dateMap.set(key, d);
    }

    const pendingDays = [];

    for (const [dateKey, sampleDate] of dateMap.entries()) {
      const { start, end, normalized } = getDayBounds(sampleDate);
      const existingLedger = ledgerByDateKey.get(dateKey);

      // If no ledger, or ledger is just an unclosed draft (and not marked Shop Closed / Holiday)
      if (
        !existingLedger ||
        (!existingLedger.isShopClosed &&
          existingLedger.totalSales === 0 &&
          existingLedger.totalCash === 0 &&
          existingLedger.totalReceivables === 0)
      ) {
        // Calculate figures for this missed date
        let dayCash = 0;
        let dayUPI = 0;
        let daySalesCash = 0;
        let daySalesUPI = 0;
        let dayReceivables = 0;
        let dayTxnCount = 0;

        for (const tx of pastTransactions) {
          const txTime = new Date(tx.createdAt).getTime();
          if (txTime >= start.getTime() && txTime <= end.getTime()) {
            dayTxnCount++;
            if (tx.amount !== 0) {
              const split = resolveTransactionSplit(tx);
              if (split.cash !== 0) {
                daySalesCash += split.cash;
                dayCash += split.cash;
              }
              if (split.upi !== 0) {
                daySalesUPI += split.upi;
                dayUPI += split.upi;
              }
            }
            if (tx.pendingAmount > 0) {
              dayReceivables += tx.pendingAmount;
            }
          }
        }

        // Include Udhar settlements collected on that past date in drawer Cash/UPI (NOT in new sales revenue)
        for (const st of pastSettlements) {
          const stTime = new Date(st.settledAt).getTime();
          if (stTime >= start.getTime() && stTime <= end.getTime()) {
            if (st.paymentMode === 'CASH') dayCash += st.amount;
            else if (st.paymentMode === 'UPI') dayUPI += st.amount;
          }
        }

        let dayExpenses = 0;
        for (const exp of pastExpenses) {
          const expTime = new Date(exp.createdAt).getTime();
          if (
            expTime >= start.getTime() &&
            expTime <= end.getTime() &&
            !isOwnerFundedSource(exp.paymentSource)
          ) {
            dayExpenses += exp.amount;
          }
        }

        const openingBal = existingLedger?.openingBalance ?? 0;
        dayCash = roundMoney(dayCash);
        dayUPI = roundMoney(dayUPI);
        dayExpenses = roundMoney(dayExpenses);
        dayReceivables = roundMoney(dayReceivables);
        const totalSales = roundMoney(daySalesCash + daySalesUPI);
        const netCash = roundMoney(openingBal + dayCash - dayExpenses);

        pendingDays.push({
          dateKey,
          date: normalized.toISOString(),
          formattedDate: sampleDate.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }),
          totalReceivables: dayReceivables,
          openingBalance: openingBal,
          totalCash: dayCash,
          totalUPI: dayUPI,
          totalSales,
          totalExpenses: dayExpenses,
          netExpectedCash: netCash,
          transactionCount: dayTxnCount,
        });
      }
    }

    // Sort descending by date
    pendingDays.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return { success: true, pendingDays };
  } catch (error: any) {
    console.error('checkPendingDayClosings error:', error);
    if (error.message?.includes('403')) throw error;
    return { success: false, error: error.message || 'Failed to check pending closings', pendingDays: [] };
  }
}

/**
 * Prompt 1: Process and close a backdated missed day
 * RBAC Guard: Strictly blocks STAFF
 */
export async function closeBackdatedDay(
  data: {
    date: string | Date;
    openingBalance?: number;
    totalCash?: number;
    totalUPI?: number;
    isManualEntry?: boolean;
    closedByRole?: string;
  },
  userRole?: string
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot close backdated days.');
  }

  try {
    const targetDate = new Date(data.date);
    const { start, end, normalized } = getDayBounds(targetDate);
    const scope = await getScopeWhere();

    // Fetch expenses for that backdated day
    const dayExpenses = await prisma.expense.findMany({
      where: {
        ...scope,
        createdAt: {
          gte: start,
          lte: end,
        },
      },
    });

    const totalExpenses = Number(
      dayExpenses
        .filter((e) => !isOwnerFundedSource(e.paymentSource))
        .reduce((sum, e) => sum + e.amount, 0)
        .toFixed(2)
    );
    const totalOwnerFunds = Number(
      dayExpenses
        .filter((e) => isOwnerFundedSource(e.paymentSource))
        .reduce((sum, e) => sum + e.amount, 0)
        .toFixed(2)
    );

    // If cash / UPI not provided, calculate from transactions
    let totalCash = Number(data.totalCash);
    let totalUPI = Number(data.totalUPI);

    // Always compute receivables & settlement recoveries separately (never double-counting recoveries as new sales)
    const [dayTxs, daySettlements] = await Promise.all([
      prisma.transaction.findMany({
        where: { ...scope, createdAt: { gte: start, lte: end }, isVoid: false },
      }),
      prisma.udharSettlement.findMany({
        where: { ...scope, settledAt: { gte: start, lte: end } },
      }),
    ]);
    const totalReceivables = roundMoney(
      dayTxs.reduce((s, t) => s + (Number(t.pendingAmount) || 0), 0)
    );
    const salesCash = roundMoney(
      dayTxs.reduce((s, t) => s + resolveTransactionSplit(t).cash, 0)
    );
    const salesUPI = roundMoney(
      dayTxs.reduce((s, t) => s + resolveTransactionSplit(t).upi, 0)
    );
    const settledCash = roundMoney(
      daySettlements.filter((st) => st.paymentMode === 'CASH').reduce((s, st) => s + st.amount, 0)
    );
    const settledUPI = roundMoney(
      daySettlements.filter((st) => st.paymentMode === 'UPI').reduce((s, st) => s + st.amount, 0)
    );

    if (isNaN(totalCash) || isNaN(totalUPI)) {
      totalCash = salesCash + settledCash;
      totalUPI = salesUPI + settledUPI;
    }

    totalCash = roundMoney(totalCash);
    totalUPI = roundMoney(totalUPI);
    // For manual override use entered cash+UPI; for auto mode use collected new sales only (excluding Udhar recoveries)
    const totalSales = data.isManualEntry
      ? roundMoney(totalCash + totalUPI)
      : roundMoney(salesCash + salesUPI);
    const openingBalance = Number(data.openingBalance) || 0;
    // Formula: Net Cash in Drawer = (Opening Cash + Cash Collected That Day) - Total Expenses
    const netExpectedCash = roundMoney(openingBalance + totalCash - totalExpenses);

    const existing = await prisma.dailyLedger.findFirst({
      where: {
        ...scope,
        date: {
          gte: start,
          lte: end,
        },
      },
    });

    let savedLedger;
    if (existing) {
      savedLedger = await prisma.dailyLedger.update({
        where: { id: existing.id },
        data: {
          openingBalance,
          totalCash,
          totalUPI,
          totalSales,
          totalExpenses,
          totalOwnerFunds,
          netExpectedCash,
          totalReceivables,
          isManualEntry: Boolean(data.isManualEntry),
          isShopClosed: false,
          closedReason: null,
          closedByRole: data.closedByRole || userRole || 'ADMIN',
        },
      });
    } else {
      savedLedger = await prisma.dailyLedger.create({
        data: {
          date: normalized,
          openingBalance,
          totalCash,
          totalUPI,
          totalSales,
          totalExpenses,
          totalOwnerFunds,
          netExpectedCash,
          totalReceivables,
          isManualEntry: Boolean(data.isManualEntry),
          isShopClosed: false,
          closedReason: null,
          closedByRole: data.closedByRole || userRole || 'ADMIN',
          isDemo: scope.isDemo,
        },
      });
    }

    revalidatePath('/daily-sales');
    revalidatePath('/quick-sale');
    revalidatePath('/');

    return { success: true, ledger: savedLedger };
  } catch (error: any) {
    console.error('closeBackdatedDay error:', error);
    if (error.message?.includes('403')) throw error;
    return { success: false, error: error.message || 'Failed to close backdated day' };
  }
}

/**
 * Phase 3: Fetch historical records from the DailyLedger table
 * RBAC Guard: Strictly blocks STAFF from accessing this server action
 */
export async function getDailyLedgerHistory(
  userRole?: string,
  month?: number,
  year?: number
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot access Daily Ledger records.');
  }

  try {
    const now = new Date();
    const selectedMonth =
      typeof month === 'number' && month >= 1 && month <= 12 ? month : now.getMonth() + 1;
    const selectedYear =
      typeof year === 'number' && year >= 2026 ? year : now.getFullYear();
    const { start, end } = getMonthBounds(selectedYear, selectedMonth);
    const scope = await getScopeWhere();

    const records = await prisma.dailyLedger.findMany({
      where: {
        ...scope,
        date: {
          gte: start,
          lte: end,
        },
      },
      select: {
        id: true,
        date: true,
        openingBalance: true,
        totalCash: true,
        totalUPI: true,
        totalSales: true,
        totalExpenses: true,
        totalOwnerFunds: true,
        netExpectedCash: true,
        totalReceivables: true,
        isManualEntry: true,
        isShopClosed: true,
        closedReason: true,
        closedByRole: true,
        createdAt: true,
      },
      orderBy: { date: 'desc' },
    });
    return records;
  } catch (error: any) {
    console.error('getDailyLedgerHistory error:', error);
    if (error.message?.includes('403')) throw error;
    return [];
  }
}

/**
 * Fetch all read-only DailyLedger closing records for a full calendar year
 * or Indian financial year (Apr–Mar) in chronological order for Excel/PDF export.
 * RBAC Guard: Strictly blocks STAFF from accessing this server action.
 */
export async function getDailyLedgerExportRecords(
  range: DailyLedgerExportRange,
  userRole?: string
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot export Daily Ledger records.');
  }

  try {
    if (range.kind === 'CALENDAR_YEAR') {
      if (!Number.isInteger(range.year) || range.year < 2000 || range.year > 2100) {
        return { success: false as const, records: [], count: 0, error: 'Invalid calendar year selected.' };
      }
    } else if (range.kind === 'FINANCIAL_YEAR') {
      if (!Number.isInteger(range.startYear) || range.startYear < 2000 || range.startYear > 2099) {
        return { success: false as const, records: [], count: 0, error: 'Invalid financial year selected.' };
      }
    } else {
      return { success: false as const, records: [], count: 0, error: 'Invalid export period.' };
    }

    const { start, end } = getExportRangeBounds(range);
    const scope = await getScopeWhere();

    const records = await prisma.dailyLedger.findMany({
      where: {
        ...scope,
        date: {
          gte: start,
          lte: end,
        },
      },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    });

    return {
      success: true as const,
      records,
      count: records.length,
    };
  } catch (error: unknown) {
    console.error('getDailyLedgerExportRecords error:', error);
    const message = error instanceof Error ? error.message : 'Failed to fetch ledger export records';
    if (message.includes('403')) throw error;
    return {
      success: false as const,
      records: [],
      count: 0,
      error: message,
    };
  }
}

/**
 * Phase 3: Close Day-End Ledger (Auto or Manual Override)
 * Formula: Net Cash in Drawer = (Opening Cash + Total Cash Sales) - Total Expenses
 * RBAC Guard: Strictly blocks STAFF from closing the day
 */
export async function closeDayEndLedger(data: CloseDayEndInput, userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot close day-end ledger.');
  }

  try {
    const rawCash = Number(data.totalCash);
    const rawUPI = Number(data.totalUPI);

    if (isNaN(rawCash) || rawCash < 0 || isNaN(rawUPI) || rawUPI < 0) {
      return { success: false, error: 'Cash and UPI amounts must be valid non-negative numbers.' };
    }

    const totalCash = Number(rawCash.toFixed(2));
    const totalUPI = Number(rawUPI.toFixed(2));
    const totalSales = Number((totalCash + totalUPI).toFixed(2));
    const isManualEntry = Boolean(data.isManualEntry);
    const roleToStore = data.closedByRole || userRole || 'MANAGER';

    const targetDate = data.date ? new Date(data.date) : new Date();
    const { start, end, normalized } = getDayBounds(targetDate);
    const scope = await getScopeWhere();

    // Look for existing ledger entry for the day to check opening balance
    const existing = await prisma.dailyLedger.findFirst({
      where: {
        ...scope,
        date: {
          gte: start,
          lte: end,
        },
      },
    });

    const openingBalance = data.openingBalance !== undefined
      ? Number(data.openingBalance)
      : (existing?.openingBalance ?? 0);

    // Calculate totalExpenses (ONLY DRAWER_CASH) & totalOwnerFunds (OWNER_HOME_CASH / OWNER_BANK_UPI)
    let totalExpenses = Number(data.totalExpenses);
    let totalOwnerFunds = Number(data.totalOwnerFunds);
    if (
      isNaN(totalExpenses) ||
      totalExpenses < 0 ||
      isNaN(totalOwnerFunds) ||
      totalOwnerFunds < 0
    ) {
      const dayExpenses = await prisma.expense.findMany({
        where: { ...scope, createdAt: { gte: start, lte: end } },
      });
      if (isNaN(totalExpenses) || totalExpenses < 0) {
        totalExpenses = dayExpenses
          .filter((e) => !isOwnerFundedSource(e.paymentSource))
          .reduce((acc, curr) => acc + curr.amount, 0);
      }
      if (isNaN(totalOwnerFunds) || totalOwnerFunds < 0) {
        totalOwnerFunds = dayExpenses
          .filter((e) => isOwnerFundedSource(e.paymentSource))
          .reduce((acc, curr) => acc + curr.amount, 0);
      }
    }
    totalExpenses = Number(totalExpenses.toFixed(2));
    totalOwnerFunds = Number(totalOwnerFunds.toFixed(2));

    // Formula: Net Cash in Drawer = (Opening Cash + Received Cash Sales) - Total Expenses
    const netExpectedCash = roundMoney(openingBalance + totalCash - totalExpenses);

    // Track pending receivables separately on the ledger snapshot (excluded from drawer cash and expenses)
    let totalReceivables = Number(data.totalReceivables);
    if (isNaN(totalReceivables) || totalReceivables < 0) {
      const dayTxs = await prisma.transaction.findMany({
        where: { ...scope, createdAt: { gte: start, lte: end }, isVoid: false },
        select: { pendingAmount: true },
      });
      totalReceivables = dayTxs.reduce((acc, curr) => acc + (Number(curr.pendingAmount) || 0), 0);
    }
    totalReceivables = roundMoney(totalReceivables);

    let savedLedger;
    if (existing) {
      savedLedger = await prisma.dailyLedger.update({
        where: { id: existing.id },
        data: {
          openingBalance,
          totalCash,
          totalUPI,
          totalSales,
          totalExpenses,
          totalOwnerFunds,
          netExpectedCash,
          totalReceivables,
          isManualEntry,
          isShopClosed: false,
          closedReason: null,
          closedByRole: roleToStore,
        },
      });
    } else {
      savedLedger = await prisma.dailyLedger.create({
        data: {
          date: normalized,
          openingBalance,
          totalCash,
          totalUPI,
          totalSales,
          totalExpenses,
          totalOwnerFunds,
          netExpectedCash,
          totalReceivables,
          isManualEntry,
          isShopClosed: false,
          closedReason: null,
          closedByRole: roleToStore,
          isDemo: scope.isDemo,
        },
      });
    }

    revalidatePath('/daily-sales');
    revalidatePath('/quick-sale');
    revalidatePath('/');

    return { success: true, ledger: savedLedger };
  } catch (error: any) {
    console.error('closeDayEndLedger error:', error);
    if (error.message?.includes('403')) throw error;
    return { success: false, error: error.message || 'Failed to close day-end ledger.' };
  }
}

/**
 * Mark a date (today or past/missing date such as a holiday or personal off day)
 * as Shop Closed / Holiday with zero sales, zero expenses, zero UPI, and
 * Opening Float = Net Cash in Drawer (no fake transactions created).
 * RBAC Guard: Strictly blocks STAFF.
 */
export async function markDayAsShopClosed(
  data: {
    date: string; // YYYY-MM-DD (preferred) or ISO string
    openingBalance?: number;
    reason?: string;
    closedByRole?: string;
  },
  userRole?: string
) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot mark days as Shop Closed.');
  }

  try {
    const rawDate = data.date?.trim();
    if (!rawDate) {
      return { success: false, error: 'Please select a valid date.' };
    }

    // Parse YYYY-MM-DD strictly in local time to prevent UTC timezone day shifts
    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
    const parsedDate = ymdMatch
      ? new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]), 0, 0, 0, 0)
      : new Date(rawDate);

    if (isNaN(parsedDate.getTime())) {
      return { success: false, error: 'Invalid date selected.' };
    }

    const { start, end, normalized } = getDayBounds(parsedDate);
    const openingBalance = roundMoney(Number(data.openingBalance) || 0);
    if (isNaN(openingBalance) || openingBalance < 0) {
      return { success: false, error: 'Opening float must be ₹0 or greater.' };
    }

    const closedReason = data.reason?.trim() || null;
    const roleToStore = data.closedByRole || userRole || 'ADMIN';
    const scope = await getScopeWhere();

    // Refuse to mark CLOSED if the day already contains real sales, settlements, or expenses
    const [txCount, expenseCount, settlementCount, existing] = await Promise.all([
      prisma.transaction.count({
        where: { ...scope, isVoid: false, createdAt: { gte: start, lte: end } },
      }),
      prisma.expense.count({
        where: { ...scope, createdAt: { gte: start, lte: end } },
      }),
      prisma.udharSettlement.count({
        where: { ...scope, settledAt: { gte: start, lte: end } },
      }),
      prisma.dailyLedger.findFirst({
        where: { ...scope, date: { gte: start, lte: end } },
      }),
    ]);

    if (txCount > 0 || expenseCount > 0 || settlementCount > 0) {
      return {
        success: false,
        error:
          'This date already has recorded sales, Udhar recoveries, or expenses and cannot be marked as Shop Closed / Holiday.',
      };
    }

    const ledgerData = {
      openingBalance,
      totalCash: 0,
      totalUPI: 0,
      totalSales: 0,
      totalExpenses: 0,
      netExpectedCash: openingBalance, // Preserve Opening Float = Net Cash in Drawer
      totalReceivables: 0,
      isManualEntry: false,
      isShopClosed: true,
      closedReason,
      closedByRole: roleToStore,
    };

    const savedLedger = existing
      ? await prisma.dailyLedger.update({
          where: { id: existing.id },
          data: ledgerData,
        })
      : await prisma.dailyLedger.create({
          data: {
            date: normalized,
            ...ledgerData,
            isDemo: scope.isDemo,
          },
        });

    revalidatePath('/daily-sales');
    revalidatePath('/quick-sale');
    revalidatePath('/');

    return { success: true, ledger: savedLedger };
  } catch (error: unknown) {
    console.error('markDayAsShopClosed error:', error);
    const message = error instanceof Error ? error.message : 'Failed to mark day as Shop Closed.';
    if (message.includes('403')) throw error;
    return { success: false, error: message };
  }
}

/**
 * Alias for closeDayEndLedger
 */
export const closeDayRegister = closeDayEndLedger;

/**
 * Fetch detailed sales and expenses for a specific historical date
 * Used for the on-demand expandable accordion in Day-End Closing History
 * RBAC Guard: Admin & Manager only
 */
export async function getDailyLedgerDetails(date: string | Date, userRole?: string) {
  if (userRole === 'STAFF' || userRole === 'Staff') {
    throw new Error('403 Forbidden: Staff role cannot view detailed ledger history.');
  }

  try {
    const targetDate = new Date(date);
    const { start, end } = getDayBounds(targetDate);
    const scope = await getScopeWhere();

    const [transactions, expenses, settlements] = await Promise.all([
      prisma.transaction.findMany({
        where: {
          ...scope,
          createdAt: {
            gte: start,
            lte: end,
          },
        },
        include: {
          settlements: {
            orderBy: { settledAt: 'desc' },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.expense.findMany({
        where: {
          ...scope,
          createdAt: {
            gte: start,
            lte: end,
          },
        },
        include: {
          addedBy: {
            select: { name: true, email: true, role: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.udharSettlement.findMany({
        where: {
          ...scope,
          settledAt: {
            gte: start,
            lte: end,
          },
        },
        include: {
          transaction: {
            select: {
              id: true,
              customerName: true,
              customerPhone: true,
              note: true,
            },
          },
        },
        orderBy: { settledAt: 'asc' },
      }),
    ]);

    return {
      success: true,
      transactions,
      expenses,
      settlements,
    };
  } catch (error: any) {
    console.error('getDailyLedgerDetails error:', error);
    if (error.message?.includes('403')) throw error;
    return {
      success: false,
      error: error.message || 'Failed to fetch ledger details',
      transactions: [],
      expenses: [],
      settlements: [],
    };
  }
}
