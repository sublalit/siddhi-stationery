'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Home,
  ChevronRight,
  ClipboardList,
  Plus,
  Check,
  Pencil,
  Trash2,
  X,
  Flame,
  Copy,
  FileText,
  RefreshCw,
  Loader2,
  Package,
  AlertCircle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import {
  createNeedItem,
  toggleNeedItemPurchased,
  updateNeedItem,
  deleteNeedItem,
  clearPurchasedNeedItems,
  getNeedListData,
  type InventorySuggestionItem,
  type SimpleCatalogOption,
} from '@/lib/actions/needList';
import { useAuth } from '@/lib/authContext';
import AddNeedItemToProductModal from '@/components/need-list/AddNeedItemToProductModal';
import {
  exportNeedListToPdf,
  formatNeedListForWhatsApp,
  type NeedItemDTO,
  type NeedPriorityType,
} from '@/lib/exportNeedList';

type FilterTab = 'PENDING' | 'URGENT' | 'PURCHASED' | 'ALL';

const QUICK_UNIT_SUFFIXES = ['pcs', 'boxes', 'packs', 'reams', 'bundles'] as const;

interface NeedListClientViewProps {
  initialItems: NeedItemDTO[];
  suggestions: InventorySuggestionItem[];
  categories?: SimpleCatalogOption[];
  vendors?: SimpleCatalogOption[];
  initialError?: string | null;
}

