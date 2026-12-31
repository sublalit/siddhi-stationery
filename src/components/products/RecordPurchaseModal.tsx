'use client';

import React, { useState, useEffect } from 'react';
import { X, Wallet } from 'lucide-react';
import {
  PAYMENT_SOURCE_OPTIONS,
  getPaymentSourceMeta,
  type PaymentSourceType,
} from '@/lib/paymentSourceHelpers';

interface RecordPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  product?: any;
  products?: any[];
  onSave: (
    productId: string,
    quantity: number,
    costPrice: number,
    supplier?: string,
    paymentSource?: PaymentSourceType
  ) => Promise<void>;
}

export default function RecordPurchaseModal({
  isOpen,
  onClose,
  product,
  products = [],
  onSave,
}: RecordPurchaseModalProps) {
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [quantity, setQuantity] = useState('1');
  const [costPrice, setCostPrice] = useState('0');
  const [supplier, setSupplier] = useState('');
  const [paymentSource, setPaymentSource] = useState<PaymentSourceType>('DRAWER_CASH');
  const [usePackHelper, setUsePackHelper] = useState(false);
  const [packsCount, setPacksCount] = useState('1');
  const [unitsPerPack, setUnitsPerPack] = useState('1');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const active = product || products[0];
    if (active) {
      setSelectedProductId(active._id || '');
      setCostPrice(active.costPrice ? String(active.costPrice) : '0');
      setUnitsPerPack(String(Math.max(1, Number(active.unitsPerPack) || 1)));
    }
    if (isOpen) {
      setQuantity('1');
      setPacksCount('1');
      setUsePackHelper(false);
      setPaymentSource('DRAWER_CASH');
    }
  }, [product, products, isOpen]);

  if (!isOpen) return null;

  const effectiveUnits = usePackHelper
    ? Math.max(1, (Number(packsCount) || 1) * (Number(unitsPerPack) || 1))
    : Math.max(0, Number(quantity) || 0);
  const purchaseTotal = Math.max(0, effectiveUnits * (Number(costPrice) || 0));
  const selectedSourceMeta = getPaymentSourceMeta(paymentSource);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = selectedProductId || product?._id;
    if (!targetId) return;

    try {
      setLoading(true);
      await onSave(targetId, effectiveUnits, Number(costPrice), supplier, paymentSource);
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150 relative">
        
        {/* Top Header matching Image 4 */}
        <div className="flex items-center justify-between pb-3">
          <h3 className="text-base font-bold text-slate-900">Record Purchase</h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inner Card Block matching Image 4 */}
        <div className="p-5 rounded-2xl border border-slate-200/80 bg-white space-y-4 my-2">
          <h4 className="text-lg font-extrabold text-slate-900">Record New Purchase</h4>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Product Dropdown */}
            <div>
              <label className="block font-semibold text-slate-800 mb-1">Product</label>
              <select
                value={selectedProductId}
                onChange={(e) => {
                  setSelectedProductId(e.target.value);
                  const p = products.find((item) => item._id === e.target.value);
                  if (p) setCostPrice(String(p.costPrice || 0));
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-300 text-slate-700 bg-white font-medium"
              >
                {products.length > 0 ? (
                  products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))
                ) : (
                  <option value={product?._id}>{product?.name || 'Select a product'}</option>
                )}
              </select>
            </div>

            {/* Quantity & Purchase Price Grid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-slate-800">Quantity &amp; Price</label>
                <button
                  type="button"
                  onClick={() => setUsePackHelper((prev) => !prev)}
                  className="text-[11px] font-bold text-[#0284c7] hover:underline cursor-pointer"
                >
                  {usePackHelper ? 'Enter loose units directly' : '+ Pack-to-Loose Helper'}
                </button>
              </div>
              {usePackHelper ? (
                <div className="p-2.5 rounded-xl bg-cyan-50/70 border border-cyan-200 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Boxes / Packs / Reams
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={packsCount}
                        onChange={(e) => setPacksCount(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-cyan-300 bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Units per Pack
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={unitsPerPack}
                        onChange={(e) => setUnitsPerPack(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-cyan-300 bg-white font-bold"
                      />
                    </div>
                  </div>
                  <div className="text-[11px] font-bold text-cyan-900 font-mono">
                    Adds {effectiveUnits} loose units to stock
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Quantity (loose units)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:outline-none focus:border-[#00aeef]"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-800 mb-1">Cost Price per Loose Unit (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:outline-none focus:border-[#00aeef]"
                />
              </div>
            </div>

            {/* Supplier Input */}
            <div>
              <label className="block font-semibold text-slate-800 mb-1">Supplier</label>
              <input
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Enter supplier name"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:outline-none focus:border-[#00aeef]"
              />
            </div>

            {/* Paid From (Payment Source) */}
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center justify-between font-semibold text-slate-800">
                <span className="flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#00aeef]" />
                  <span>Paid From (Payment Source)</span>
                </span>
                <span className="font-mono font-extrabold text-slate-900">
                  Total: ₹{purchaseTotal.toFixed(2)}
                </span>
              </label>
              <div className="space-y-1.5">
                {PAYMENT_SOURCE_OPTIONS.map((opt) => {
                  const active = paymentSource === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPaymentSource(opt.value)}
                      className={`w-full text-left px-3 py-2 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                        active
                          ? 'bg-cyan-50 border-[#00aeef] ring-1 ring-cyan-200'
                          : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-[11px]">{opt.label}</div>
                        <div className="text-[10px] text-slate-500">{opt.description}</div>
                      </div>
                      <span
                        className={`mt-0.5 w-3.5 h-3.5 rounded-full border-2 shrink-0 flex items-center justify-center ${
                          active ? 'border-[#00aeef]' : 'border-slate-300'
                        }`}
                      >
                        {active && <span className="w-1.5 h-1.5 rounded-full bg-[#00aeef]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-500">
                {selectedSourceMeta.deductsFromDrawer
                  ? `₹${purchaseTotal.toFixed(2)} will be deducted from today's Shop Drawer (Galla Cash).`
                  : `Drawer cash stays untouched. ₹${purchaseTotal.toFixed(2)} is tracked under Paid from Home / Owner Funds.`}
              </p>
            </div>
          </form>
        </div>

        {/* Footer Actions matching Image 4 */}
        <div className="grid grid-cols-2 gap-3 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl border border-slate-200 bg-white font-bold text-slate-800 text-xs hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="py-2.5 px-4 rounded-xl bg-[#00aeef] hover:bg-[#0284c7] text-white font-bold text-xs shadow-xs transition-colors disabled:opacity-50"
          >
            {loading ? 'Recording...' : 'Record Purchase'}
          </button>
        </div>

      </div>
    </div>
  );
}
