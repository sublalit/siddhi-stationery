'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Banknote,
  QrCode,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Tag,
  Clock,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Plus,
  X,
  Check,
  CornerDownLeft,
  Trash2,
  ArrowLeftRight,
  Phone,
  MessageCircle,
  Search,
  Package,
  Minus,
  AlertTriangle,
  Wallet,
} from 'lucide-react';
import {
  createQuickTransaction,
  getQuickSaleProducts,
  getRecentTransactions,
  getQuickNotePresets,
  createQuickNotePreset,
  deleteQuickNotePreset,
  voidSale,
  togglePaymentMode,
  QuickNotePresetItem,
  QuickSaleProductOption,
  TransactionPaymentModeType,
  UdharFilterType,
} from '@/lib/actions/sales';
import { useAuth } from '@/lib/authContext';
import SettleUdharModal from '@/components/sales/SettleUdharModal';
import AdjustAdvanceModal from '@/components/sales/AdjustAdvanceModal';
import {
  buildCallHref,
  buildWhatsAppReminderUrl,
  formatSplitMoney,
  getTotalBillAmount,
  getTotalReceivedAmount,
  isValidIndianMobile,
  normalizeIndianMobile,
  resolveTransactionSplit,
  type UdharTransactionLike,
} from '@/lib/udharHelpers';
import {
  readQuickSaleProductsCache,
  setQuickSaleProductsCache,
  refreshQuickSaleProductsCache,
  applyQuickSaleStockUpdates,
} from '@/lib/quickSaleProductCache';

interface QuickSaleFormProps {
  onTransactionSaved?: (savedTransaction?: any) => void;
  showRecentFeed?: boolean;
  initialProduct?: QuickSaleProductOption | null;
  initialProducts?: QuickSaleProductOption[];
}

const COMMON_PRESETS = [5, 10, 20, 50, 100, 200, 500];

const INITIAL_FALLBACK_PRESETS: QuickNotePresetItem[] = [
  { id: 'def-1', text: 'Photocopy / Xerox', order: 0 },
  { id: 'def-2', text: 'Printout', order: 1 },
  { id: 'def-3', text: 'Notebooks', order: 2 },
  { id: 'def-4', text: 'Pens / Stationery', order: 3 },
  { id: 'def-5', text: 'Binding', order: 4 },
];

interface PaymentBadge3DProps {
  mode: 'CASH' | 'UPI';
  isVoid: boolean;
  isFlipping: boolean;
}

function PaymentBadge3D({ mode, isVoid, isFlipping }: PaymentBadge3DProps) {
  if (isVoid) {
    return (
      <span className="px-2 py-0.5 rounded-md font-bold text-[10px] flex items-center gap-1 bg-slate-100 text-slate-500 border border-slate-200">
        {mode === 'CASH' ? <Banknote className="w-3 h-3" /> : <QrCode className="w-3 h-3" />}
        {mode}
      </span>
    );
  }

  const isUPI = mode === 'UPI';

  return (
    <div
      className="relative w-[62px] h-[22px]"
      style={{
        perspective: '1000px',
        WebkitPerspective: '1000px',
      }}
    >
      <div
        className="w-full h-full relative"
        style={{
          transformStyle: 'preserve-3d',
          WebkitTransformStyle: 'preserve-3d',
          transform: isUPI ? 'rotateY(180deg)' : 'rotateY(0deg)',
          transition: isFlipping ? 'transform 500ms cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
        }}
      >
        {/* Front Face: Green CASH */}
        <div
          className="absolute inset-0 flex items-center justify-center gap-1 px-2 py-0.5 rounded-md font-bold text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 select-none shadow-2xs"
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
        >
          <Banknote className="w-3 h-3 shrink-0 text-emerald-700" />
          <span>CASH</span>
        </div>

        {/* Back Face: Purple UPI (pre-rotated by 180deg so it displays upright at 180deg) */}
        <div
          className="absolute inset-0 flex items-center justify-center gap-1 px-2 py-0.5 rounded-md font-bold text-[10px] bg-purple-100 text-purple-800 border border-purple-300 select-none shadow-2xs"
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
          }}
        >
          <QrCode className="w-3 h-3 shrink-0 text-purple-700" />
          <span>UPI</span>
        </div>
      </div>
    </div>
  );
}

