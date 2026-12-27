'use client';

import React, { useState } from 'react';
import { X, PackagePlus, Loader2, AlertCircle, Check } from 'lucide-react';
import {
  createProductFromNeedItem,
  type InventorySuggestionItem,
  type NeedListStockSyncResult,
  type SimpleCatalogOption,
} from '@/lib/actions/needList';
import type { NeedItemDTO } from '@/lib/exportNeedList';
import {
  generateProductSku,
  parseNeedQuantity,
  PRODUCT_UNIT_OPTIONS,
} from '@/lib/needListHelpers';

interface AddNeedItemToProductModalProps {
  isOpen: boolean;
  item: NeedItemDTO | null;
  categories: SimpleCatalogOption[];
  vendors: SimpleCatalogOption[];
  userRole?: string;
  onClose: () => void;
  onSkipAndMarkPurchased: (item: NeedItemDTO) => Promise<void>;
  onCreated: (payload: {
    item: NeedItemDTO;
    stockSynced: NeedListStockSyncResult;
    suggestion: InventorySuggestionItem;
  }) => void;
}

export default function AddNeedItemToProductModal({
  isOpen,
  item,
  categories,
  vendors,
  userRole,
  onClose,
  onSkipAndMarkPurchased,
  onCreated,
}: AddNeedItemToProductModalProps) {
  if (!isOpen || !item) return null;

  return (
    <AddNeedItemToProductModalContent
      key={item.id}
      item={item}
      categories={categories}
      vendors={vendors}
      userRole={userRole}
      onClose={onClose}
      onSkipAndMarkPurchased={onSkipAndMarkPurchased}
      onCreated={onCreated}
    />
  );
}

function AddNeedItemToProductModalContent({
  item,
  categories,
  vendors,
  userRole,
  onClose,
  onSkipAndMarkPurchased,
  onCreated,
}: {
  item: NeedItemDTO;
  categories: SimpleCatalogOption[];
  vendors: SimpleCatalogOption[];
  userRole?: string;
  onClose: () => void;
  onSkipAndMarkPurchased: (item: NeedItemDTO) => Promise<void>;
  onCreated: (payload: {
    item: NeedItemDTO;
    stockSynced: NeedListStockSyncResult;
    suggestion: InventorySuggestionItem;
  }) => void;
}) {
  const parsed = parseNeedQuantity(item.quantityUnit);
  const noteLower = (item.categoryNote || '').toLowerCase();
  const matchedCategory =
    noteLower && categories.find((c) => c.name.toLowerCase().includes(noteLower));
  const matchedVendor =
    noteLower && vendors.find((v) => v.name.toLowerCase().includes(noteLower));

  const [name, setName] = useState(item.itemName);
  const [sku, setSku] = useState(() => generateProductSku(item.itemName));
  const [initialStock, setInitialStock] = useState(String(parsed.quantity));
  const [unit, setUnit] = useState(parsed.unit);
  const [categoryId, setCategoryId] = useState(
    (matchedCategory && matchedCategory.id) || categories[0]?.id || ''
  );
  const [vendorId, setVendorId] = useState((matchedVendor && matchedVendor.id) || '');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [description, setDescription] = useState(item.categoryNote || '');
  const [saving, setSaving] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Product name is required.');
      return;
    }
    if (!sku.trim()) {
      setErrorMsg('SKU code is required.');
      return;
    }
    if (!categoryId) {
      setErrorMsg('Please select a category.');
      return;
    }

    try {
      setSaving(true);
      const res = await createProductFromNeedItem({
        needItemId: item.id,
        name: name.trim(),
        sku: sku.trim(),
        categoryId,
        vendorId: vendorId || null,
        initialStock: Math.max(0, Math.round(Number(initialStock) || 0)),
        sellingPrice: Math.max(0, Number(sellingPrice) || 0),
        costPrice: Math.max(0, Number(costPrice) || 0),
        unit,
        description: description.trim(),
        performedBy: userRole || 'Admin User',
      });

      if (!res.success || !res.item || !res.stockSynced || !res.suggestion) {
        setErrorMsg(res.error || 'Failed to add product to catalog.');
        return;
      }

      onCreated({
        item: res.item,
        stockSynced: res.stockSynced,
        suggestion: res.suggestion,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add product.');
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    try {
      setSkipping(true);
      await onSkipAndMarkPurchased(item);
      onClose();
    } finally {
      setSkipping(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add Need List item to Products"
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#00aeef] to-[#0284c7] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/20 shrink-0">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold leading-tight truncate">
                Add to Products Catalog
              </h3>
              <p className="text-[11px] text-cyan-100 truncate">
                &ldquo;{item.itemName}&rdquo; is not linked to an existing product
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 text-white shrink-0 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#00aeef]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
                Initial Stock *
              </label>
              <input
                type="number"
                min="0"
                required
                value={initialStock}
                onChange={(e) => setInitialStock(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-slate-900 focus:outline-none focus:border-[#00aeef]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
                Unit
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#00aeef]"
              >
                {PRODUCT_UNIT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
                SKU *
              </label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-mono text-slate-900 focus:outline-none focus:border-[#00aeef]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
                Category *
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#00aeef]"
              >
                {categories.length === 0 ? (
                  <option value="">No categories found</option>
                ) : (
                  categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
                Vendor (Optional)
              </label>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#00aeef]"
              >
                <option value="">-- Select Vendor --</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
                Selling Price (₹, Opt.)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold text-slate-900 focus:outline-none focus:border-[#00aeef]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
                Cost Price (₹, Opt.)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold text-slate-900 focus:outline-none focus:border-[#00aeef]"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-600 uppercase text-[10px] tracking-wider mb-1">
              Category / Supplier Note
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Delhi supplier"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-800 focus:outline-none focus:border-[#00aeef]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleSkip}
              disabled={saving || skipping}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer disabled:opacity-50"
            >
              {skipping ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Only Mark Purchased</span>
            </button>

            <button
              type="submit"
              disabled={saving || skipping || categories.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#00aeef] to-[#0284c7] text-white font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PackagePlus className="w-3.5 h-3.5" />
              )}
              <span>{saving ? 'Adding...' : 'Add & Mark Purchased'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
