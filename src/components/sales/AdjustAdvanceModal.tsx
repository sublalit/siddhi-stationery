'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Banknote,
  QrCode,
  ArrowLeftRight,
  Phone,
  MessageCircle,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Package,
  Search,
  Minus,
  Plus,
  AlertTriangle,
  Wallet,
} from 'lucide-react';
import {
  adjustAdvanceOrder,
  getQuickSaleProducts,
  type QuickSaleProductOption,
  type TransactionPaymentModeType,
} from '@/lib/actions/sales';
import {
  buildCallHref,
  buildWhatsAppReminderUrl,
  formatSplitMoney,
  resolveTransactionSplit,
  type UdharTransactionLike,
} from '@/lib/udharHelpers';
import {
  applyQuickSaleStockUpdates,
  readQuickSaleProductsCache,
  refreshQuickSaleProductsCache,
} from '@/lib/quickSaleProductCache';

interface AdjustAdvanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: UdharTransactionLike | null;
  userRole?: string;
  onSuccess: (result?: {
    adjustmentTx?: unknown;
    delta?: number;
    stockUpdates?: Array<{ productId: string; remainingStock: number }>;
  }) => Promise<void> | void;
}

export default function AdjustAdvanceModal({
  isOpen,
  onClose,
  record,
  userRole,
  onSuccess,
}: AdjustAdvanceModalProps) {
  if (!isOpen || !record) return null;

  return (
    <AdjustAdvanceModalContent
      key={`${record.id}-${record.paymentStatus ?? 'ADVANCE_OPEN'}`}
      record={record}
      userRole={userRole}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function AdjustAdvanceModalContent({
  record,
  userRole,
  onClose,
  onSuccess,
}: {
  record: UdharTransactionLike;
  userRole?: string;
  onClose: () => void;
  onSuccess: AdjustAdvanceModalProps['onSuccess'];
}) {
  const advanceAmount = Number((Number(record.amount) || 0).toFixed(2));
  const origSplit = resolveTransactionSplit(record);

  const [finalBillInput, setFinalBillInput] = useState(String(advanceAmount));
  const [paymentMode, setPaymentMode] = useState<TransactionPaymentModeType>('CASH');
  const [splitCashInput, setSplitCashInput] = useState('');
  const [splitUpiInput, setSplitUpiInput] = useState('');
  const [note, setNote] = useState(record.note || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Optional products to deduct stock on delivery
  const [productOptions, setProductOptions] = useState<QuickSaleProductOption[]>(() => {
    const cached = readQuickSaleProductsCache();
    return cached.products ?? [];
  });
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [cartItems, setCartItems] = useState<
    Array<{ product: QuickSaleProductOption; quantity: number }>
  >([]);
  const [productQuery, setProductQuery] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const cached = readQuickSaleProductsCache();
    if (cached.products && cached.products.length > 0 && !cached.isStale) {
      return;
    }
    const load = async () => {
      try {
        if (!cached.products || cached.products.length === 0) {
          setLoadingProducts(true);
        }
        const fresh = await refreshQuickSaleProductsCache(getQuickSaleProducts);
        if (active && fresh) {
          setProductOptions(fresh);
        }
      } catch (err) {
        console.error('Failed to load products for advance adjustment:', err);
      } finally {
        if (active) setLoadingProducts(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowProductDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const parsedFinalBill = finalBillInput.trim() === '' ? NaN : parseFloat(finalBillInput);
  const hasValidBill = !isNaN(parsedFinalBill) && parsedFinalBill >= 0;
  const netDelta = hasValidBill ? Number((parsedFinalBill - advanceAmount).toFixed(2)) : 0;
  const isCollect = hasValidBill && netDelta > 0;
  const isRefund = hasValidBill && netDelta < 0;
  const absDelta = Math.abs(netDelta);

  const parsedSplitCash = splitCashInput.trim() === '' ? NaN : parseFloat(splitCashInput);
  const parsedSplitUpi = splitUpiInput.trim() === '' ? NaN : parseFloat(splitUpiInput);
  const isSplitValid =
    isCollect &&
    paymentMode === 'SPLIT' &&
    !isNaN(parsedSplitCash) &&
    !isNaN(parsedSplitUpi) &&
    parsedSplitCash > 0 &&
    parsedSplitUpi > 0 &&
    Math.abs(parsedSplitCash + parsedSplitUpi - netDelta) <= 0.01;

  const insufficientItem = cartItems.find((i) => i.product.currentStock < i.quantity);

  const callHref = buildCallHref(record.customerPhone);
  const waHref = buildWhatsAppReminderUrl(record);
  const advanceDate = new Date(record.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const normalizedQuery = productQuery.trim().toLowerCase();
  const filteredProducts = productOptions.filter((p) => {
    if (!normalizedQuery) return true;
    return (
      p.name.toLowerCase().includes(normalizedQuery) ||
      p.sku.toLowerCase().includes(normalizedQuery) ||
      (p.barcode ? p.barcode.toLowerCase().includes(normalizedQuery) : false)
    );
  });

  const cartTotal = Number(
    cartItems
      .reduce((sum, item) => sum + (Number(item.product.sellingPrice) || 0) * item.quantity, 0)
      .toFixed(2)
  );

  const handleAddProduct = (product: QuickSaleProductOption) => {
    setCartItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      const next = existing
        ? prev.map((i) => {
            if (i.product.id !== product.id) return i;
            const maxAllowed = i.product.currentStock > 0 ? i.product.currentStock : i.quantity;
            return { ...i, quantity: Math.min(maxAllowed, i.quantity + 1) };
          })
        : [...prev, { product, quantity: 1 }];
      const nextTotal = next.reduce(
        (sum, item) => sum + (Number(item.product.sellingPrice) || 0) * item.quantity,
        0
      );
      if (nextTotal > 0) setFinalBillInput(String(Number(nextTotal.toFixed(2))));
      return next;
    });
    setProductQuery('');
    setShowProductDropdown(false);
    setErrorMsg(null);
  };

  const handleQtyChange = (productId: string, nextQtyRaw: number) => {
    const safeQty = Math.max(1, Math.floor(nextQtyRaw || 1));
    setCartItems((prev) => {
      const next = prev.map((i) => (i.product.id === productId ? { ...i, quantity: safeQty } : i));
      const nextTotal = next.reduce(
        (sum, item) => sum + (Number(item.product.sellingPrice) || 0) * item.quantity,
        0
      );
      if (nextTotal > 0) setFinalBillInput(String(Number(nextTotal.toFixed(2))));
      return next;
    });
  };

  const handleRemoveProduct = (productId: string) => {
    setCartItems((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const handleSplitCashChange = (raw: string) => {
    setSplitCashInput(raw);
    setErrorMsg(null);
    if (raw.trim() === '') {
      setSplitUpiInput('');
      return;
    }
    const c = parseFloat(raw);
    if (!isNaN(c) && c >= 0 && isCollect) {
      const rem = Number((netDelta - c).toFixed(2));
      setSplitUpiInput(rem >= 0 ? String(rem) : '');
    }
  };

  const handleSplitUpiChange = (raw: string) => {
    setSplitUpiInput(raw);
    setErrorMsg(null);
    if (raw.trim() === '') {
      setSplitCashInput('');
      return;
    }
    const u = parseFloat(raw);
    if (!isNaN(u) && u >= 0 && isCollect) {
      const rem = Number((netDelta - u).toFixed(2));
      setSplitCashInput(rem >= 0 ? String(rem) : '');
    }
  };

  const handleSplitHalf = () => {
    if (!isCollect) return;
    const halfCash = Number((netDelta / 2).toFixed(2));
    const halfUpi = Number((netDelta - halfCash).toFixed(2));
    setSplitCashInput(String(halfCash));
    setSplitUpiInput(String(halfUpi));
  };

  const effectiveMode: TransactionPaymentModeType =
    isRefund && paymentMode === 'SPLIT' ? 'CASH' : paymentMode;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!hasValidBill) {
      setErrorMsg('Enter a valid final bill amount (₹0 or greater).');
      return;
    }
    if (insufficientItem) {
      setErrorMsg(
        `Insufficient stock for ${insufficientItem.product.name} (${insufficientItem.product.currentStock} ${insufficientItem.product.unit} left).`
      );
      return;
    }
    if (isCollect && effectiveMode === 'SPLIT' && !isSplitValid) {
      setErrorMsg(
        `Split Cash + UPI must both be > ₹0 and equal ${formatSplitMoney(netDelta)}.`
      );
      return;
    }

    try {
      setSubmitting(true);
      const res = await adjustAdvanceOrder({
        advanceTransactionId: record.id,
        finalBillAmount: Number(parsedFinalBill.toFixed(2)),
        paymentMode: effectiveMode,
        cashAmount: isCollect && effectiveMode === 'SPLIT' ? Number(parsedSplitCash.toFixed(2)) : undefined,
        upiAmount:
          isCollect && effectiveMode === 'SPLIT'
            ? Number((netDelta - Number(parsedSplitCash.toFixed(2))).toFixed(2))
            : undefined,
        note: note.trim() || undefined,
        items:
          cartItems.length > 0
            ? cartItems.map((i) => ({ productId: i.product.id, quantity: i.quantity }))
            : undefined,
        performedBy: userRole,
      });

      if (!res.success) {
        setErrorMsg(res.error || 'Failed to complete advance order.');
        return;
      }

      if (res.stockUpdates && res.stockUpdates.length > 0) {
        applyQuickSaleStockUpdates(
          res.stockUpdates.map((u) => ({
            productId: u.productId,
            remainingStock: u.remainingStock,
          }))
        );
      }

      await onSuccess({
        adjustmentTx: res.transaction,
        delta: res.delta,
        stockUpdates: res.stockUpdates,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to complete advance order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-teal-700 via-teal-600 to-cyan-600 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/20 shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold leading-tight truncate">
                Adjust / Complete Advance Order
              </h3>
              <p className="text-[11px] text-teal-100 truncate">
                {record.customerName || 'Customer'} • Deposit {advanceDate}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors shrink-0 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
          {/* Customer & Original Advance Summary */}
          <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-extrabold text-slate-900 truncate">
                  {record.customerName || 'Customer'}
                </p>
                {record.customerPhone && (
                  <p className="text-[11px] text-slate-600 font-mono">{record.customerPhone}</p>
                )}
              </div>
              {record.customerPhone && (callHref || waHref) && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {callHref && (
                    <a
                      href={callHref}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
                    >
                      <Phone className="w-3 h-3 text-emerald-600" />
                      Call
                    </a>
                  )}
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold"
                    >
                      <MessageCircle className="w-3 h-3" />
                      WhatsApp
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-teal-200/80">
              <span className="text-[11px] text-teal-900 font-semibold">
                Original Advance Paid ({advanceDate}):
              </span>
              <span className="font-mono font-black text-sm text-teal-950">
                {formatSplitMoney(advanceAmount)}{' '}
                <span className="text-[10px] font-bold text-teal-700">
                  {record.paymentMode === 'SPLIT'
                    ? `(${formatSplitMoney(origSplit.cash)} Cash + ${formatSplitMoney(origSplit.upi)} UPI)`
                    : `(${record.paymentMode})`}
                </span>
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Optional Products to Deduct Stock on Delivery */}
          <div className="space-y-2" ref={dropdownRef}>
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-teal-600" />
                <span>Deliver Products (Optional — deducts stock)</span>
              </label>
              {loadingProducts && (
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading...
                </span>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productQuery}
                onFocus={() => setShowProductDropdown(true)}
                onChange={(e) => {
                  setProductQuery(e.target.value);
                  setShowProductDropdown(true);
                }}
                placeholder="Search product by name, SKU, or barcode..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-teal-500 text-xs text-slate-800 focus:outline-none"
                autoComplete="off"
              />
              {showProductDropdown && (
                <div className="absolute left-0 right-0 top-full mt-1 z-40 bg-white rounded-xl shadow-xl border border-slate-200 py-1 max-h-44 overflow-y-auto">
                  {filteredProducts.length === 0 ? (
                    <div className="px-3 py-2.5 text-slate-400 text-center">
                      No matching products found.
                    </div>
                  ) : (
                    filteredProducts.slice(0, 25).map((prod) => (
                      <button
                        key={prod.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleAddProduct(prod);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-teal-50 flex items-center justify-between gap-2 border-b last:border-b-0 border-slate-50 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 truncate">{prod.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">{prod.sku}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-bold text-teal-700">
                            ₹{Number(prod.sellingPrice).toFixed(2)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {prod.currentStock} {prod.unit}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {cartItems.length > 0 && (
              <div className="rounded-xl bg-teal-50/50 border border-teal-200 divide-y divide-teal-200/60">
                {cartItems.map(({ product, quantity }) => {
                  const exceeds = product.currentStock < quantity;
                  return (
                    <div key={product.id} className="p-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 truncate">{product.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {product.sku} • {product.currentStock} left • ₹
                          {(Number(product.sellingPrice) * quantity).toFixed(2)}
                        </div>
                        {exceeds && (
                          <div className="text-[10px] font-bold text-red-600 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Not enough stock
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="inline-flex items-center bg-white border border-teal-200 rounded-lg overflow-hidden">
                          <button
                            type="button"
                            onClick={() => handleQtyChange(product.id, quantity - 1)}
                            disabled={quantity <= 1}
                            className="p-1 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-7 text-center font-black text-[11px]">{quantity}</span>
                          <button
                            type="button"
                            onClick={() => handleQtyChange(product.id, quantity + 1)}
                            disabled={product.currentStock > 0 && quantity >= product.currentStock}
                            className="p-1 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveProduct(product.id)}
                          className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <div className="px-2.5 py-1.5 text-[10px] font-bold text-teal-800 flex items-center justify-between">
                  <span>Cart Total: ₹{cartTotal.toFixed(2)}</span>
                  <button
                    type="button"
                    onClick={() => setFinalBillInput(String(cartTotal))}
                    className="underline cursor-pointer"
                  >
                    Use as Final Bill
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Final Bill Input */}
          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] block">
              Final Bill Amount (₹) *
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold text-base">
                ₹
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                required
                value={finalBillInput}
                onChange={(e) => setFinalBillInput(e.target.value)}
                className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-slate-300 text-lg font-black text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Live Auto-Calculated Net Delta Banner */}
          {hasValidBill && (
            <div
              className={`p-3.5 rounded-xl border space-y-1 ${
                isCollect
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : isRefund
                    ? 'bg-rose-50 border-rose-200 text-rose-950'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wider text-[10px]">
                  {isCollect
                    ? 'Remaining Balance to Collect'
                    : isRefund
                      ? 'Excess Advance to Refund'
                      : 'Net Balance'}
                </span>
                <span className="font-mono font-black text-base">
                  {isCollect
                    ? `+${formatSplitMoney(netDelta)}`
                    : isRefund
                      ? `-${formatSplitMoney(absDelta)}`
                      : '₹0.00 (Even)'}
                </span>
              </div>
              <p className="text-[11px] opacity-85">
                Final Bill {formatSplitMoney(parsedFinalBill)} − Advance{' '}
                {formatSplitMoney(advanceAmount)} ={' '}
                <strong>
                  {isCollect
                    ? `${formatSplitMoney(netDelta)} collected today`
                    : isRefund
                      ? `${formatSplitMoney(absDelta)} refunded today`
                      : 'no extra payment today'}
                </strong>
                .
              </p>
            </div>
          )}

          {/* Delta Payment Mode Selector (Only when collecting or refunding) */}
          {(isCollect || isRefund) && (
            <div className="space-y-2">
              <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] block">
                {isCollect ? 'Collection Mode for Balance *' : 'Refund Payout Mode *'}
              </label>
              <div className={`grid gap-2 ${isCollect ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => setPaymentMode('CASH')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border font-bold cursor-pointer ${
                    effectiveMode === 'CASH'
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  <span>Cash</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('UPI')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border font-bold cursor-pointer ${
                    effectiveMode === 'UPI'
                      ? 'bg-[#00aeef] border-[#00aeef] text-white shadow-sm'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-cyan-50'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  <span>UPI</span>
                </button>
                {isCollect && (
                  <button
                    type="button"
                    onClick={() => setPaymentMode('SPLIT')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border font-bold cursor-pointer ${
                      effectiveMode === 'SPLIT'
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-indigo-50'
                    }`}
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                    <span>Split</span>
                  </button>
                )}
              </div>

              {isCollect && effectiveMode === 'SPLIT' && (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-indigo-900">
                      Split {formatSplitMoney(netDelta)} (Cash + UPI)
                    </span>
                    <button
                      type="button"
                      onClick={handleSplitHalf}
                      className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 font-bold cursor-pointer"
                    >
                      50 / 50
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      placeholder="Cash ₹"
                      value={splitCashInput}
                      onChange={(e) => handleSplitCashChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-white font-bold text-slate-900 focus:outline-none"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      placeholder="UPI ₹"
                      value={splitUpiInput}
                      onChange={(e) => handleSplitUpiChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-sky-300 bg-white font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Optional Order Note */}
          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] block">
              Completion Note (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Class 9 Book Set delivered"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
            />
          </div>

          <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
            Original advance of <strong>{formatSplitMoney(advanceAmount)}</strong> stays on{' '}
            {advanceDate}. Only the net delta ({isCollect ? `+${formatSplitMoney(netDelta)}` : isRefund ? `-${formatSplitMoney(absDelta)}` : '₹0'})
            is recorded today so revenue is never double-counted.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                !hasValidBill ||
                Boolean(insufficientItem) ||
                (isCollect && effectiveMode === 'SPLIT' && !isSplitValid)
              }
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 text-white font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {submitting
                  ? 'Completing...'
                  : isCollect
                    ? `Complete & Collect ${formatSplitMoney(netDelta)}`
                    : isRefund
                      ? `Complete & Refund ${formatSplitMoney(absDelta)}`
                      : 'Complete Order (₹0 Delta)'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