export default function QuickSaleForm({
  onTransactionSaved,
  showRecentFeed = true,
  initialProduct = null,
  initialProducts,
}: QuickSaleFormProps) {
  const { role } = useAuth();
  const [amount, setAmount] = useState<string>(() =>
    initialProduct ? String(Number(initialProduct.sellingPrice || 0)) : ''
  );
  const [note, setNote] = useState<string>('');
  const [productOptions, setProductOptions] = useState<QuickSaleProductOption[]>(() => {
    if (initialProducts && initialProducts.length > 0) return initialProducts;
    const cached = readQuickSaleProductsCache();
    if (cached.products && cached.products.length > 0) return cached.products;
    return initialProduct ? [initialProduct] : [];
  });
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [cartItems, setCartItems] = useState<
    Array<{ product: QuickSaleProductOption; quantity: number }>
  >(() => (initialProduct ? [{ product: initialProduct, quantity: 1 }] : []));
  const [productQuery, setProductQuery] = useState('');
  const [debouncedProductQuery, setDebouncedProductQuery] = useState('');
  const [selectedPosCategory, setSelectedPosCategory] = useState('all');
  const [selectedPosSubCategory, setSelectedPosSubCategory] = useState('all');
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [isPartialPayment, setIsPartialPayment] = useState<boolean>(false);
  const [isAdvanceMode, setIsAdvanceMode] = useState<boolean>(false);
  const [receivedNow, setReceivedNow] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [isSplitMode, setIsSplitMode] = useState<boolean>(false);
  const [splitCashInput, setSplitCashInput] = useState<string>('');
  const [splitUpiInput, setSplitUpiInput] = useState<string>('');
  const [recentFilter, setRecentFilter] = useState<UdharFilterType>('ALL');
  const [recentSearch, setRecentSearch] = useState<string>('');
  const [settlingTx, setSettlingTx] = useState<UdharTransactionLike | null>(null);
  const [adjustingAdvanceTx, setAdjustingAdvanceTx] = useState<UdharTransactionLike | null>(null);
  const [submittingMode, setSubmittingMode] = useState<TransactionPaymentModeType | null>(null);
  const [lastSuccess, setLastSuccess] = useState<{
    totalAmount: number;
    receivedAmount: number;
    pendingAmount: number;
    mode: TransactionPaymentModeType;
    cashAmount?: number;
    upiAmount?: number;
    customerName?: string;
    isAdvance?: boolean;
    stockUpdates?: Array<{
      productId: string;
      productName: string;
      sku: string;
      quantitySold: number;
      remainingStock: number;
      minStock: number;
      unit: string;
      isLowStock: boolean;
    }>;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recentTransactions, setRecentTransactions] = useState<any[]>([]);
  const [loadingRecent, setLoadingRecent] = useState<boolean>(false);
  const [voidingTxId, setVoidingTxId] = useState<string | null>(null);

  // Dynamic Quick Note Presets State
  const [presets, setPresets] = useState<QuickNotePresetItem[]>(INITIAL_FALLBACK_PRESETS);
  const [loadingPresets, setLoadingPresets] = useState<boolean>(false);
  const [isAddingCustom, setIsAddingCustom] = useState<boolean>(false);
  const [newPresetText, setNewPresetText] = useState<string>('');
  const [isSavingPreset, setIsSavingPreset] = useState<boolean>(false);
  const [presetError, setPresetError] = useState<string | null>(null);

  // Autocomplete Combobox State
  const [showDropdown, setShowDropdown] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const amountInputRef = useRef<HTMLInputElement>(null);
  const splitCashInputRef = useRef<HTMLInputElement>(null);
  const noteInputRef = useRef<HTMLInputElement>(null);
  const newPresetInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const productDropdownRef = useRef<HTMLDivElement>(null);

  const loadProducts = async (forceBackground = false) => {
    const cached = readQuickSaleProductsCache();
    if (cached.products && cached.products.length > 0 && !forceBackground && !cached.isStale) {
      setProductOptions(cached.products);
      return;
    }
    try {
      if (!cached.products || cached.products.length === 0) {
        setLoadingProducts(true);
      }
      const fresh = await refreshQuickSaleProductsCache(getQuickSaleProducts);
      if (fresh) {
        setProductOptions(fresh);
        setCartItems((prev) =>
          prev.map((item) => {
            const latest = fresh.find((p) => p.id === item.product.id);
            return latest ? { ...item, product: latest } : item;
          })
        );
      }
    } catch (err) {
      console.error('Failed to load quick sale products', err);
    } finally {
      setLoadingProducts(false);
    }
  };

  // Load presets from DB
  const loadPresets = async () => {
    try {
      setLoadingPresets(true);
      const res = await getQuickNotePresets();
      if (res.success && res.presets && res.presets.length > 0) {
        setPresets(res.presets);
      }
    } catch (err) {
      console.error('Failed to load presets', err);
    } finally {
      setLoadingPresets(false);
    }
  };

  // Load recent transactions for fast counter verification (respects Udhar filter + search)
  const loadRecent = async (
    filterOverride: UdharFilterType = recentFilter,
    searchOverride: string = recentSearch
  ) => {
    try {
      setLoadingRecent(true);
      const limit = filterOverride === 'ALL' && !searchOverride.trim() ? 15 : 50;
      const data = await getRecentTransactions(limit, filterOverride, searchOverride);
      setRecentTransactions(data);
    } catch (err) {
      console.error('Failed to load recent transactions', err);
    } finally {
      setLoadingRecent(false);
    }
  };

  const [confirmingVoidId, setConfirmingVoidId] = useState<string | null>(null);

  // Void a Quick Sale (Soft Delete)
  const handleConfirmVoid = async (id: string) => {
    try {
      setVoidingTxId(id);
      setConfirmingVoidId(null);
      setErrorMessage(null);
      const res = await voidSale(id, role);
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to void transaction');
        return;
      }

      if ('restoredItems' in res && Array.isArray(res.restoredItems) && res.restoredItems.length > 0) {
        const updatedList = applyQuickSaleStockUpdates(
          res.restoredItems.map((r) => ({
            productId: r.productId,
            remainingStock: r.remainingStock,
          }))
        );
        if (updatedList) {
          setProductOptions(updatedList);
        } else {
          const byId = new Map(res.restoredItems.map((r) => [r.productId, r.remainingStock]));
          setProductOptions((prev) =>
            prev.map((p) => (byId.has(p.id) ? { ...p, currentStock: byId.get(p.id)! } : p))
          );
        }
      } else if ('restoredStock' in res && res.restoredStock) {
        const restored = res.restoredStock;
        applyQuickSaleStockUpdates([
          { productId: restored.productId, remainingStock: restored.remainingStock },
        ]);
        setProductOptions((prev) =>
          prev.map((p) =>
            p.id === restored.productId
              ? { ...p, currentStock: restored.remainingStock }
              : p
          )
        );
      }

      await loadRecent();
      onTransactionSaved?.();
    } catch (err: any) {
      console.error('Failed to void transaction:', err);
      setErrorMessage(err?.message || 'Failed to void transaction');
    } finally {
      setVoidingTxId(null);
    }
  };

  const [switchingTxId, setSwitchingTxId] = useState<string | null>(null);
  const [flippingTxIds, setFlippingTxIds] = useState<Set<string>>(new Set());

  // Toggle Payment Mode (CASH <-> UPI) with 3D Coin-Flip Animation
  const handleTogglePaymentMode = async (id: string) => {
    if (switchingTxId === id) return;

    try {
      setSwitchingTxId(id);
      setErrorMessage(null);

      // Start 3D coin-flip animation
      setFlippingTxIds((prev) => new Set(prev).add(id));

      // Optimistically flip the mode for instantaneous 3D response
      setRecentTransactions((prev) =>
        prev.map((t) => {
          if (t.id === id) {
            return {
              ...t,
              paymentMode: t.paymentMode === 'CASH' ? 'UPI' : 'CASH',
            };
          }
          return t;
        })
      );

      const res = await togglePaymentMode(id, role);
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to switch payment mode');
        await loadRecent();
        return;
      }

      onTransactionSaved?.();
    } catch (err: any) {
      console.error('Failed to switch payment mode:', err);
      setErrorMessage(err?.message || 'Failed to switch payment mode');
      await loadRecent();
    } finally {
      // Hold flipping state for the 500ms duration so transition completes smoothly
      setTimeout(() => {
        setFlippingTxIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        setSwitchingTxId(null);
      }, 550);
    }
  };




  useEffect(() => {
    if (showRecentFeed) loadRecent('ALL', '');
    loadPresets();
    if (initialProducts && initialProducts.length > 0) {
      setQuickSaleProductsCache(initialProducts);
    } else {
      loadProducts();
    }
    // Auto-focus amount on mount
    amountInputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounce product search query (~150ms) so filtering stays instant without keystroke jitter
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedProductQuery(productQuery.trim().toLowerCase());
    }, 150);
    return () => clearTimeout(timer);
  }, [productQuery]);

  useEffect(() => {
    if (!showRecentFeed) return;
    const timer = setTimeout(() => {
      loadRecent(recentFilter, recentSearch);
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentFilter, recentSearch]);

  // Handle outside click for autocomplete dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        noteInputRef.current &&
        !noteInputRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
        setHighlightedIndex(-1);
      }
      if (
        productDropdownRef.current &&
        !productDropdownRef.current.contains(event.target as Node)
      ) {
        setShowProductDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const posCategories = Array.from(
    new Set(
      productOptions
        .map((p) => (p.categoryName ? p.categoryName.trim() : ''))
        .filter(Boolean)
    )
  ).sort();

  const posSubCategories = Array.from(
    new Set(
      productOptions
        .filter((p) => selectedPosCategory === 'all' || p.categoryName === selectedPosCategory)
        .map((p) => (p.subCategory ? p.subCategory.trim() : ''))
        .filter(Boolean)
    )
  ).sort();

  const filteredProductOptions = productOptions.filter((p) => {
    if (selectedPosCategory !== 'all' && p.categoryName !== selectedPosCategory) return false;
    if (selectedPosSubCategory !== 'all' && p.subCategory !== selectedPosSubCategory) return false;
    if (!debouncedProductQuery) return true;
    return (
      p.name.toLowerCase().includes(debouncedProductQuery) ||
      p.sku.toLowerCase().includes(debouncedProductQuery) ||
      (p.barcode ? p.barcode.toLowerCase().includes(debouncedProductQuery) : false) ||
      (p.subCategory ? p.subCategory.toLowerCase().includes(debouncedProductQuery) : false) ||
      (Array.isArray(p.tags) &&
        p.tags.some((t) => t.toLowerCase().includes(debouncedProductQuery)))
    );
  });

  const cartAutoTotal = Number(
    cartItems
      .reduce((sum, item) => sum + (Number(item.product.sellingPrice) || 0) * item.quantity, 0)
      .toFixed(2)
  );

  const syncAmountFromCart = (
    nextCart: Array<{ product: QuickSaleProductOption; quantity: number }>
  ) => {
    if (nextCart.length === 0) {
      setAmount('');
      return;
    }
    const nextTotal = nextCart.reduce(
      (sum, item) => sum + (Number(item.product.sellingPrice) || 0) * item.quantity,
      0
    );
    setAmount(String(Number(nextTotal.toFixed(2))));
  };

  const handleAddProductToCart = (product: QuickSaleProductOption) => {
    setCartItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      const next = existing
        ? prev.map((i) => {
          if (i.product.id !== product.id) return i;
          if (i.product.isService) return { ...i, quantity: i.quantity + 1 };
          const maxAllowed = i.product.currentStock > 0 ? i.product.currentStock : i.quantity;
          return { ...i, quantity: Math.min(maxAllowed, i.quantity + 1) };
          })
        : [...prev, { product, quantity: 1 }];
      syncAmountFromCart(next);
      return next;
    });
    setProductQuery('');
    setDebouncedProductQuery('');
    setShowProductDropdown(false);
    setErrorMessage(null);
  };

  const handleCartQuantityChange = (productId: string, nextQtyRaw: number) => {
    const safeQty = Math.max(1, Math.floor(nextQtyRaw || 1));
    setCartItems((prev) => {
      const next = prev.map((i) =>
        i.product.id === productId ? { ...i, quantity: safeQty } : i
      );
      syncAmountFromCart(next);
      return next;
    });
  };

  const handleRemoveCartItem = (productId: string) => {
    setCartItems((prev) => {
      const next = prev.filter((i) => i.product.id !== productId);
      syncAmountFromCart(next);
      return next;
    });
  };

  const handleClearCart = () => {
    setCartItems([]);
    setProductQuery('');
    setDebouncedProductQuery('');
    setAmount('');
    amountInputRef.current?.focus();
  };

  const insufficientCartItem = cartItems.find(
    (item) => !item.product.isService && item.product.currentStock < item.quantity
  );

  // Append preset to note input with comma-separation
  const handleAppendPreset = (presetText: string) => {
    setNote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) {
        return presetText;
      }
      // If ends with comma or spaces after comma, clean it before appending
      const cleaned = trimmed.replace(/,\s*$/, '');
      if (!cleaned) {
        return presetText;
      }
      return `${cleaned}, ${presetText}`;
    });
    setShowDropdown(false);
    setHighlightedIndex(-1);
    noteInputRef.current?.focus();
  };

  // Determine active segment after last comma for filtering
  const segments = note.split(',');
  const activeSegment = (segments[segments.length - 1] || '').trim();

  // Filter matching suggestions based on active typed segment
  const filteredSuggestions = presets.filter((p) => {
    if (!activeSegment) return true;
    return p.text.toLowerCase().includes(activeSegment.toLowerCase());
  });

  // Select item from autocomplete combobox dropdown
  const handleSelectDropdownSuggestion = (presetText: string) => {
    setNote((prev) => {
      const lastCommaIndex = prev.lastIndexOf(',');
      if (lastCommaIndex === -1) {
        return presetText;
      }
      const prefix = prev.slice(0, lastCommaIndex).trim();
      return prefix ? `${prefix}, ${presetText}` : presetText;
    });
    setShowDropdown(false);
    setHighlightedIndex(-1);
    noteInputRef.current?.focus();
  };

  // Keyboard navigation for note input combobox
  const handleNoteKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showDropdown && filteredSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % filteredSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev <= 0 ? filteredSuggestions.length - 1 : prev - 1));
        return;
      }
      if (e.key === 'Enter' && highlightedIndex >= 0 && highlightedIndex < filteredSuggestions.length) {
        e.preventDefault();
        handleSelectDropdownSuggestion(filteredSuggestions[highlightedIndex].text);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowDropdown(false);
        setHighlightedIndex(-1);
        return;
      }
    }

    // Default global enter shortcut to submit sale
    handleKeyDown(e);
  };

  // Save custom preset
  const handleSaveCustomPreset = async () => {
    const trimmed = newPresetText.trim();
    if (!trimmed) return;

    try {
      setIsSavingPreset(true);
      setPresetError(null);
      const res = await createQuickNotePreset(trimmed);

      if (!res.success) {
        setPresetError(res.error || 'Failed to save preset');
        return;
      }

      if (res.preset) {
        const created = res.preset;
        setPresets((prev) => {
          if (!prev.some((p) => p.text.toLowerCase() === created.text.toLowerCase())) {
            return [...prev, created];
          }
          return prev;
        });

        // Automatically append to current note
        handleAppendPreset(created.text);
      }

      setIsAddingCustom(false);
      setNewPresetText('');
    } catch (err: any) {
      console.error('Failed to create preset:', err);
      setPresetError(err?.message || 'Error saving preset');
    } finally {
      setIsSavingPreset(false);
    }
  };

  // Delete preset (accessible to Admin)
  const handleDeletePreset = async (presetId: string, presetText: string) => {
    if (!confirm(`Delete "${presetText}" from quick presets?`)) return;

    try {
      const res = await deleteQuickNotePreset(presetId);
      if (res.success) {
        setPresets((prev) => prev.filter((p) => p.id !== presetId));
      }
    } catch (err) {
      console.error('Failed to delete preset', err);
    }
  };


  const handleSubmit = async (mode: TransactionPaymentModeType) => {
    setErrorMessage(null);
    const parsedAmount = parseFloat(amount);

    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Please enter a valid total sale amount greater than ₹0');
      amountInputRef.current?.focus();
      return;
    }

    let finalReceived = parsedAmount;
    if (isPartialPayment) {
      const parsedReceived = receivedNow.trim() === '' ? 0 : parseFloat(receivedNow);
      if (isNaN(parsedReceived) || parsedReceived < 0) {
        setErrorMessage('Amount received now must be ₹0 or greater');
        return;
      }
      if (parsedReceived > parsedAmount) {
        setErrorMessage('Amount received now cannot exceed the total sale amount');
        return;
      }
      finalReceived = Number(parsedReceived.toFixed(2));
    }

    const pendingBalance = Number(Math.max(0, parsedAmount - finalReceived).toFixed(2));
    const trimmedCustomer = customerName.trim();
    const cleanedPhone = normalizeIndianMobile(customerPhone);

    if (customerPhone.trim() && !isValidIndianMobile(cleanedPhone)) {
      setErrorMessage('Customer mobile must be a valid 10-digit Indian number (digits only).');
      return;
    }

    if (pendingBalance > 0 && !trimmedCustomer) {
      setErrorMessage('Please enter the customer name for a partial / credit (udhar) sale.');
      return;
    }

    if (isAdvanceMode && !trimmedCustomer) {
      setErrorMessage('Please enter the customer name when recording an advance deposit.');
      return;
    }

    if (!isAdvanceMode && insufficientCartItem) {
      setErrorMessage(
        `Insufficient stock for ${insufficientCartItem.product.name} (${insufficientCartItem.product.currentStock} ${insufficientCartItem.product.unit} left, ${insufficientCartItem.quantity} in cart).`
      );
      return;
    }

    let splitCashValue: number | undefined;
    let splitUpiValue: number | undefined;
    if (mode === 'SPLIT') {
      if (finalReceived <= 0) {
        setErrorMessage('Split payment requires an amount received greater than ₹0.');
        return;
      }
      const parsedCash = splitCashInput.trim() === '' ? NaN : parseFloat(splitCashInput);
      const parsedUpi = splitUpiInput.trim() === '' ? NaN : parseFloat(splitUpiInput);
      if (isNaN(parsedCash) || isNaN(parsedUpi) || parsedCash < 0 || parsedUpi < 0) {
        setErrorMessage('Enter valid non-negative Cash and UPI received amounts.');
        return;
      }
      if (parsedCash <= 0 || parsedUpi <= 0) {
        setErrorMessage('Both Cash and UPI amounts must be greater than ₹0 for a split payment.');
        return;
      }
      if (Math.abs(parsedCash + parsedUpi - finalReceived) > 0.01) {
        setErrorMessage(
          `Cash (${formatSplitMoney(parsedCash)}) + UPI (${formatSplitMoney(parsedUpi)}) must equal ${formatSplitMoney(finalReceived)}.`
        );
        return;
      }
      splitCashValue = Number(parsedCash.toFixed(2));
      splitUpiValue = Number((finalReceived - splitCashValue).toFixed(2));
    }

    try {
      setSubmittingMode(mode);
      const res = await createQuickTransaction({
        amount: parsedAmount,
        paymentMode: mode,
        cashAmount: splitCashValue,
        upiAmount: splitUpiValue,
        note: note.trim() || undefined,
        isAdvance: isAdvanceMode,
        isPartialPayment: isAdvanceMode ? false : isPartialPayment,
        receivedAmount: !isAdvanceMode && isPartialPayment ? finalReceived : undefined,
        customerName: trimmedCustomer || undefined,
        customerPhone: cleanedPhone || undefined,
        items:
          !isAdvanceMode && cartItems.length > 0
            ? cartItems.map((i) => ({ productId: i.product.id, quantity: i.quantity }))
            : undefined,
        performedBy: role,
      });

      if (!res.success) {
        setErrorMessage(res.error || 'Failed to save transaction');
        return;
      }

      const returnedUpdates =
        'stockUpdates' in res && Array.isArray(res.stockUpdates)
          ? res.stockUpdates
          : 'stockInfo' in res && res.stockInfo
            ? [res.stockInfo]
            : [];

      // Optimistically update local & in-memory SWR cache stock counts (zero full product re-fetch!)
      if (returnedUpdates.length > 0) {
        const nextCached = applyQuickSaleStockUpdates(
          returnedUpdates.map((u) => ({
            productId: u.productId,
            remainingStock: u.remainingStock,
          }))
        );
        if (nextCached) {
          setProductOptions(nextCached);
        } else {
          const byId = new Map(returnedUpdates.map((u) => [u.productId, u.remainingStock]));
          setProductOptions((prev) =>
            prev.map((p) => (byId.has(p.id) ? { ...p, currentStock: byId.get(p.id)! } : p))
          );
        }
      }

      const hasAnyLowStock = returnedUpdates.some((u) => u.isLowStock);

      // Success feedback
      setLastSuccess({
        totalAmount: Number(parsedAmount.toFixed(2)),
        receivedAmount: finalReceived,
        pendingAmount: pendingBalance,
        mode,
        cashAmount: splitCashValue,
        upiAmount: splitUpiValue,
        customerName: trimmedCustomer || undefined,
        isAdvance: isAdvanceMode,
        stockUpdates: returnedUpdates,
      });
      setAmount('');
      setNote('');
      setCartItems([]);
      setProductQuery('');
      setDebouncedProductQuery('');
      setIsPartialPayment(false);
      setIsAdvanceMode(false);
      setReceivedNow('');
      setCustomerName('');
      setCustomerPhone('');
      setIsSplitMode(false);
      setSplitCashInput('');
      setSplitUpiInput('');

      // Auto-dismiss success alert after 5 seconds (longer when low-stock warning is shown)
      setTimeout(() => {
        setLastSuccess(null);
      }, hasAnyLowStock ? 6000 : 4000);

      // Refresh recent list & notify parent immediately with the saved transaction
      if (showRecentFeed) loadRecent();
      onTransactionSaved?.(res.transaction);

      // Refocus back to input for rapid next sale
      amountInputRef.current?.focus();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save transaction');
    } finally {
      setSubmittingMode(null);
    }
  };

  // Keyboard shortcut: Press Enter with shift or tab
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !isPartialPayment && !isSplitMode && !isAdvanceMode) {
      e.preventDefault();
      // Default Enter: If Shift is held, submit as UPI, else Cash
      if (e.shiftKey) {
        handleSubmit('UPI');
      } else {
        handleSubmit('CASH');
      }
    }
  };

  const parsedTotalValue = parseFloat(amount) || 0;
  const parsedReceivedValue =
    isPartialPayment && receivedNow.trim() !== '' ? parseFloat(receivedNow) : 0;
  const safeReceivedValue = isNaN(parsedReceivedValue) ? 0 : Math.max(0, parsedReceivedValue);
  const calculatedPendingBalance =
    isPartialPayment && parsedTotalValue > 0
      ? Number(Math.max(0, parsedTotalValue - safeReceivedValue).toFixed(2))
      : 0;
  const isFullCreditEntry =
    isPartialPayment && parsedTotalValue > 0 && safeReceivedValue === 0;
  const targetReceivedValue = Number(
    (isPartialPayment ? safeReceivedValue : parsedTotalValue).toFixed(2)
  );
  const parsedSplitCash = splitCashInput.trim() === '' ? NaN : parseFloat(splitCashInput);
  const parsedSplitUpi = splitUpiInput.trim() === '' ? NaN : parseFloat(splitUpiInput);
  const splitSum =
    !isNaN(parsedSplitCash) && !isNaN(parsedSplitUpi)
      ? Number((parsedSplitCash + parsedSplitUpi).toFixed(2))
      : NaN;
  const isSplitValid =
    targetReceivedValue > 0 &&
    !isNaN(parsedSplitCash) &&
    !isNaN(parsedSplitUpi) &&
    parsedSplitCash > 0 &&
    parsedSplitUpi > 0 &&
    Math.abs(parsedSplitCash + parsedSplitUpi - targetReceivedValue) <= 0.01;

  const handleSplitCashChange = (raw: string) => {
    setSplitCashInput(raw);
    setErrorMessage(null);
    if (raw.trim() === '') {
      setSplitUpiInput('');
      return;
    }
    const c = parseFloat(raw);
    if (!isNaN(c) && c >= 0 && targetReceivedValue > 0) {
      const remainder = Number((targetReceivedValue - c).toFixed(2));
      setSplitUpiInput(remainder >= 0 ? String(remainder) : '');
    }
  };

  const handleSplitUpiChange = (raw: string) => {
    setSplitUpiInput(raw);
    setErrorMessage(null);
    if (raw.trim() === '') {
      setSplitCashInput('');
      return;
    }
    const u = parseFloat(raw);
    if (!isNaN(u) && u >= 0 && targetReceivedValue > 0) {
      const remainder = Number((targetReceivedValue - u).toFixed(2));
      setSplitCashInput(remainder >= 0 ? String(remainder) : '');
    }
  };

  const handleSplitHalf = () => {
    if (targetReceivedValue <= 0) return;
    const halfCash = Number((targetReceivedValue / 2).toFixed(2));
    const halfUpi = Number((targetReceivedValue - halfCash).toFixed(2));
    setSplitCashInput(String(halfCash));
    setSplitUpiInput(String(halfUpi));
    setErrorMessage(null);
  };

  const handlePresetClick = (presetAmount: number) => {
    setAmount(String(presetAmount));
    amountInputRef.current?.focus();
  };

  const handleAddPreset = (addAmount: number) => {
    const current = parseFloat(amount) || 0;
    setAmount(String(current + addAmount));
    amountInputRef.current?.focus();
  };

  return (
    <div className="space-y-6">
      {/* Main Quick Sale Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Card Header */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-6 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#00aeef] to-cyan-400 flex items-center justify-center text-white shadow-md shadow-cyan-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2">
                Quick Sale Counter
                <span className="text-[10px] uppercase font-bold tracking-widest bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-md border border-cyan-400/30">
                  Instant Entry
                </span>
              </h2>
              <p className="text-xs text-slate-300">
                Single-step billing for fast-paced stationery & photocopy counter
              </p>
            </div>
          </div>

          <div className="text-right hidden sm:block">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
              Active Operator
            </span>
            <span className="text-xs font-bold text-cyan-300">{role}</span>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Success Flash Banner */}
          {lastSuccess && (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 animate-in fade-in zoom-in-95 duration-200 shadow-sm">
              <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                {lastSuccess.isAdvance ? (
                  <>
                    <p className="text-sm font-bold break-words">
                      Recorded Advance Deposit of ₹{lastSuccess.totalAmount.toFixed(2)}
                      {lastSuccess.mode === 'SPLIT' &&
                      lastSuccess.cashAmount !== undefined &&
                      lastSuccess.upiAmount !== undefined
                        ? ` (SPLIT: ${formatSplitMoney(lastSuccess.cashAmount)} Cash + ${formatSplitMoney(lastSuccess.upiAmount)} UPI)`
                        : ` (${lastSuccess.mode})`}
                      {lastSuccess.customerName ? ` for ${lastSuccess.customerName}` : ''}!
                    </p>
                    <p className="text-xs text-emerald-700">
                      Added to drawer/UPI totals as ADVANCE_OPEN. No product stock deducted yet — adjust on delivery under the Advance filter.
                    </p>
                  </>
                ) : lastSuccess.pendingAmount > 0 ? (
                  <>
                    <p className="text-sm font-bold break-words">
                      Recorded ₹{lastSuccess.totalAmount.toFixed(2)} sale — ₹{lastSuccess.receivedAmount.toFixed(2)} received
                      {lastSuccess.receivedAmount > 0
                        ? lastSuccess.mode === 'SPLIT' &&
                          lastSuccess.cashAmount !== undefined &&
                          lastSuccess.upiAmount !== undefined
                          ? ` (SPLIT: ${formatSplitMoney(lastSuccess.cashAmount)} Cash + ${formatSplitMoney(lastSuccess.upiAmount)} UPI)`
                          : ` (${lastSuccess.mode})`
                        : ''}
                      , ₹{lastSuccess.pendingAmount.toFixed(2)} pending (Udhar)
                      {lastSuccess.customerName ? ` for ${lastSuccess.customerName}` : ''}!
                    </p>
                    <p className="text-xs text-emerald-700">
                      Only ₹{lastSuccess.receivedAmount.toFixed(2)} was added to drawer / UPI totals. Pending balance is tracked under Receivables.
                    </p>
                  </>
                ) : lastSuccess.mode === 'SPLIT' &&
                  lastSuccess.cashAmount !== undefined &&
                  lastSuccess.upiAmount !== undefined ? (
                  <>
                    <p className="text-sm font-bold">
                      Recorded ₹{lastSuccess.totalAmount.toFixed(2)} as SPLIT ({formatSplitMoney(lastSuccess.cashAmount)} Cash + {formatSplitMoney(lastSuccess.upiAmount)} UPI)!
                    </p>
                    <p className="text-xs text-emerald-700">
                      Revenue counted once. Drawer cash +{formatSplitMoney(lastSuccess.cashAmount)}, UPI +{formatSplitMoney(lastSuccess.upiAmount)}.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold">
                      Recorded ₹{lastSuccess.totalAmount.toFixed(2)} as {lastSuccess.mode}!
                    </p>
                    <p className="text-xs text-emerald-700">
                      Successfully logged to database. Ready for next entry.
                    </p>
                  </>
                )}
                {lastSuccess.stockUpdates && lastSuccess.stockUpdates.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {lastSuccess.stockUpdates.map((info) => (
                      <span
                        key={info.productId}
                        className={`text-xs font-bold inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border ${
                          info.isLowStock
                            ? 'bg-amber-100 border-amber-300 text-amber-900'
                            : 'bg-white/80 border-emerald-200 text-emerald-800'
                        }`}
                      >
                        {info.isLowStock && (
                          <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0" />
                        )}
                        <span>
                          {info.productName}: −{info.quantitySold} ({info.remainingStock} left
                          {info.isLowStock ? ' · Low' : ''})
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Error Message Banner */}
          {errorMessage && (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 animate-in fade-in duration-150">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
              <p className="text-sm font-semibold">{errorMessage}</p>
            </div>
          )}

          {/* Optional Multi-Product Cart (Auto-Deducts Stock Atomically) */}
          {isAdvanceMode ? (
            <div className="p-3 rounded-xl bg-teal-50/80 border border-teal-200 text-xs text-teal-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-teal-600 shrink-0" />
              <span>
                <strong>Advance Deposit mode:</strong> Product stock is <strong>not</strong> deducted now. Add/deduct products later using <strong>Adjust / Complete Order</strong> on delivery.
              </span>
            </div>
          ) : (
            <div className="space-y-2" ref={productDropdownRef}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-[#00aeef]" />
                <span>Product (Optional — auto-deduct stock)</span>
              </label>
              <div className="flex items-center gap-2">
                {loadingProducts && (
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" /> Loading products...
                  </span>
                )}
                {cartItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCart}
                    className="text-[11px] font-semibold text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    Clear cart
                  </button>
                )}
              </div>
            </div>

            {/* Mobile-Friendly Category Filter Pills for Fast Rush-Hour POS Lookup */}
            {posCategories.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPosCategory('all');
                      setSelectedPosSubCategory('all');
                      setShowProductDropdown(true);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedPosCategory === 'all'
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-[#00aeef]'
                    }`}
                  >
                    All
                  </button>
                  {posCategories.map((catName) => (
                    <button
                      key={catName}
                      type="button"
                      onClick={() => {
                        setSelectedPosCategory(catName);
                        setSelectedPosSubCategory('all');
                        setShowProductDropdown(true);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedPosCategory === catName
                          ? 'bg-[#00aeef] border-[#00aeef] text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-[#00aeef]'
                      }`}
                    >
                      {catName}
                    </button>
                  ))}
                </div>
                {selectedPosCategory !== 'all' && posSubCategories.length > 0 && (
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPosSubCategory('all');
                        setShowProductDropdown(true);
                      }}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedPosSubCategory === 'all'
                          ? 'bg-cyan-100 border-cyan-300 text-cyan-900'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      All {selectedPosCategory}
                    </button>
                    {posSubCategories.map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setSelectedPosSubCategory(sub);
                          setShowProductDropdown(true);
                        }}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                          selectedPosSubCategory === sub
                            ? 'bg-cyan-100 border-cyan-300 text-cyan-900'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        {sub}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Search Input ALWAYS visible so user can add multiple products */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productQuery}
                onFocus={() => setShowProductDropdown(true)}
                onChange={(e) => {
                  setProductQuery(e.target.value);
                  setShowProductDropdown(true);
                }}
                placeholder={
                  cartItems.length > 0
                    ? '+ Add another product (search name, SKU, or barcode)...'
                    : 'Search product by name, SKU (e.g. PPR-181), or barcode...'
                }
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#00aeef] text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all"
                autoComplete="off"
              />
              {showProductDropdown && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-xl shadow-xl border border-slate-200 py-1 max-h-56 overflow-y-auto">
                  {filteredProductOptions.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-400 text-center">
                      No matching products found. You can still record an amount-only sale below.
                    </div>
                  ) : (
                    filteredProductOptions.slice(0, 30).map((prod) => {
                      const inCartQty =
                        cartItems.find((i) => i.product.id === prod.id)?.quantity ?? 0;
                      const isService = Boolean(prod.isService);
                      const outOfStock = !isService && prod.currentStock <= 0;
                      const lowStock =
                        !isService &&
                        !outOfStock &&
                        prod.minStock > 0 &&
                        prod.currentStock <= prod.minStock;
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleAddProductToCart(prod);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-cyan-50 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer border-b last:border-b-0 border-slate-50"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 truncate flex items-center gap-1.5">
                              <span>{prod.name}</span>
                              {inCartQty > 0 && (
                                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-cyan-100 text-[#0284c7] shrink-0">
                                  {inCartQty} in cart
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              SKU: {prod.sku}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-extrabold text-[#00aeef] font-mono">
                              ₹{Number(prod.sellingPrice).toFixed(2)}
                            </div>
                            <div
                              className={`text-[10px] font-bold ${
                                isService
                                  ? 'text-indigo-600'
                                  : outOfStock
                                    ? 'text-red-600'
                                    : lowStock
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                              }`}
                            >
                              {isService
                                ? 'Service'
                                : outOfStock
                                  ? 'Out of stock'
                                  : `${prod.currentStock} ${prod.unit}`}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Selected Cart Items List */}
            {cartItems.length > 0 && (
              <div className="rounded-2xl bg-cyan-50/60 border border-cyan-200 divide-y divide-cyan-200/70 overflow-hidden">
                {cartItems.map(({ product, quantity: itemQty }) => {
                  const unitPrice = Number(product.sellingPrice) || 0;
                  const lineTotal = unitPrice * itemQty;
                  const isService = Boolean(product.isService);
                  const isOut = !isService && product.currentStock <= 0;
                  const isLow =
                    !isService &&
                    !isOut &&
                    product.minStock > 0 &&
                    product.currentStock <= product.minStock;
                  const exceedsStock = !isService && product.currentStock < itemQty;
                  return (
                    <div
                      key={product.id}
                      className="p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-extrabold text-slate-900 truncate">
                            {product.name}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white border border-cyan-200 text-slate-600 shrink-0">
                            {product.sku}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                              isService
                                ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                : isOut || exceedsStock
                                  ? 'bg-red-100 text-red-700 border border-red-200'
                                  : isLow
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isService
                              ? 'Service (No stock deducted)'
                              : isOut
                                ? 'Out of stock'
                                : isLow
                                  ? `Low (${product.currentStock} left)`
                                  : `${product.currentStock} ${product.unit} left`}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 font-mono">
                          ₹{unitPrice.toFixed(2)} each · Line: <strong>₹{lineTotal.toFixed(2)}</strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <div className="inline-flex items-center bg-white border border-cyan-200 rounded-xl shadow-2xs overflow-hidden">
                          <button
                            type="button"
                            onClick={() => handleCartQuantityChange(product.id, itemQty - 1)}
                            disabled={itemQty <= 1 || submittingMode !== null}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            aria-label={`Decrease ${product.name} quantity`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={itemQty}
                            onChange={(e) =>
                              handleCartQuantityChange(product.id, parseInt(e.target.value, 10))
                            }
                            className="w-10 text-center text-xs font-black text-slate-900 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            aria-label={`${product.name} quantity`}
                          />
                          <button
                            type="button"
                            onClick={() => handleCartQuantityChange(product.id, itemQty + 1)}
                            disabled={
                              submittingMode !== null ||
                              (!isService && product.currentStock > 0 && itemQty >= product.currentStock)
                            }
                            className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            aria-label={`Increase ${product.name} quantity`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveCartItem(product.id)}
                          className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer"
                          title={`Remove ${product.name}`}
                          aria-label={`Remove ${product.name}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                <div className="px-3 py-2 bg-cyan-100/60 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-700">
                    {cartItems.length} product{cartItems.length === 1 ? '' : 's'} ·{' '}
                    {cartItems.reduce((s, i) => s + i.quantity, 0)} total unit(s) · Auto-total:{' '}
                    <strong className="font-mono text-slate-900">
                      ₹{cartAutoTotal.toFixed(2)}
                    </strong>
                  </span>
                  {Math.abs((parseFloat(amount) || 0) - cartAutoTotal) > 0.009 && (
                    <button
                      type="button"
                      onClick={() => setAmount(String(cartAutoTotal))}
                      className="font-bold text-[#0284c7] hover:underline cursor-pointer"
                    >
                      Reset amount to ₹{cartAutoTotal.toFixed(2)}
                    </button>
                  )}
                </div>
              </div>
            )}

            {insufficientCartItem && (
              <p className="text-[11px] font-bold text-red-600 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Only {insufficientCartItem.product.currentStock}{' '}
                {insufficientCartItem.product.unit} available for {insufficientCartItem.product.name}.
                Reduce quantity or remove item.
              </p>
            )}
          </div>
          )}

          {/* Large Number Input for Amount */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
              <span>{isAdvanceMode ? 'Advance Amount (₹)' : 'Sale Amount (₹)'}</span>
              <span className="text-[11px] font-normal text-slate-400">
                Shortcuts: <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border text-slate-600 font-mono text-[10px]">Enter</kbd> for Cash, <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border text-slate-600 font-mono text-[10px]">Shift+Enter</kbd> for UPI
              </span>
            </label>

            <div className="relative rounded-2xl shadow-inner bg-slate-50 border-2 border-slate-200 focus-within:border-[#00aeef] focus-within:bg-white transition-all">
              <div className="absolute inset-y-0 left-0 pl-5 flex items-center pointer-events-none">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-400">₹</span>
              </div>
              <input
                ref={amountInputRef}
                type="number"
                inputMode="decimal"
                step="any"
                min="1"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={handleKeyDown}
                className="w-full pl-12 pr-6 py-4 sm:py-5 text-3xl sm:text-4xl font-extrabold text-slate-900 bg-transparent rounded-2xl focus:outline-none placeholder:text-slate-300"
                disabled={submittingMode !== null}
              />
              {amount && (
                <button
                  type="button"
                  onClick={() => {
                    setAmount('');
                    amountInputRef.current?.focus();
                  }}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-600 px-2.5 py-1 rounded-md bg-slate-200/80 hover:bg-slate-300 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Quick Denomination Preset Chips */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Quick Presets
            </span>
            <div className="flex flex-wrap gap-2">
              {COMMON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-cyan-50 hover:border-cyan-300 text-xs font-bold text-slate-700 hover:text-[#00aeef] transition-all active:scale-95 shadow-2xs"
                >
                  ₹{preset}
                </button>
              ))}
              <div className="h-6 w-px bg-slate-200 mx-1 self-center" />
              {[5, 10, 20, 50, 100].map((addVal) => (
                <button
                  key={`add-${addVal}`}
                  type="button"
                  onClick={() => handleAddPreset(addVal)}
                  className="px-2.5 py-1.5 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-600 transition-all active:scale-95"
                >
                  +{addVal}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Note / Purpose Input with Combobox & Dynamic Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-slate-400" />
                <span>Optional Item / Note</span>
              </label>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Click pills to append • Type for autocomplete
              </span>
            </div>

            {/* Combobox Input Container */}
            <div className="relative">
              <input
                ref={noteInputRef}
                type="text"
                placeholder={
                  isAdvanceMode
                    ? 'e.g. Class 9 Book Set, Bulk Print...'
                    : 'e.g. Photocopy, 2x Register Notebooks, Gel Pens...'
                }
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setShowDropdown(true);
                  setHighlightedIndex(0);
                }}
                onFocus={() => {
                  setShowDropdown(true);
                  setHighlightedIndex(0);
                }}
                onKeyDown={handleNoteKeyDown}
                className="w-full px-4 py-2.5 pr-10 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#00aeef] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all shadow-2xs"
                disabled={submittingMode !== null}
                autoComplete="off"
              />

              {/* Clear note button */}
              {note && (
                <button
                  type="button"
                  onClick={() => {
                    setNote('');
                    setShowDropdown(false);
                    noteInputRef.current?.focus();
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-md transition-colors"
                  title="Clear note"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Autocomplete Combobox Dropdown */}
              {showDropdown && filteredSuggestions.length > 0 && (
                <div
                  ref={dropdownRef}
                  className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 max-h-56 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150"
                >
                  <div className="px-3 py-1 text-[10px] uppercase font-bold tracking-wider text-slate-400 flex items-center justify-between border-b border-slate-100">
                    <span>Suggested Presets</span>
                    <span className="text-[10px] text-slate-400 font-normal">
                      ↑↓ Navigate • ↵ Select
                    </span>
                  </div>
                  {filteredSuggestions.map((suggestion, idx) => {
                    const isHighlighted = idx === highlightedIndex;
                    return (
                      <div
                        key={suggestion.id}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectDropdownSuggestion(suggestion.text);
                        }}
                        className={`px-3 py-2 text-xs font-semibold cursor-pointer flex items-center justify-between transition-colors ${
                          isHighlighted
                            ? 'bg-cyan-50 text-[#00aeef]'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Tag className={`w-3.5 h-3.5 ${isHighlighted ? 'text-[#00aeef]' : 'text-slate-400'}`} />
                          <span>{suggestion.text}</span>
                        </div>
                        {isHighlighted && (
                          <span className="text-[10px] flex items-center gap-0.5 text-cyan-600 bg-cyan-100/70 px-1.5 py-0.5 rounded font-mono">
                            <span>Select</span>
                            <CornerDownLeft className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dynamic Quick Note Pills + Add Custom Button */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Frequent Suggestions
                </span>
                {loadingPresets && (
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" /> Syncing...
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="group inline-flex items-center rounded-lg bg-slate-100 hover:bg-cyan-50 border border-transparent hover:border-cyan-200 transition-all shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleAppendPreset(preset.text)}
                      className="text-[11px] px-2.5 py-1 text-slate-700 group-hover:text-[#00aeef] font-medium transition-colors cursor-pointer"
                      title={`Click to append "${preset.text}"`}
                    >
                      {preset.text}
                    </button>
                    {/* Subtle delete button for admin */}
                    {role === 'ADMIN' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePreset(preset.id, preset.text);
                        }}
                        className="hidden group-hover:flex items-center pr-2 pl-0.5 text-slate-400 hover:text-red-500 transition-colors"
                        title={`Delete preset "${preset.text}"`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}

                {/* Add Custom Preset Button / Inline Form */}
                {!isAddingCustom ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingCustom(true);
                      setPresetError(null);
                      setTimeout(() => newPresetInputRef.current?.focus(), 50);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border border-dashed border-slate-300 hover:border-[#00aeef] hover:bg-cyan-50 text-slate-600 hover:text-[#00aeef] font-semibold transition-all active:scale-95 cursor-pointer shadow-2xs"
                    title="Create and save a new note suggestion preset"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Add Custom</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-slate-50 border-2 border-[#00aeef] shadow-sm animate-in fade-in zoom-in-95 duration-150">
                    <input
                      ref={newPresetInputRef}
                      type="text"
                      placeholder="e.g. Lamination"
                      value={newPresetText}
                      onChange={(e) => {
                        setNewPresetText(e.target.value);
                        setPresetError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveCustomPreset();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setIsAddingCustom(false);
                          setNewPresetText('');
                        }
                      }}
                      className="text-xs px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00aeef] w-32 sm:w-44"
                      disabled={isSavingPreset}
                      maxLength={50}
                    />
                    <button
                      type="button"
                      onClick={handleSaveCustomPreset}
                      disabled={isSavingPreset || !newPresetText.trim()}
                      className="p-1.5 rounded-lg bg-[#00aeef] text-white hover:bg-cyan-600 disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
                      title="Save to presets"
                    >
                      {isSavingPreset ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingCustom(false);
                        setNewPresetText('');
                      }}
                      disabled={isSavingPreset}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
                      title="Cancel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {presetError && (
                <p className="text-[11px] text-red-500 font-medium">{presetError}</p>
              )}
            </div>
          </div>


          {/* Partial Payment / Credit (Udhar) Toggle & Split Panel */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsPartialPayment((prev) => {
                      const next = !prev;
                      if (next) {
                        setIsAdvanceMode(false);
                      } else {
                        setReceivedNow('');
                        setCustomerName('');
                        setCustomerPhone('');
                      }
                      return next;
                    });
                    setErrorMessage(null);
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    isPartialPayment
                      ? 'bg-amber-100 border-amber-300 text-amber-900 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300 hover:bg-amber-50/50 hover:text-amber-800'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                      isPartialPayment
                        ? 'bg-amber-600 border-amber-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {isPartialPayment && <Check className="w-2.5 h-2.5" />}
                  </span>
                  <span>Partial Payment / Credit (Udhar)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAdvanceMode((prev) => {
                      const next = !prev;
                      if (next) {
                        setIsPartialPayment(false);
                        setReceivedNow('');
                        setCartItems([]);
                      } else {
                        setCustomerName('');
                        setCustomerPhone('');
                      }
                      return next;
                    });
                    setErrorMessage(null);
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    isAdvanceMode
                      ? 'bg-teal-100 border-teal-300 text-teal-900 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-800'
                  }`}
                >
                  <Wallet className={`w-3.5 h-3.5 ${isAdvanceMode ? 'text-teal-700' : 'text-slate-400'}`} />
                  <span>Advance Deposit</span>
                </button>
              </div>

              {isAdvanceMode && parsedTotalValue > 0 && (
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg border bg-teal-50 border-teal-200 text-teal-800">
                  Open Advance Credit: ₹{parsedTotalValue.toFixed(2)}
                </span>
              )}

              {isPartialPayment && parsedTotalValue > 0 && (
                <span
                  className={`text-xs font-extrabold px-2.5 py-1 rounded-lg border ${
                    calculatedPendingBalance > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  }`}
                >
                  {calculatedPendingBalance > 0
                    ? `Pending Udhar: ₹${calculatedPendingBalance.toFixed(2)}`
                    : 'Paid in Full (₹0 pending)'}
                </span>
              )}
            </div>

            {isAdvanceMode && (
              <div className="p-4 rounded-2xl bg-teal-50/60 border border-teal-200 space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-teal-900 block">
                      Customer Name *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Sunita Sharma"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-teal-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                      disabled={submittingMode !== null}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-teal-900 block">
                      Customer Mobile (Optional)
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      pattern="\d{10}"
                      placeholder="10-digit mobile"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(normalizeIndianMobile(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-teal-300 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                      disabled={submittingMode !== null}
                    />
                  </div>
                </div>
                <p className="text-[11px] text-teal-900/90 leading-relaxed">
                  Included in today&apos;s Net Cash in Drawer / UPI Total and saved as an <strong>open advance balance</strong> (<code>ADVANCE_OPEN</code>). On delivery, adjust the final bill to collect only the remaining balance or refund any excess without double-counting revenue.
                </p>
              </div>
            )}

            {isPartialPayment && (
              <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                        Amount Received Now (₹)
                      </label>
                      {parsedTotalValue > 0 && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setReceivedNow('0')}
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-amber-200 text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            ₹0
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReceivedNow(String(Number((parsedTotalValue / 2).toFixed(2))))
                            }
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-amber-200 text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            50%
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold text-sm">
                        ₹
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max={parsedTotalValue > 0 ? parsedTotalValue : undefined}
                        placeholder="0.00"
                        value={receivedNow}
                        onChange={(e) => setReceivedNow(e.target.value)}
                        className="w-full pl-7 pr-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:border-[#00aeef]"
                        disabled={submittingMode !== null}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-amber-900 block">
                      Customer Name {calculatedPendingBalance > 0 ? '*' : '(Optional)'}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Ramesh Kumar"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00aeef]"
                      disabled={submittingMode !== null}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-amber-900 block">
                      Customer Mobile (Optional)
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      pattern="\d{10}"
                      placeholder="10-digit mobile"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(normalizeIndianMobile(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00aeef]"
                      disabled={submittingMode !== null}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-amber-900/90 leading-relaxed">
                  Only <strong>₹{safeReceivedValue.toFixed(2)}</strong> received now will be included in today&apos;s Cash / UPI totals and Net Cash in Drawer.{' '}
                  {calculatedPendingBalance > 0 && (
                    <>
                      The remaining <strong>₹{calculatedPendingBalance.toFixed(2)}</strong> will be tracked separately as a <strong>Pending Receivable</strong> (never counted as an expense).
                    </>
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Prominent Submit Action Buttons */}
          {isFullCreditEntry ? (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => handleSubmit('CASH')}
                disabled={submittingMode !== null}
                className="w-full flex items-center justify-center gap-3 px-6 py-4 sm:py-5 rounded-2xl bg-gradient-to-r from-amber-600 via-amber-500 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-extrabold text-base sm:text-lg shadow-lg shadow-amber-700/25 transition-all duration-150 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {submittingMode !== null ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <Clock className="w-6 h-6" />
                )}
                <div className="text-left">
                  <span className="block leading-none">
                    Record ₹{parsedTotalValue.toFixed(2)} as Credit (Udhar)
                  </span>
                  <span className="text-[10px] font-normal text-amber-100 opacity-90 leading-tight">
                    ₹0 added to drawer • tracked in Pending Receivables
                  </span>
                </div>
              </button>
            </div>
          ) : isSplitMode ? (
            <div className="space-y-3 pt-2">
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600" />
                      Split Payment (Cash + UPI)
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-white border border-indigo-200 text-indigo-800 font-mono">
                      Target: {formatSplitMoney(targetReceivedValue)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {targetReceivedValue > 0 && (
                      <button
                        type="button"
                        onClick={handleSplitHalf}
                        className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                      >
                        50 / 50
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplitMode(false);
                        setSplitCashInput('');
                        setSplitUpiInput('');
                        setErrorMessage(null);
                      }}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1">
                      <Banknote className="w-3 h-3 text-emerald-700" />
                      Cash Received (₹)
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold text-sm">
                        ₹
                      </span>
                      <input
                        ref={splitCashInputRef}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max={targetReceivedValue > 0 ? targetReceivedValue : undefined}
                        placeholder={
                          targetReceivedValue > 0
                            ? `e.g. ${Number((targetReceivedValue * 0.6).toFixed(0))}`
                            : '0'
                        }
                        value={splitCashInput}
                        onChange={(e) => handleSplitCashChange(e.target.value)}
                        className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-emerald-300 bg-white text-base font-extrabold text-slate-900 focus:outline-none focus:border-emerald-600"
                        disabled={submittingMode !== null}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-sky-900 flex items-center gap-1">
                      <QrCode className="w-3 h-3 text-[#0284c7]" />
                      UPI Received (₹)
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold text-sm">
                        ₹
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max={targetReceivedValue > 0 ? targetReceivedValue : undefined}
                        placeholder={
                          targetReceivedValue > 0
                            ? `e.g. ${Number((targetReceivedValue * 0.4).toFixed(0))}`
                            : '0'
                        }
                        value={splitUpiInput}
                        onChange={(e) => handleSplitUpiChange(e.target.value)}
                        className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-sky-300 bg-white text-base font-extrabold text-slate-900 focus:outline-none focus:border-[#0284c7]"
                        disabled={submittingMode !== null}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  {isSplitValid ? (
                    <span className="text-emerald-800 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      {formatSplitMoney(parsedSplitCash)} Cash + {formatSplitMoney(parsedSplitUpi)} UPI = {formatSplitMoney(targetReceivedValue)}
                      {isPartialPayment && calculatedPendingBalance > 0
                        ? ` (+ ${formatSplitMoney(calculatedPendingBalance)} Udhar)`
                        : ''}
                    </span>
                  ) : (
                    <span className="text-indigo-900/80 font-medium">
                      {!isNaN(splitSum) && targetReceivedValue > 0
                        ? `Current sum: ${formatSplitMoney(splitSum)} (must equal ${formatSplitMoney(targetReceivedValue)}, both Cash & UPI > ₹0)`
                        : 'Enter either Cash or UPI — the other amount auto-calculates.'}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSubmit('SPLIT')}
                disabled={submittingMode !== null || !isSplitValid}
                className="w-full flex items-center justify-center gap-3 px-6 py-4 sm:py-5 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-extrabold text-base sm:text-lg shadow-lg shadow-indigo-800/25 transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submittingMode === 'SPLIT' ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <ArrowLeftRight className="w-6 h-6" />
                )}
                <div className="text-left">
                  <span className="block leading-none">
                    {isSplitValid
                      ? `Record ${formatSplitMoney(targetReceivedValue)} Split (${formatSplitMoney(parsedSplitCash)} Cash + ${formatSplitMoney(parsedSplitUpi)} UPI)`
                      : 'Record Split Payment'}
                  </span>
                  <span className="text-[10px] font-normal text-indigo-100 opacity-90 leading-tight">
                    {isPartialPayment && calculatedPendingBalance > 0
                      ? `₹${calculatedPendingBalance.toFixed(2)} pending (Udhar) • stock deducted once`
                      : 'Revenue counted once • drawer & UPI updated separately'}
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              {/* CASH SUBMIT BUTTON */}
              <button
                type="button"
                onClick={() => handleSubmit('CASH')}
                disabled={submittingMode !== null}
                className="group relative flex items-center justify-center gap-2.5 px-4 py-4 sm:py-5 rounded-2xl bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-emerald-700/25 hover:shadow-emerald-700/35 transition-all duration-150 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {submittingMode === 'CASH' ? (
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                ) : (
                  <Banknote className="w-5 h-5 transition-transform group-hover:scale-110 shrink-0" />
                )}
                <div className="text-left">
                  <span className="block leading-none">
                    {isAdvanceMode
                      ? parsedTotalValue > 0
                        ? `Advance ${formatSplitMoney(parsedTotalValue)} Cash`
                        : 'Receive Advance (Cash)'
                      : isPartialPayment && calculatedPendingBalance > 0
                        ? `Receive ${formatSplitMoney(safeReceivedValue)} Cash`
                        : 'Add as Cash'}
                  </span>
                  <span className="text-[10px] font-normal text-emerald-100 opacity-90 leading-tight">
                    {isAdvanceMode
                      ? 'Saved as open advance'
                      : isPartialPayment && calculatedPendingBalance > 0
                        ? `₹${calculatedPendingBalance.toFixed(2)} pending (Udhar)`
                        : 'Physical drawer entry'}
                  </span>
                </div>
              </button>

              {/* UPI SUBMIT BUTTON */}
              <button
                type="button"
                onClick={() => handleSubmit('UPI')}
                disabled={submittingMode !== null}
                className="group relative flex items-center justify-center gap-2.5 px-4 py-4 sm:py-5 rounded-2xl bg-gradient-to-r from-[#00aeef] via-[#0284c7] to-[#0369a1] hover:from-cyan-400 hover:to-sky-600 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-cyan-800/25 hover:shadow-cyan-800/35 transition-all duration-150 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {submittingMode === 'UPI' ? (
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                ) : (
                  <QrCode className="w-5 h-5 transition-transform group-hover:scale-110 shrink-0" />
                )}
                <div className="text-left">
                  <span className="block leading-none">
                    {isAdvanceMode
                      ? parsedTotalValue > 0
                        ? `Advance ${formatSplitMoney(parsedTotalValue)} UPI`
                        : 'Receive Advance (UPI)'
                      : isPartialPayment && calculatedPendingBalance > 0
                        ? `Receive ${formatSplitMoney(safeReceivedValue)} UPI`
                        : 'Add as UPI'}
                  </span>
                  <span className="text-[10px] font-normal text-cyan-100 opacity-90 leading-tight">
                    {isAdvanceMode
                      ? 'Saved as open advance'
                      : isPartialPayment && calculatedPendingBalance > 0
                        ? `₹${calculatedPendingBalance.toFixed(2)} pending (Udhar)`
                        : 'QR Code / Soundbox'}
                  </span>
                </div>
              </button>

              {/* SPLIT (CASH + UPI) MODE BUTTON */}
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setIsSplitMode(true);
                  setTimeout(() => splitCashInputRef.current?.focus(), 40);
                }}
                disabled={submittingMode !== null}
                className="group relative flex items-center justify-center gap-2.5 px-4 py-4 sm:py-5 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-indigo-800/25 hover:shadow-indigo-800/35 transition-all duration-150 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                <ArrowLeftRight className="w-5 h-5 transition-transform group-hover:scale-110 shrink-0" />
                <div className="text-left">
                  <span className="block leading-none">Split (Cash + UPI)</span>
                  <span className="text-[10px] font-normal text-indigo-100 opacity-90 leading-tight">
                    Divide single sale
                  </span>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions Feed */}
      {showRecentFeed && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <h3 className="text-sm font-bold text-slate-800">Recent Quick Sales &amp; Udhar</h3>
            </div>
            <button
              type="button"
              onClick={() => loadRecent()}
              disabled={loadingRecent}
              className="text-xs font-semibold text-[#00aeef] hover:underline flex items-center gap-1 cursor-pointer"
            >
              {loadingRecent ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Refresh'}
            </button>
          </div>

          {/* Filter Pills + Customer Name/Mobile Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'PENDING', label: 'Udhar / Pending' },
                  { id: 'PARTIAL', label: 'Partially Paid' },
                  { id: 'SETTLED', label: 'Settled' },
                  { id: 'ADVANCE', label: 'Advance' },
                ] as const
              ).map((tab) => {
                const active = recentFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRecentFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white shadow-2xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={recentSearch}
                onChange={(e) => setRecentSearch(e.target.value)}
                placeholder="Search name or mobile..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#00aeef] text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
              {recentSearch && (
                <button
                  type="button"
                  onClick={() => setRecentSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="text-center py-6 text-slate-400 text-xs">
              {recentFilter === 'ALL' && !recentSearch.trim()
                ? 'No transactions recorded yet today. Enter a sale above to start.'
                : 'No matching transactions found for this filter.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {recentTransactions.map((tx) => {
                const isVoid = Boolean(tx.isVoid);
                const pendingAmt = Number(tx.pendingAmount) || 0;
                const totalBillAmt = getTotalBillAmount(tx);
                const totalRcvdAmt = getTotalReceivedAmount(tx);
                const hasPending = pendingAmt > 0;
                const isSettled = tx.paymentStatus === 'SETTLED';
                const isAdvanceOpen = tx.paymentStatus === 'ADVANCE_OPEN';
                const isAdvanceSettled = tx.paymentStatus === 'ADVANCE_SETTLED';
                const isAdvanceRefund = isAdvanceSettled && Number(tx.amount) < 0;
                const isFullCredit = tx.paymentStatus === 'CREDIT' || (hasPending && tx.amount === 0 && totalRcvdAmt === 0);
                const isSplit = tx.paymentMode === 'SPLIT';
                const txSplit = resolveTransactionSplit(tx);
                const callHref = buildCallHref(tx.customerPhone);
                const waHref = buildWhatsAppReminderUrl(tx);
                const createdDate = new Date(tx.createdAt);
                const updatedDate = tx.updatedAt ? new Date(tx.updatedAt) : createdDate;
                const isModified = updatedDate.getTime() > createdDate.getTime();

                const formatTimeStr = (d: Date) =>
                  d.toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true,
                  }).toLowerCase();

                const formattedTime = formatTimeStr(createdDate);
                const formattedDate = createdDate.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                });
                const formattedUpdated = formatTimeStr(updatedDate);

                const tooltipTitle = isModified
                  ? `Last modified: ${formattedUpdated}`
                  : `Created at: ${formattedDate} ${formattedTime}`;

                return (
                  <div
                    key={tx.id}
                    className={`py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs px-2.5 rounded-lg transition-colors ${
                      isVoid ? 'bg-red-50/50 text-slate-500' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      {isFullCredit && !isVoid ? (
                        <span className="w-[62px] h-[22px] flex items-center justify-center px-2 py-0.5 rounded-md font-bold text-[10px] bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                          UDHAR
                        </span>
                      ) : isSplit ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold text-[10px] border shrink-0 whitespace-nowrap ${
                            isVoid
                              ? 'bg-slate-100 text-slate-500 border-slate-200'
                              : 'bg-indigo-100 text-indigo-800 border-indigo-300 shadow-2xs'
                          }`}
                        >
                          <ArrowLeftRight className="w-3 h-3 shrink-0" />
                          <span>
                            SPLIT ({formatSplitMoney(txSplit.cash)} Cash + {formatSplitMoney(txSplit.upi)} UPI)
                          </span>
                        </span>
                      ) : (
                        <PaymentBadge3D
                          mode={tx.paymentMode}
                          isVoid={isVoid}
                          isFlipping={flippingTxIds.has(tx.id)}
                        />
                      )}
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span
                          className={`font-semibold ${
                            isVoid ? 'text-slate-500 line-through decoration-slate-400' : 'text-slate-800'
                          }`}
                        >
                          {tx.customerName
                            ? `${tx.customerName}${tx.note ? ` — ${tx.note}` : ''}`
                            : tx.note || 'General Counter Sale'}
                        </span>
                        {tx.customerPhone && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                            {tx.customerPhone}
                            {callHref && (
                              <a
                                href={callHref}
                                className="text-emerald-700 hover:text-emerald-900"
                                title={`Call ${tx.customerPhone}`}
                              >
                                <Phone className="w-2.5 h-2.5" />
                              </a>
                            )}
                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-600 hover:text-emerald-800"
                                title="Send WhatsApp reminder"
                              >
                                <MessageCircle className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </span>
                        )}
                        {hasPending && !isVoid && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                            {isFullCredit ? 'CREDIT' : 'PARTIAL'} • ₹{pendingAmt.toFixed(2)} DUE
                          </span>
                        )}
                        {isSettled && !isVoid && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200">
                            SETTLED
                          </span>
                        )}
                        {isAdvanceOpen && !isVoid && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-teal-100 text-teal-900 border border-teal-300">
                            <Wallet className="w-2.5 h-2.5" />
                            ADVANCE OPEN
                          </span>
                        )}
                        {isAdvanceSettled && !isVoid && (
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border ${
                              isAdvanceRefund
                                ? 'bg-rose-100 text-rose-800 border-rose-200'
                                : 'bg-cyan-100 text-cyan-900 border-cyan-200'
                            }`}
                          >
                            {isAdvanceRefund
                              ? 'ADVANCE REFUND'
                              : tx.advanceRefId
                                ? 'ADVANCE ADJUSTED'
                                : 'ADVANCE SETTLED'}
                          </span>
                        )}
                        {isVoid && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-red-100 text-red-600 border border-red-200">
                            VOID
                          </span>
                        )}
                        <span
                          title={tooltipTitle}
                          className="text-[10px] text-gray-400 ml-1 underline decoration-dotted underline-offset-4 cursor-help"
                        >
                          {formattedDate}, {formattedTime}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 shrink-0">
                      {isAdvanceOpen && !isVoid && (
                        <button
                          type="button"
                          onClick={() => setAdjustingAdvanceTx(tx)}
                          className="px-2 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Adjust / Complete
                        </button>
                      )}

                      {hasPending && !isVoid && (
                        <button
                          type="button"
                          onClick={() => setSettlingTx(tx)}
                          className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Settle Udhar
                        </button>
                      )}

                      <div className="text-right">
                        <span
                          className={`text-sm font-extrabold font-mono block leading-tight ${
                            isVoid || isAdvanceRefund ? 'text-rose-600' : 'text-slate-900'
                          }`}
                        >
                          {isVoid
                            ? `-₹${totalBillAmt.toFixed(2)}`
                            : isAdvanceRefund
                              ? `-₹${Math.abs(Number(tx.amount)).toFixed(2)}`
                              : hasPending || isSettled
                                ? `₹${totalRcvdAmt.toFixed(2)} rcvd`
                                : `₹${Number(tx.amount).toFixed(2)}`}
                        </span>
                        {(hasPending || isSettled) && !isVoid && (
                          <span className={`text-[10px] font-mono block ${isSettled ? 'text-emerald-700' : 'text-amber-700'}`}>
                            of ₹{totalBillAmt.toFixed(2)} bill
                          </span>
                        )}
                        {isAdvanceSettled && !isVoid && tx.totalAmount != null && (
                          <span className="text-[10px] font-mono block text-teal-700">
                            Bill ₹{Number(tx.totalAmount).toFixed(2)}
                          </span>
                        )}
                      </div>

                      {/* Action buttons: Only shown for active (non-voided) items */}
                      {!isVoid ? (
                        <div className="flex items-center gap-1">
                          {/* Switch Payment Mode (CASH <-> UPI) — hidden for full-credit and SPLIT sales */}
                          {tx.amount > 0 && !isSplit && (
                            <button
                              type="button"
                              onClick={() => handleTogglePaymentMode(tx.id)}
                              disabled={switchingTxId === tx.id || voidingTxId === tx.id}
                              className="p-1 rounded-md text-slate-400 hover:text-[#00aeef] hover:bg-cyan-50 transition-colors cursor-pointer"
                              title={`Switch to ${tx.paymentMode === 'CASH' ? 'UPI' : 'Cash'}`}
                            >
                              {switchingTxId === tx.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00aeef]" />
                              ) : (
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          {/* Trash/Void Button with 2-step inline confirmation */}
                          {confirmingVoidId === tx.id ? (
                            <div className="flex items-center gap-1 bg-red-50 border border-red-200 px-2 py-0.5 rounded-lg animate-in fade-in zoom-in-95 duration-100">
                              <span className="text-[10px] font-bold text-red-700">Void?</span>
                              <button
                                type="button"
                                onClick={() => handleConfirmVoid(tx.id)}
                                disabled={voidingTxId === tx.id}
                                className="px-1.5 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold transition-colors cursor-pointer"
                                title="Confirm void"
                              >
                                {voidingTxId === tx.id ? (
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                ) : (
                                  'Yes'
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingVoidId(null)}
                                disabled={voidingTxId === tx.id}
                                className="px-1 py-0.5 rounded hover:bg-slate-200 text-slate-500 text-[10px] font-bold transition-colors cursor-pointer"
                                title="Cancel"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmingVoidId(tx.id)}
                              disabled={voidingTxId === tx.id || switchingTxId === tx.id}
                              className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              title="Void this sale (deduct from daily total)"
                            >
                              {voidingTxId === tx.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="w-6" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <SettleUdharModal
        isOpen={Boolean(settlingTx)}
        onClose={() => setSettlingTx(null)}
        record={settlingTx}
        userRole={role}
        onSuccess={async () => {
          await loadRecent();
          onTransactionSaved?.();
        }}
      />

      <AdjustAdvanceModal
        isOpen={Boolean(adjustingAdvanceTx)}
        onClose={() => setAdjustingAdvanceTx(null)}
        record={adjustingAdvanceTx}
        userRole={role}
        onSuccess={async (result) => {
          if (result?.stockUpdates && result.stockUpdates.length > 0) {
            const byId = new Map(
              result.stockUpdates.map((u) => [u.productId, u.remainingStock])
            );
            setProductOptions((prev) =>
              prev.map((p) => (byId.has(p.id) ? { ...p, currentStock: byId.get(p.id)! } : p))
            );
          }
          await loadRecent();
          onTransactionSaved?.(result?.adjustmentTx);
        }}
      />
    </div>
  );
}