function sortNeedItems(items: NeedItemDTO[]): NeedItemDTO[] {
  return [...items].sort((a, b) => {
    if (a.isPurchased !== b.isPurchased) {
      return a.isPurchased ? 1 : -1;
    }
    if (!a.isPurchased && a.priority !== b.priority) {
      return a.priority === 'URGENT' ? -1 : 1;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export default function NeedListClientView({
  initialItems,
  suggestions: initialSuggestions,
  categories: initialCategories = [],
  vendors: initialVendors = [],
  initialError = null,
}: NeedListClientViewProps) {
  const { role } = useAuth();
  const [items, setItems] = useState<NeedItemDTO[]>(() => sortNeedItems(initialItems));
  const [suggestions, setSuggestions] = useState<InventorySuggestionItem[]>(initialSuggestions);
  const [categories, setCategories] = useState<SimpleCatalogOption[]>(initialCategories);
  const [vendors, setVendors] = useState<SimpleCatalogOption[]>(initialVendors);
  const [activeFilter, setActiveFilter] = useState<FilterTab>('PENDING');
  const [syncOnPurchased, setSyncOnPurchased] = useState(true);
  const [productModalItem, setProductModalItem] = useState<NeedItemDTO | null>(null);

  // Quick Add Form State
  const [itemName, setItemName] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [quantityUnit, setQuantityUnit] = useState('');
  const [categoryNote, setCategoryNote] = useState('');
  const [priority, setPriority] = useState<NeedPriorityType>('NORMAL');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [submitting, setSubmitting] = useState(false);

  // Inline Edit Quantity State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingQty, setEditingQty] = useState('');
  const [savingEditId, setSavingEditId] = useState<string | null>(null);

  // Row / Action Loading & Feedback State
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearingPurchased, setClearingPurchased] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const itemInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);

  const filteredSuggestions = useMemo(() => {
    const query = itemName.trim().toLowerCase();
    if (!query) return suggestions.slice(0, 6);
    return suggestions
      .filter(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          s.sku.toLowerCase().includes(query) ||
          (s.categoryName && s.categoryName.toLowerCase().includes(query))
      )
      .slice(0, 8);
  }, [itemName, suggestions]);

  const counts = useMemo(() => {
    let pending = 0;
    let urgent = 0;
    let purchased = 0;
    for (const item of items) {
      if (item.isPurchased) {
        purchased++;
      } else {
        pending++;
        if (item.priority === 'URGENT') urgent++;
      }
    }
    return { pending, urgent, purchased, all: items.length };
  }, [items]);

  const visibleItems = useMemo(() => {
    switch (activeFilter) {
      case 'PENDING':
        return items.filter((item) => !item.isPurchased);
      case 'URGENT':
        return items.filter((item) => !item.isPurchased && item.priority === 'URGENT');
      case 'PURCHASED':
        return items.filter((item) => item.isPurchased);
      case 'ALL':
      default:
        return items;
    }
  }, [items, activeFilter]);

  const showTransientSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => {
      setSuccessMsg((curr) => (curr === msg ? null : curr));
    }, 2500);
  };

  const handleSelectSuggestion = (suggestion: InventorySuggestionItem) => {
    setItemName(suggestion.name);
    setSelectedProductId(suggestion.id);
    if (!categoryNote.trim()) {
      const autoNote = [suggestion.categoryName, suggestion.vendorName]
        .filter(Boolean)
        .join(' · ');
      if (autoNote) setCategoryNote(autoNote);
    }
    setShowSuggestions(false);
    setHighlightedIndex(-1);
    qtyInputRef.current?.focus();
  };

  const handleAppendUnitSuffix = (suffix: string) => {
    const trimmed = quantityUnit.trim();
    if (!trimmed) {
      setQuantityUnit(`1 ${suffix}`);
    } else if (/^\d+(\.\d+)?$/.test(trimmed)) {
      setQuantityUnit(`${trimmed} ${suffix}`);
    } else {
      const parts = trimmed.split(/\s+/);
      if (/^\d+(\.\d+)?$/.test(parts[0])) {
        setQuantityUnit(`${parts[0]} ${suffix}`);
      } else {
        setQuantityUnit(`${trimmed} ${suffix}`);
      }
    }
    qtyInputRef.current?.focus();
  };

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      setErrorMsg(null);
      const res = await getNeedListData();
      if (res.success) {
        setItems(sortNeedItems(res.items));
        setSuggestions(res.suggestions);
        setCategories(res.categories);
        setVendors(res.vendors);
      } else {
        setErrorMsg(res.error || 'Failed to refresh need list');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to refresh need list');
    } finally {
      setRefreshing(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedName = itemName.trim();
    const trimmedQty = quantityUnit.trim();

    if (!trimmedName) {
      setErrorMsg('Please enter an item name.');
      itemInputRef.current?.focus();
      return;
    }

    if (!trimmedQty) {
      setErrorMsg('Please enter a quantity / unit (e.g., 10 pcs, 2 boxes).');
      qtyInputRef.current?.focus();
      return;
    }

    try {
      setSubmitting(true);
      const res = await createNeedItem({
        itemName: trimmedName,
        quantityUnit: trimmedQty,
        categoryNote: categoryNote.trim() || undefined,
        priority,
        productId: selectedProductId,
      });

      if (!res.success || !res.item) {
        setErrorMsg(res.error || 'Could not add item');
        return;
      }

      setItems((prev) => sortNeedItems([res.item!, ...prev]));
      setItemName('');
      setSelectedProductId(null);
      setQuantityUnit('');
      setCategoryNote('');
      setPriority('NORMAL');
      setShowSuggestions(false);
      if (activeFilter === 'PURCHASED') {
        setActiveFilter('PENDING');
      }
      showTransientSuccess(`Added "${res.item.itemName}" to Need List.`);
      itemInputRef.current?.focus();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add item');
    } finally {
      setSubmitting(false);
    }
  };

  const executeTogglePurchased = async (item: NeedItemDTO, nextValue: boolean, syncToProducts: boolean) => {
    setErrorMsg(null);
    setTogglingId(item.id);

    // Optimistic update
    setItems((prev) =>
      sortNeedItems(
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, isPurchased: nextValue } : entry
        )
      )
    );

    try {
      const res = await toggleNeedItemPurchased(item.id, nextValue, {
        syncToProducts,
        performedBy: role,
      });
      if (!res.success || !res.item) {
        // Revert on failure
        setItems((prev) =>
          sortNeedItems(
            prev.map((entry) =>
              entry.id === item.id ? { ...entry, isPurchased: item.isPurchased } : entry
            )
          )
        );
        setErrorMsg(res.error || 'Failed to update status');
      } else {
        setItems((prev) =>
          sortNeedItems(prev.map((entry) => (entry.id === item.id ? res.item! : entry)))
        );
        if (res.stockSynced) {
          const synced = res.stockSynced;
          setSuggestions((prev) =>
            prev.map((s) =>
              s.id === synced.productId ? { ...s, currentStock: synced.remainingStock } : s
            )
          );
          showTransientSuccess(
            `Marked purchased & restocked "${synced.productName}" (+${synced.addedQty} ${synced.unit} → ${synced.remainingStock} in stock).`
          );
        } else if (res.alreadySynced) {
          showTransientSuccess(
            `"${item.itemName}" marked purchased (inventory already synced — no duplicate added).`
          );
        }
      }
    } catch (err: unknown) {
      setItems((prev) =>
        sortNeedItems(
          prev.map((entry) =>
            entry.id === item.id ? { ...entry, isPurchased: item.isPurchased } : entry
          )
        )
      );
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setTogglingId(null);
    }
  };

  const handleTogglePurchased = async (item: NeedItemDTO) => {
    const nextValue = !item.isPurchased;

    // When ticking an UNLINKED, NOT-YET-SYNCED item while sync toggle is ON,
    // open compact "Add to Products" modal (user can add OR click "Only Mark Purchased").
    if (nextValue && syncOnPurchased && !item.productId && !item.stockSyncedAt) {
      setProductModalItem(item);
      return;
    }

    await executeTogglePurchased(
      item,
      nextValue,
      nextValue && syncOnPurchased && Boolean(item.productId) && !item.stockSyncedAt
    );
  };

  const handleTogglePriority = async (item: NeedItemDTO) => {
    const nextPriority: NeedPriorityType = item.priority === 'URGENT' ? 'NORMAL' : 'URGENT';
    setErrorMsg(null);
    setItems((prev) =>
      sortNeedItems(
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, priority: nextPriority } : entry
        )
      )
    );

    const res = await updateNeedItem(item.id, { priority: nextPriority });
    if (!res.success || !res.item) {
      setItems((prev) =>
        sortNeedItems(
          prev.map((entry) =>
            entry.id === item.id ? { ...entry, priority: item.priority } : entry
          )
        )
      );
      setErrorMsg(res.error || 'Failed to update priority');
    } else {
      setItems((prev) =>
        sortNeedItems(prev.map((entry) => (entry.id === item.id ? res.item! : entry)))
      );
    }
  };

  const startEditingQty = (item: NeedItemDTO) => {
    setEditingId(item.id);
    setEditingQty(item.quantityUnit);
    setErrorMsg(null);
  };

  const cancelEditingQty = () => {
    setEditingId(null);
    setEditingQty('');
  };

  const saveEditingQty = async (id: string) => {
    const trimmed = editingQty.trim();
    if (!trimmed) {
      setErrorMsg('Quantity / unit cannot be empty.');
      return;
    }

    try {
      setSavingEditId(id);
      setErrorMsg(null);
      const res = await updateNeedItem(id, { quantityUnit: trimmed });
      if (!res.success || !res.item) {
        setErrorMsg(res.error || 'Failed to update quantity');
        return;
      }
      setItems((prev) =>
        sortNeedItems(prev.map((entry) => (entry.id === id ? res.item! : entry)))
      );
      setEditingId(null);
      setEditingQty('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update quantity');
    } finally {
      setSavingEditId(null);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      setDeletingId(id);
      setErrorMsg(null);
      const res = await deleteNeedItem(id);
      if (!res.success) {
        setErrorMsg(res.error || 'Failed to delete item');
        return;
      }
      setItems((prev) => prev.filter((entry) => entry.id !== id));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete item');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearPurchased = async () => {
    try {
      setClearingPurchased(true);
      setErrorMsg(null);
      const res = await clearPurchasedNeedItems();
      if (!res.success) {
        setErrorMsg(res.error || 'Failed to clear purchased items');
        return;
      }
      setItems((prev) => prev.filter((entry) => !entry.isPurchased));
      setConfirmingClear(false);
      showTransientSuccess('Cleared all purchased items.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clear purchased items');
    } finally {
      setClearingPurchased(false);
    }
  };

  const handleCopyForWhatsApp = async () => {
    const formatted = formatNeedListForWhatsApp(items);
    if (!formatted) return;

    try {
      setErrorMsg(null);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(formatted);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = formatted;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedWhatsApp(true);
      setTimeout(() => setCopiedWhatsApp(false), 2200);
    } catch {
      setErrorMsg('Could not copy to clipboard. Please check browser permissions.');
    }
  };

  const handleExportPdf = async () => {
    if (counts.pending === 0 || exportingPdf) return;
    try {
      setExportingPdf(true);
      setErrorMsg(null);
      await new Promise((resolve) => setTimeout(resolve, 120));
      await exportNeedListToPdf(items);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
        <Home className="w-3.5 h-3.5 text-slate-400" />
        <Link href="/" className="hover:text-slate-800 transition-colors">
          Dashboard
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-slate-800 font-semibold">Need List</span>
      </div>

      {/* Page Header & Export Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="w-9 h-9 rounded-xl bg-[#00aeef]/10 text-[#00aeef] flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Restock / Need List
            </h1>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
              <Sparkles className="w-3 h-3" />
              Synced
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Log low-stock inventory or custom items to order from Sadar Bazar & wholesalers across phone and shop PC.
          </p>
        </div>

        {/* Share / Export / Refresh Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyForWhatsApp}
            disabled={counts.pending === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title={
              counts.pending === 0
                ? 'Add pending items to copy for WhatsApp'
                : 'Copy all pending items formatted for WhatsApp'
            }
          >
            {copiedWhatsApp ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedWhatsApp ? 'Copied for WhatsApp!' : 'Copy for WhatsApp'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={counts.pending === 0 || exportingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200 text-slate-700 text-xs font-bold shadow-2xs transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title={
              counts.pending === 0
                ? 'Add pending items to export PDF'
                : 'Export pending need list to PDF'
            }
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-rose-600" />
            )}
            <span>{exportingPdf ? 'Exporting...' : 'Export PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            title="Sync latest list"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sync</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-500 hover:text-red-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold animate-in fade-in duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 1. QUICK ADD FORM */}
      <form
        onSubmit={handleAddItem}
        className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-4 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#00aeef]" />
            <span>Quick Add Item</span>
          </h2>
          <span className="text-[11px] text-slate-400 font-medium">
            Pick from inventory or type any custom item
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          {/* Item Name with Inventory Autocomplete */}
          <div className="md:col-span-5 relative">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Item Name <span className="text-rose-500">*</span>
            </label>
            <input
              ref={itemInputRef}
              type="text"
              value={itemName}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => {
                // Delay close slightly so mobile/mouse click on dropdown registers
                setTimeout(() => setShowSuggestions(false), 150);
              }}
              onChange={(e) => {
                setItemName(e.target.value);
                setSelectedProductId(null);
                setShowSuggestions(true);
                setHighlightedIndex(-1);
              }}
              onKeyDown={(e) => {
                if (!showSuggestions || filteredSuggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHighlightedIndex((prev) =>
                    prev < filteredSuggestions.length - 1 ? prev + 1 : 0
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHighlightedIndex((prev) =>
                    prev > 0 ? prev - 1 : filteredSuggestions.length - 1
                  );
                } else if (e.key === 'Enter' && highlightedIndex >= 0) {
                  e.preventDefault();
                  handleSelectSuggestion(filteredSuggestions[highlightedIndex]);
                } else if (e.key === 'Escape') {
                  setShowSuggestions(false);
                }
              }}
              placeholder="Search inventory or type new item..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-[#00aeef] focus:ring-2 focus:ring-cyan-500/15"
              autoComplete="off"
            />

            {/* Autocomplete Dropdown */}
            {showSuggestions && (filteredSuggestions.length > 0 || itemName.trim().length > 0) && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-30 max-h-64 overflow-y-auto divide-y divide-slate-100">
                {filteredSuggestions.map((suggestion, idx) => {
                  const isLowStock = suggestion.currentStock <= 5;
                  return (
                    <button
                      key={suggestion.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectSuggestion(suggestion);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        idx === highlightedIndex ? 'bg-cyan-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-[#00aeef] shrink-0" />
                          <span className="truncate">{suggestion.name}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          SKU: {suggestion.sku}
                          {suggestion.categoryName ? ` • ${suggestion.categoryName}` : ''}
                          {suggestion.vendorName ? ` • ${suggestion.vendorName}` : ''}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          isLowStock
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {suggestion.currentStock} {suggestion.unit}
                      </span>
                    </button>
                  );
                })}
                {itemName.trim().length > 0 && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSelectedProductId(null);
                      setShowSuggestions(false);
                      qtyInputRef.current?.focus();
                    }}
                    className="w-full text-left px-3.5 py-2.5 text-xs font-semibold text-[#0284c7] bg-cyan-50/40 hover:bg-cyan-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Use custom item: <strong>&ldquo;{itemName.trim()}&rdquo;</strong>
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quantity / Unit */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Quantity / Unit <span className="text-rose-500">*</span>
            </label>
            <input
              ref={qtyInputRef}
              type="text"
              value={quantityUnit}
              onChange={(e) => setQuantityUnit(e.target.value)}
              placeholder="e.g., 10 pcs, 2 boxes"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-[#00aeef] focus:ring-2 focus:ring-cyan-500/15"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {QUICK_UNIT_SUFFIXES.map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => handleAppendUnitSuffix(unit)}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 hover:bg-cyan-50 text-slate-600 hover:text-[#0284c7] border border-slate-200 transition-colors cursor-pointer"
                >
                  +{unit}
                </button>
              ))}
            </div>
          </div>

          {/* Category / Supplier Note */}
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Category / Supplier Note
            </label>
            <input
              type="text"
              value={categoryNote}
              onChange={(e) => setCategoryNote(e.target.value)}
              placeholder="e.g., Stationery, Printing Paper, Sadar Bazar"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00aeef] focus:ring-2 focus:ring-cyan-500/15"
            />
          </div>
        </div>

        {/* Priority Toggle + Submit Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Priority:
            </span>
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setPriority('NORMAL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  priority === 'NORMAL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Normal
              </button>
              <button
                type="button"
                onClick={() => setPriority('URGENT')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  priority === 'URGENT'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-rose-700'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Urgent</span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00aeef] to-[#0284c7] hover:from-cyan-500 hover:to-sky-600 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-cyan-600/20 active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>{submitting ? 'Adding...' : 'Add to Need List'}</span>
          </button>
        </div>
      </form>

      {/* 2. ACTIVE NEED LIST (FILTER BAR + CHECKLIST) */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Filter Pills + Clear Purchased */}
        <div className="p-4 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'PENDING', label: 'Pending', count: counts.pending },
                { key: 'URGENT', label: 'Urgent', count: counts.urgent },
                { key: 'PURCHASED', label: 'Purchased', count: counts.purchased },
                { key: 'ALL', label: 'All', count: counts.all },
              ] as const
            ).map((tab) => {
              const isActive = activeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? tab.key === 'URGENT'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {tab.key === 'URGENT' && <Flame className="w-3.5 h-3.5" />}
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Stock Sync Toggle + Clear Purchased Action */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-cyan-50/70 border border-cyan-200 text-[11px] font-bold text-slate-700 cursor-pointer select-none"
              title="Linked items auto-restock inside a transaction; unlinked items open a quick Add-to-Products prompt"
            >
              <input
                type="checkbox"
                checked={syncOnPurchased}
                onChange={(e) => setSyncOnPurchased(e.target.checked)}
                className="rounded border-slate-300 text-[#00aeef] focus:ring-[#00aeef]"
              />
              <span>Add / restock in Products when marked Purchased</span>
            </label>

            {confirmingClear ? (
              <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                <span className="text-[11px] font-bold text-rose-800">
                  Clear {counts.purchased} purchased?
                </span>
                <button
                  type="button"
                  onClick={handleClearPurchased}
                  disabled={clearingPurchased}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {clearingPurchased ? 'Clearing...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  disabled={clearingPurchased}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingClear(true)}
                disabled={counts.purchased === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-slate-200 disabled:hover:text-slate-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Purchased</span>
              </button>
            )}
          </div>
        </div>

        {/* Checklist Items */}
        {visibleItems.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <ClipboardList className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-700">
              {activeFilter === 'PENDING' && 'All caught up! No pending restock items.'}
              {activeFilter === 'URGENT' && 'No urgent items right now.'}
              {activeFilter === 'PURCHASED' && 'No items marked as purchased yet.'}
              {activeFilter === 'ALL' && 'Your Need List is empty.'}
            </p>
            <p className="text-xs text-slate-400">
              Use the Quick Add form above to log items you need to buy or order.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleItems.map((item) => {
              const isEditing = editingId === item.id;
              const isUrgent = item.priority === 'URGENT';
              const createdStr = new Date(item.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              });

              return (
                <div
                  key={item.id}
                  className={`p-4 sm:px-6 flex items-start sm:items-center justify-between gap-3 transition-colors ${
                    item.isPurchased
                      ? 'bg-slate-50/70'
                      : isUrgent
                      ? 'bg-rose-50/30 border-l-4 border-l-rose-500'
                      : 'hover:bg-slate-50/60'
                  }`}
                >
                  {/* Left: Tap-friendly Checkbox + Details */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePurchased(item)}
                      disabled={togglingId === item.id}
                      aria-label={
                        item.isPurchased
                          ? `Mark ${item.itemName} as pending`
                          : `Mark ${item.itemName} as purchased`
                      }
                      className={`mt-0.5 w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-90 ${
                        item.isPurchased
                          ? 'bg-emerald-500 border-emerald-500 text-white shadow-xs'
                          : isUrgent
                          ? 'border-rose-400 bg-white hover:bg-rose-50'
                          : 'border-slate-300 bg-white hover:border-[#00aeef]'
                      }`}
                    >
                      {item.isPurchased && <Check className="w-4 h-4 stroke-[3]" />}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-sm sm:text-base font-bold break-words ${
                            item.isPurchased
                              ? 'line-through text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {item.itemName}
                        </span>

                        {isUrgent && !item.isPurchased && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-extrabold uppercase tracking-wider">
                            <Flame className="w-2.5 h-2.5" />
                            Urgent
                          </span>
                        )}

                        {item.source === 'LOW_STOCK' && !item.isPurchased && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isUrgent
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                            title="Auto-added because product stock is at or below minimum threshold"
                          >
                            <Package className="w-2.5 h-2.5" />
                            {isUrgent ? 'Auto · Out of Stock' : 'Auto · Low Stock'}
                          </span>
                        )}

                        {item.isPurchased && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                            {item.source === 'LOW_STOCK' ? 'Restocked' : 'Purchased'}
                          </span>
                        )}

                        {item.stockSyncedAt && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-50 text-[#0284c7] border border-cyan-200 text-[10px] font-bold"
                            title={`Stock synced to Products on ${new Date(
                              item.stockSyncedAt
                            ).toLocaleString('en-IN')}`}
                          >
                            <Package className="w-2.5 h-2.5" />
                            Synced to Products
                          </span>
                        )}
                      </div>

                      {/* Quantity (Inline Editable) + Category/Supplier Note */}
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingQty}
                              onChange={(e) => setEditingQty(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  saveEditingQty(item.id);
                                } else if (e.key === 'Escape') {
                                  cancelEditingQty();
                                }
                              }}
                              className="w-36 px-2.5 py-1 rounded-lg border border-[#00aeef] text-xs font-bold text-slate-900 bg-white focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => saveEditingQty(item.id)}
                              disabled={savingEditId === item.id}
                              className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                              title="Save quantity"
                            >
                              {savingEditId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditingQty}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                              title="Cancel edit"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditingQty(item)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                              item.isPurchased
                                ? 'bg-slate-100 text-slate-400 border-slate-200'
                                : 'bg-cyan-50 text-[#0284c7] border-cyan-200 hover:bg-cyan-100/70'
                            }`}
                            title="Tap to edit quantity"
                          >
                            <span>{item.quantityUnit}</span>
                            <Pencil className="w-2.5 h-2.5 opacity-70" />
                          </button>
                        )}

                        {item.categoryNote && (
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium ${
                              item.isPurchased
                                ? 'bg-slate-100 text-slate-400'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.categoryNote}
                          </span>
                        )}

                        <span className="text-[10px] text-slate-400 font-mono">
                          Added {createdStr}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Priority Toggle + Edit + Delete */}
                  <div className="flex items-center gap-1 shrink-0">
                    {!item.isPurchased && (
                      <button
                        type="button"
                        onClick={() => handleTogglePriority(item)}
                        className={`p-2 rounded-xl transition-colors cursor-pointer ${
                          isUrgent
                            ? 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                            : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                        title={isUrgent ? 'Switch to Normal priority' : 'Mark as Urgent'}
                      >
                        <Flame className="w-4 h-4" />
                      </button>
                    )}

                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startEditingQty(item)}
                        className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Edit quantity"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      disabled={deletingId === item.id}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                      title="Delete item"
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-rose-600" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <AddNeedItemToProductModal
        isOpen={Boolean(productModalItem)}
        item={productModalItem}
        categories={categories}
        vendors={vendors}
        userRole={role}
        onClose={() => setProductModalItem(null)}
        onSkipAndMarkPurchased={async (targetItem) => {
          await executeTogglePurchased(targetItem, true, false);
        }}
        onCreated={({ item: updatedItem, stockSynced, suggestion }) => {
          setItems((prev) =>
            sortNeedItems(prev.map((entry) => (entry.id === updatedItem.id ? updatedItem : entry)))
          );
          setSuggestions((prev) =>
            [...prev, suggestion].sort((a, b) => a.name.localeCompare(b.name))
          );
          showTransientSuccess(
            `Added "${stockSynced.productName}" (${stockSynced.sku}) to Products with ${stockSynced.addedQty} ${stockSynced.unit} in stock.`
          );
        }}
      />
    </div>
  );
}
