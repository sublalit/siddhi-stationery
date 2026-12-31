'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Home,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Banknote,
  QrCode,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Sliders,
  Sparkles,
  Zap,
  Lock,
  Clock,
  FileCheck2,
  Receipt,
  User,
  AlertTriangle,
  Pencil,
  Trash2,
  Calendar,
  Save,
  ChevronDown,
  ChevronUp,
  Loader2,
  FileSpreadsheet,
  FileText,
  Phone,
  MessageCircle,
  Search,
  X,
  ArrowLeftRight,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import {
  getTodaySalesStats,
  getDailyLedgerHistory,
  getDailyLedgerExportRecords,
  getUdharLedgerRecords,
  closeDayEndLedger,
  checkPendingDayClosings,
  setOpeningCashBalance,
  deleteExpense,
  getDailyLedgerDetails,
  type UdharFilterType,
} from '@/lib/actions/sales';
import QuickSaleForm from '@/components/sales/QuickSaleForm';
import RecordExpenseModal from '@/components/sales/RecordExpenseModal';
import EditExpenseModal from '@/components/sales/EditExpenseModal';
import BackdatedCloseModal from '@/components/sales/BackdatedCloseModal';
import SettleUdharModal from '@/components/sales/SettleUdharModal';
import AdjustAdvanceModal from '@/components/sales/AdjustAdvanceModal';
import MarkShopClosedModal from '@/components/sales/MarkShopClosedModal';
import MonthYearPicker from '@/components/sales/MonthYearPicker';
import {
  buildCallHref,
  buildWhatsAppReminderUrl,
  formatSplitMoney,
  getSettledTotal,
  getTotalBillAmount,
  getTotalReceivedAmount,
  resolveTransactionSplit,
  type UdharTransactionLike,
} from '@/lib/udharHelpers';
import { getPaymentSourceMeta, isOwnerFundedSource } from '@/lib/paymentSourceHelpers';
import ExportPeriodPicker, {
  getExportPeriodDisplayLabel,
  type ExportPeriodOptionValue,
} from '@/components/sales/ExportPeriodPicker';
import {
  TableSkeleton,
  PETTY_CASH_SKELETON_COLUMNS,
  CLOSING_HISTORY_SKELETON_COLUMNS,
} from '@/components/sales/TableSkeleton';

function computeMonthlyTotalsLocal(
  records: Array<{
    totalCash: number;
    totalExpenses?: number | null;
    totalUPI: number;
    totalSales: number;
    isShopClosed?: boolean;
  }>
) {
  let cashSales = 0;
  let expenses = 0;
  let upi = 0;
  let revenue = 0;

  for (const r of records) {
    if (r.isShopClosed) continue;
    cashSales += Number(r.totalCash) || 0;
    expenses += Number(r.totalExpenses ?? 0) || 0;
    upi += Number(r.totalUPI) || 0;
    revenue += Number(r.totalSales) || 0;
  }

  return {
    cashSales: Math.round(cashSales * 100) / 100,
    expenses: Math.round(expenses * 100) / 100,
    upi: Math.round(upi * 100) / 100,
    revenue: Math.round(revenue * 100) / 100,
  };
}

const HISTORY_MONTHS = [
  { value: 1, label: 'Jan', fullLabel: 'January' },
  { value: 2, label: 'Feb', fullLabel: 'February' },
  { value: 3, label: 'Mar', fullLabel: 'March' },
  { value: 4, label: 'Apr', fullLabel: 'April' },
  { value: 5, label: 'May', fullLabel: 'May' },
  { value: 6, label: 'Jun', fullLabel: 'June' },
  { value: 7, label: 'Jul', fullLabel: 'July' },
  { value: 8, label: 'Aug', fullLabel: 'August' },
  { value: 9, label: 'Sep', fullLabel: 'September' },
  { value: 10, label: 'Oct', fullLabel: 'October' },
  { value: 11, label: 'Nov', fullLabel: 'November' },
  { value: 12, label: 'Dec', fullLabel: 'December' },
] as const;

const HISTORY_START_YEAR = 2026;

function getHistoryYearOptions() {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let year = HISTORY_START_YEAR; year <= Math.max(HISTORY_START_YEAR, currentYear); year++) {
    years.push(year);
  }
  return years;
}

function getFinancialStartYearOptions() {
  const now = new Date();
  const currentFyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const minFyStart = Math.min(HISTORY_START_YEAR - 1, currentFyStart); // includes FY 2025-26
  const startYears: number[] = [];
  for (let fy = minFyStart; fy <= currentFyStart; fy++) {
    startYears.push(fy);
  }
  return startYears;
}

export default function DailySalesPage() {
  const { role, isStaff, isLoading: authLoading } = useAuth();

  const [stats, setStats] = useState<{
    openingBalance: number;
    totalCash: number;
    totalUPI: number;
    salesCashToday?: number;
    salesUpiToday?: number;
    settledCashToday?: number;
    settledUpiToday?: number;
    totalSettledToday?: number;
    settlementCountToday?: number;
    todaySettlements?: any[];
    totalSales: number;
    totalExpenses: number;
    drawerExpenseCount?: number;
    ownerFundsToday?: number;
    ownerFundsTodayCount?: number;
    ownerHomeCashToday?: number;
    ownerBankUpiToday?: number;
    ownerCapitalTotal?: number;
    ownerCapitalCount?: number;
    netExpectedCash: number;
    totalPendingToday?: number;
    pendingTodayCount?: number;
    totalBilledToday?: number;
    allPendingTotal?: number;
    allPendingCount?: number;
    openAdvanceTotal?: number;
    openAdvanceCount?: number;
    pendingReceivables?: any[];
    totalCount: number;
    cashCount: number;
    upiCount: number;
    transactions: any[];
    expenses: any[];
    isClosed: boolean;
    closedLedger: any | null;
  } | null>(null);

  // Udhar / Pending Receivables Filter & Search State
  const [udharFilter, setUdharFilter] = useState<UdharFilterType>('PENDING');
  const [udharSearch, setUdharSearch] = useState('');
  const [udharRecords, setUdharRecords] = useState<UdharTransactionLike[]>([]);
  const [udharLoading, setUdharLoading] = useState(false);
  const [udharTotalPending, setUdharTotalPending] = useState(0);
  const [udharPendingCount, setUdharPendingCount] = useState(0);
  const [udharOpenAdvanceTotal, setUdharOpenAdvanceTotal] = useState(0);
  const [udharOpenAdvanceCount, setUdharOpenAdvanceCount] = useState(0);
  const [settlingUdharRecord, setSettlingUdharRecord] = useState<UdharTransactionLike | null>(null);
  const [adjustingAdvanceRecord, setAdjustingAdvanceRecord] = useState<UdharTransactionLike | null>(null);
  const [isMarkClosedModalOpen, setIsMarkClosedModalOpen] = useState(false);

  const [history, setHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyMonth, setHistoryMonth] = useState(() => new Date().getMonth() + 1);
  const [historyYear, setHistoryYear] = useState(() => new Date().getFullYear());

  const selectedHistoryMonth = HISTORY_MONTHS.find((m) => m.value === historyMonth);

  const monthlyTotals = useMemo(() => computeMonthlyTotalsLocal(history), [history]);
  const hasLoadedInitialRef = useRef(false);
  const lastFetchedMonthRef = useRef<string | null>(null);
  const [exportPeriod, setExportPeriod] = useState<ExportPeriodOptionValue>({
    kind: 'CURRENT_MONTH',
  });
  const [exportingFormat, setExportingFormat] = useState<'excel' | 'pdf' | null>(null);
  const [exportStatus, setExportStatus] = useState<{
    tone: 'loading' | 'success' | 'info';
    text: string;
  } | null>(null);
  const historyYears = useMemo(() => getHistoryYearOptions(), []);
  const financialStartYears = useMemo(() => getFinancialStartYearOptions(), []);
  const [pendingDays, setPendingDays] = useState<any[]>([]);
  const [selectedPendingDay, setSelectedPendingDay] = useState<any | null>(null);
  const [isBackdatedModalOpen, setIsBackdatedModalOpen] = useState(false);

  // Accordion Expandable History Row State
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [rowDetailsCache, setRowDetailsCache] = useState<
    Record<
      string,
      {
        loading: boolean;
        transactions: any[];
        expenses: any[];
        error?: string;
      }
    >
  >({});

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [closingActionLoading, setClosingActionLoading] = useState(false);
  const [closingSuccessMsg, setClosingSuccessMsg] = useState<string | null>(null);
  const [closingErrorMsg, setClosingErrorMsg] = useState<string | null>(null);
  const historyCacheRef = useRef<Map<string, any[]>>(new Map());

  // Opening Balance State
  const [openingBalanceInput, setOpeningBalanceInput] = useState<string>('0');
  const [savingOpeningBalance, setSavingOpeningBalance] = useState(false);

  // Manual Override Form State (Option B)
  const [manualCash, setManualCash] = useState<string>('');
  const [manualUPI, setManualUPI] = useState<string>('');
  const [activeClosingTab, setActiveClosingTab] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [showQuickSaleDrawer, setShowQuickSaleDrawer] = useState(false);

  // Modals
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<any | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  const fetchData = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent' = 'silent') => {
      if (authLoading) return;
      if (isStaff) {
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      try {
        if (mode === 'initial') {
          setLoading(true);
        } else if (mode === 'refresh') {
          setIsRefreshing(true);
        }
        setClosingErrorMsg(null);

        // Parallelize all independent server calls into a single round-trip wave
        const [statsRes, historyRes, pendingRes, udharRes] = await Promise.all([
          getTodaySalesStats(role),
          getDailyLedgerHistory(role, historyMonth, historyYear),
          checkPendingDayClosings(role),
          getUdharLedgerRecords(udharFilter, udharSearch, role),
        ]);

        if (statsRes.success) {
          setStats(statsRes as any);
          setOpeningBalanceInput(String((statsRes as any).openingBalance ?? 0));
        }

        const monthKey = `${historyYear}-${historyMonth}`;
        setHistory(historyRes);
        historyCacheRef.current.set(monthKey, historyRes);
        lastFetchedMonthRef.current = monthKey;

        if (pendingRes.success) {
          setPendingDays(pendingRes.pendingDays || []);
        }

        if (udharRes.success) {
          setUdharRecords(udharRes.records);
          setUdharTotalPending(udharRes.totalPendingAmount);
          setUdharPendingCount(udharRes.totalPendingCount);
          setUdharOpenAdvanceTotal(udharRes.openAdvanceTotal);
          setUdharOpenAdvanceCount(udharRes.openAdvanceCount);
        }

        hasLoadedInitialRef.current = true;
      } catch (err: any) {
        setClosingErrorMsg(err?.message || 'Failed to load sales data');
      } finally {
        if (mode === 'initial') {
          setLoading(false);
        } else if (mode === 'refresh') {
          setIsRefreshing(false);
        }
      }
      // Intentionally omit udharFilter/udharSearch & historyMonth/historyYear here so
      // filter/month changes only re-fetch their own slice without reloading the entire page.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [authLoading, role, isStaff]
  );

  // Manual Refresh handler: dedicated isRefreshing state always cleared in finally
  const handleManualRefresh = useCallback(async () => {
    if (isRefreshing || authLoading || isStaff) return;
    try {
      setIsRefreshing(true);
      setClosingErrorMsg(null);

      const [statsRes, historyRes, pendingRes, udharRes] = await Promise.all([
        getTodaySalesStats(role),
        getDailyLedgerHistory(role, historyMonth, historyYear),
        checkPendingDayClosings(role),
        getUdharLedgerRecords(udharFilter, udharSearch, role),
      ]);

      if (statsRes.success) {
        setStats(statsRes as any);
        setOpeningBalanceInput(String((statsRes as any).openingBalance ?? 0));
      }

      const monthKey = `${historyYear}-${historyMonth}`;
      setHistory(historyRes);
      historyCacheRef.current.set(monthKey, historyRes);
      lastFetchedMonthRef.current = monthKey;

      if (pendingRes.success) {
        setPendingDays(pendingRes.pendingDays || []);
      }

      if (udharRes.success) {
        setUdharRecords(udharRes.records);
        setUdharTotalPending(udharRes.totalPendingAmount);
        setUdharPendingCount(udharRes.totalPendingCount);
      }
    } catch (err: any) {
      setClosingErrorMsg(err?.message || 'Failed to refresh sales data');
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, authLoading, isStaff, role, historyMonth, historyYear, udharFilter, udharSearch]);

  // Silent today-only sync (never disables Refresh or re-fetches closing history)
  const syncTodayStatsSilently = useCallback(async () => {
    if (authLoading || isStaff) return;
    try {
      const statsRes = await getTodaySalesStats(role);
      if (statsRes.success) {
        setStats(statsRes as any);
        setOpeningBalanceInput(String((statsRes as any).openingBalance ?? 0));
      }
    } catch (err) {
      console.error('Background EOD stats sync failed:', err);
    }
  }, [authLoading, isStaff, role]);

  const fetchHistoryOnly = useCallback(
    async (month: number, year: number) => {
      if (authLoading || isStaff) return;
      const monthKey = `${year}-${month}`;
      const cached = historyCacheRef.current.get(monthKey);
      if (cached) {
        setHistory(cached);
        lastFetchedMonthRef.current = monthKey;
        return;
      }
      try {
        setHistoryLoading(true);
        const historyRes = await getDailyLedgerHistory(role, month, year);
        setHistory(historyRes);
        historyCacheRef.current.set(monthKey, historyRes);
        lastFetchedMonthRef.current = monthKey;
      } catch (err: any) {
        setClosingErrorMsg(err?.message || 'Failed to load closing history');
      } finally {
        setHistoryLoading(false);
      }
    },
    [authLoading, isStaff, role]
  );

  const fetchUdharRecords = useCallback(async () => {
    if (authLoading || isStaff) return;
    try {
      setUdharLoading(true);
      const res = await getUdharLedgerRecords(udharFilter, udharSearch, role);
      if (res.success) {
        setUdharRecords(res.records);
        setUdharTotalPending(res.totalPendingAmount);
        setUdharPendingCount(res.totalPendingCount);
        setUdharOpenAdvanceTotal(res.openAdvanceTotal);
        setUdharOpenAdvanceCount(res.openAdvanceCount);
      }
    } catch (err) {
      console.error('Failed to fetch Udhar records:', err);
    } finally {
      setUdharLoading(false);
    }
  }, [authLoading, isStaff, role, udharFilter, udharSearch]);

  // Optimistic local update on Quick Sale save — never blocks UI, never disables Refresh, never re-fetches full history
  const handleQuickSaleSaved = useCallback(
    (savedTx?: any) => {
      if (savedTx && !savedTx.isVoid) {
        const received = Number(savedTx.amount) || 0;
        const pending = Number(savedTx.pendingAmount) || 0;
        const split = resolveTransactionSplit(savedTx);
        const cashPart = split.cash;
        const upiPart = split.upi;

        setStats((prev) => {
          if (!prev) return prev;
          const alreadyExists = prev.transactions.some((t: any) => t.id === savedTx.id);
          if (alreadyExists) return prev;

          const nextTotalCash = Number((prev.totalCash + cashPart).toFixed(2));
          const nextTotalUPI = Number((prev.totalUPI + upiPart).toFixed(2));
          const nextSalesCash = Number(
            ((prev.salesCashToday ?? prev.totalCash) + cashPart).toFixed(2)
          );
          const nextSalesUPI = Number(
            ((prev.salesUpiToday ?? prev.totalUPI) + upiPart).toFixed(2)
          );
          const nextTotalSales = Number((prev.totalSales + received).toFixed(2));
          const nextNetCash = Number(
            (prev.openingBalance + nextTotalCash - prev.totalExpenses).toFixed(2)
          );
          const nextPendingToday = Number(
            ((prev.totalPendingToday || 0) + (pending > 0 ? pending : 0)).toFixed(2)
          );

          return {
            ...prev,
            transactions: [savedTx, ...prev.transactions],
            totalCash: nextTotalCash,
            totalUPI: nextTotalUPI,
            salesCashToday: nextSalesCash,
            salesUpiToday: nextSalesUPI,
            totalSales: nextTotalSales,
            netExpectedCash: nextNetCash,
            totalCount: prev.totalCount + 1,
            cashCount: prev.cashCount + (cashPart > 0 ? 1 : 0),
            upiCount: prev.upiCount + (upiPart > 0 ? 1 : 0),
            totalPendingToday: nextPendingToday,
            pendingTodayCount: (prev.pendingTodayCount || 0) + (pending > 0 ? 1 : 0),
            allPendingTotal: Number(
              ((prev.allPendingTotal || 0) + (pending > 0 ? pending : 0)).toFixed(2)
            ),
            allPendingCount: (prev.allPendingCount || 0) + (pending > 0 ? 1 : 0),
            openAdvanceTotal: Number(
              (
                (prev.openAdvanceTotal || 0) +
                (savedTx.paymentStatus === 'ADVANCE_OPEN' ? received : 0)
              ).toFixed(2)
            ),
            openAdvanceCount:
              (prev.openAdvanceCount || 0) +
              (savedTx.paymentStatus === 'ADVANCE_OPEN' ? 1 : 0),
          };
        });

        if (savedTx.paymentStatus === 'ADVANCE_OPEN' && received > 0) {
          setUdharOpenAdvanceTotal((prev) => Number((prev + received).toFixed(2)));
          setUdharOpenAdvanceCount((prev) => prev + 1);
          if ((udharFilter === 'ALL' || udharFilter === 'ADVANCE') && !udharSearch.trim()) {
            setUdharRecords((prev) =>
              prev.some((r) => r.id === savedTx.id) ? prev : [savedTx, ...prev]
            );
          }
        }

        if (pending > 0) {
          setUdharTotalPending((prev) => Number((prev + pending).toFixed(2)));
          setUdharPendingCount((prev) => prev + 1);
          const matchesFilter =
            udharFilter === 'ALL' ||
            udharFilter === 'PENDING' ||
            (udharFilter === 'PARTIAL' && savedTx.paymentStatus === 'PARTIAL');
          if (matchesFilter && !udharSearch.trim()) {
            setUdharRecords((prev) =>
              prev.some((r) => r.id === savedTx.id) ? prev : [savedTx, ...prev]
            );
          }
        }
      }

      // Silent background sync of today's totals only (no skeletons, no Refresh lock, no history re-fetch)
      void syncTodayStatsSilently();
      if (!savedTx) {
        void fetchUdharRecords();
      }
    },
    [udharFilter, udharSearch, syncTodayStatsSilently, fetchUdharRecords]
  );

  // Initial single parallel load once auth finishes resolving
  useEffect(() => {
    if (authLoading) return;
    fetchData('initial');
  }, [authLoading, fetchData]);

  // Switching history month/year fetches ONLY that month's ledger rows
  useEffect(() => {
    if (!hasLoadedInitialRef.current) return;
    const key = `${historyYear}-${historyMonth}`;
    if (lastFetchedMonthRef.current === key) return;
    fetchHistoryOnly(historyMonth, historyYear);
  }, [historyMonth, historyYear, fetchHistoryOnly]);

  // Debounced Udhar filter/search runs ONLY after initial parallel mount load
  useEffect(() => {
    if (!hasLoadedInitialRef.current) return;
    const timer = setTimeout(() => {
      fetchUdharRecords();
    }, 180);
    return () => clearTimeout(timer);
  }, [udharFilter, udharSearch, fetchUdharRecords]);

  // Save Opening Balance
  const handleSaveOpeningBalance = async () => {
    const val = parseFloat(openingBalanceInput);
    if (isNaN(val) || val < 0) {
      setClosingErrorMsg('Opening cash drawer balance must be a valid non-negative number.');
      return;
    }

    try {
      setSavingOpeningBalance(true);
      setClosingErrorMsg(null);
      const res = await setOpeningCashBalance({ openingBalance: val }, role);
      if (!res.success) {
        setClosingErrorMsg(res.error || 'Failed to save opening balance');
        return;
      }
      setClosingSuccessMsg(`Opening cash balance set to ₹${val.toFixed(2)}.`);
      await fetchData();
    } catch (err: any) {
      setClosingErrorMsg(err?.message || 'Failed to update opening balance');
    } finally {
      setSavingOpeningBalance(false);
    }
  };

  // Option A: Close Day with Auto Totals
  const handleAutoClose = async () => {
    if (!stats) return;
    try {
      setClosingActionLoading(true);
      setClosingErrorMsg(null);
      setClosingSuccessMsg(null);

      const res = await closeDayEndLedger(
        {
          openingBalance: stats.openingBalance,
          totalCash: stats.totalCash,
          totalUPI: stats.totalUPI,
          totalExpenses: stats.totalExpenses,
          totalOwnerFunds: stats.ownerFundsToday || 0,
          netExpectedCash: stats.netExpectedCash,
          totalReceivables: stats.totalPendingToday || 0,
          isManualEntry: false,
          closedByRole: role,
        },
        role
      );

      if (!res.success) {
        setClosingErrorMsg(res.error || 'Failed to close day');
        return;
      }

      setClosingSuccessMsg(
        `Day successfully closed with Auto Totals! Net Cash: ₹${stats.netExpectedCash.toFixed(2)}, Total Sales: ₹${stats.totalSales.toFixed(2)}.`
      );
      await fetchData();
    } catch (err: any) {
      setClosingErrorMsg(err?.message || 'Failed to close day');
    } finally {
      setClosingActionLoading(false);
    }
  };

  // Option B: Close Day with Manual Override (Rush Mode)
  const handleManualClose = async (e: React.FormEvent) => {
    e.preventDefault();
    setClosingErrorMsg(null);
    setClosingSuccessMsg(null);

    const parsedCash = parseFloat(manualCash);
    const parsedUPI = parseFloat(manualUPI);

    if (isNaN(parsedCash) || parsedCash < 0 || isNaN(parsedUPI) || parsedUPI < 0) {
      setClosingErrorMsg('Please enter valid, non-negative amounts for Cash and UPI.');
      return;
    }

    try {
      setClosingActionLoading(true);
      const openBal = stats?.openingBalance || 0;
      const res = await closeDayEndLedger(
        {
          openingBalance: openBal,
          totalCash: parsedCash,
          totalUPI: parsedUPI,
          totalExpenses: stats?.totalExpenses || 0,
          totalOwnerFunds: stats?.ownerFundsToday || 0,
          netExpectedCash: (openBal + parsedCash) - (stats?.totalExpenses || 0),
          totalReceivables: stats?.totalPendingToday || 0,
          isManualEntry: true,
          closedByRole: role,
        },
        role
      );

      if (!res.success) {
        setClosingErrorMsg(res.error || 'Failed to close day');
        return;
      }

      const total = parsedCash + parsedUPI;
      setClosingSuccessMsg(`Day closed via Manual Override! Total: ₹${total.toFixed(2)}`);
      setManualCash('');
      setManualUPI('');
      await fetchData();
    } catch (err: any) {
      setClosingErrorMsg(err?.message || 'Failed to close day');
    } finally {
      setClosingActionLoading(false);
    }
  };

  // Delete Expense Handler with confirmation & Time-Lock check
  const handleDeleteExpense = async (expense: any) => {
    if (stats?.isClosed) {
      setClosingErrorMsg('Locked: Day has already been closed. Petty cash vouchers cannot be deleted.');
      return;
    }

    if (!window.confirm(`Are you sure you want to delete the voucher of ₹${expense.amount} for "${expense.reason}"?`)) {
      return;
    }

    try {
      setDeletingExpenseId(expense.id);
      const res = await deleteExpense(expense.id, role);
      if (!res.success) {
        setClosingErrorMsg(res.error || 'Failed to delete expense');
        return;
      }
      setClosingSuccessMsg('Petty cash voucher deleted.');
      await fetchData();
    } catch (err: any) {
      setClosingErrorMsg(err?.message || 'Failed to delete expense');
    } finally {
      setDeletingExpenseId(null);
    }
  };

  // Toggle Accordion Row & Fetch Details On-Demand
  const handleToggleRow = async (recordId: string, recordDate: string | Date) => {
    if (expandedRowId === recordId) {
      setExpandedRowId(null);
      return;
    }

    setExpandedRowId(recordId);

    // If details already cached and not loading, skip refetching
    if (rowDetailsCache[recordId] && !rowDetailsCache[recordId].loading) {
      return;
    }

    // Set loading indicator in cache
    setRowDetailsCache((prev) => ({
      ...prev,
      [recordId]: { loading: true, transactions: [], expenses: [] },
    }));

    try {
      const res = await getDailyLedgerDetails(recordDate, role);
      if (res.success) {
        setRowDetailsCache((prev) => ({
          ...prev,
          [recordId]: {
            loading: false,
            transactions: res.transactions || [],
            expenses: res.expenses || [],
          },
        }));
      } else {
        setRowDetailsCache((prev) => ({
          ...prev,
          [recordId]: {
            loading: false,
            transactions: [],
            expenses: [],
            error: res.error || 'Failed to load details',
          },
        }));
      }
    } catch (err: any) {
      setRowDetailsCache((prev) => ({
        ...prev,
        [recordId]: {
          loading: false,
          transactions: [],
          expenses: [],
          error: err?.message || 'Failed to load details',
        },
      }));
    }
  };

  const handleExportHistory = async (format: 'excel' | 'pdf') => {
    if (exportingFormat !== null) return;
    if (exportPeriod.kind === 'CURRENT_MONTH' && (loading || history.length === 0)) return;

    const monthLabel = selectedHistoryMonth?.fullLabel ?? String(historyMonth);
    const periodLabel = getExportPeriodDisplayLabel(exportPeriod, monthLabel, historyYear);
    const formatLabel = format === 'excel' ? 'Excel' : 'PDF';

    try {
      setExportingFormat(format);
      setClosingErrorMsg(null);

      if (exportPeriod.kind === 'CURRENT_MONTH') {
        setExportStatus({
          tone: 'loading',
          text: `Preparing ${formatLabel} (${history.length} record${history.length === 1 ? '' : 's'})...`,
        });
        // Lazy-load export utilities & xlsx/jspdf only when the user clicks Export
        const exportMod = await import('@/lib/exportDayEndHistory');

        if (format === 'excel') {
          await exportMod.exportDayEndHistoryToExcel({
            records: history,
            monthLabel,
            year: historyYear,
          });
        } else {
          await exportMod.exportDayEndHistoryToPdf({
            records: history,
            monthLabel,
            year: historyYear,
          });
        }

        setExportStatus({
          tone: 'success',
          text: `Exported ${history.length} closing record${history.length === 1 ? '' : 's'} for ${monthLabel} ${historyYear} (${formatLabel}).`,
        });
        return;
      }

      // Full-year / Financial-year export: fetch on-demand and lazy-load export bundle in parallel
      setExportStatus({
        tone: 'loading',
        text: `Fetching all closing records for ${periodLabel}...`,
      });

      const [res, exportMod] = await Promise.all([
        getDailyLedgerExportRecords(exportPeriod, role),
        import('@/lib/exportDayEndHistory'),
      ]);
      if (!res.success) {
        setExportStatus(null);
        setClosingErrorMsg(res.error || `Failed to fetch closing records for ${periodLabel}`);
        return;
      }

      if (res.count === 0) {
        setExportStatus({
          tone: 'info',
          text: `No day-end closing records found for ${periodLabel}.`,
        });
        return;
      }

      setExportStatus({
        tone: 'loading',
        text: `Generating ${formatLabel} for ${periodLabel} (${res.count} record${res.count === 1 ? '' : 's'})...`,
      });

      if (format === 'excel') {
        await exportMod.exportDayEndAnnualHistoryToExcel({
          records: res.records,
          period: exportPeriod,
        });
      } else {
        await exportMod.exportDayEndAnnualHistoryToPdf({
          records: res.records,
          period: exportPeriod,
        });
      }

      setExportStatus({
        tone: 'success',
        text: `Exported ${res.count} closing record${res.count === 1 ? '' : 's'} for ${periodLabel} (${formatLabel}).`,
      });
    } catch (err: unknown) {
      setExportStatus(null);
      const message =
        err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()} report`;
      setClosingErrorMsg(message);
    } finally {
      setExportingFormat(null);
    }
  };

  const isCurrentMonthExportEmpty =
    exportPeriod.kind === 'CURRENT_MONTH' && (loading || historyLoading || history.length === 0);
  const selectedExportLabel = getExportPeriodDisplayLabel(
    exportPeriod,
    selectedHistoryMonth?.fullLabel ?? String(historyMonth),
    historyYear
  );

  // RBAC Guard: Strictly block STAFF from accessing this dashboard
  if (isStaff) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-8 bg-white rounded-3xl border border-red-200 shadow-xl text-center space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-red-100 border border-red-200 text-red-600 flex items-center justify-center mx-auto shadow-sm">
          <Lock className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-xs font-extrabold text-red-700 uppercase tracking-wider">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>403 Access Denied — RBAC Protected</span>
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">
            Restricted Financial Dashboard
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Day-End Closing (EOD) metrics, opening cash float, and ledger reconciliations are strictly restricted to <strong>Manager</strong> and <strong>Admin</strong> roles.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-left text-xs text-amber-900 space-y-1">
          <p className="font-bold flex items-center gap-1.5 text-amber-800">
            <AlertCircle className="w-4 h-4 text-amber-600" />
            Cashier & Staff Instructions:
          </p>
          <p className="text-slate-600">
            You can enter instant counter sales on the Quick Sale Counter. All recorded sales are automatically forwarded to management for end-of-day reconciliation.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            href="/quick-sale"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#00aeef] hover:bg-[#0284c7] text-white font-bold text-xs shadow-md transition-all active:scale-95"
          >
            <Zap className="w-4 h-4" />
            <span>Go to Quick Sale Counter</span>
          </Link>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all"
          >
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </div>
    );
  }

  // Calculated variance for manual override vs Net Cash In Drawer
  const manualCashNum = parseFloat(manualCash) || 0;
  const manualUPINum = parseFloat(manualUPI) || 0;
  const manualTotal = manualCashNum + manualUPINum;
  const cashVariance = stats ? manualCashNum - stats.netExpectedCash : 0;

  return (
    <div className="w-full max-w-7xl min-w-0 mx-auto space-y-6 sm:space-y-8 overflow-x-clip">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
        <Home className="w-3.5 h-3.5 text-slate-400" />
        <Link href="/" className="hover:text-slate-800 transition-colors">
          Dashboard
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-slate-800 font-semibold">Day-End Closing (EOD)</span>
      </div>

      {/* PROMPT 1: PROMINENT RED WARNING BANNER FOR MISSED / UNCLOSED PAST DAYS */}
      {pendingDays.length > 0 && (
        <div className="space-y-3 animate-in slide-in-from-top-3 duration-200">
          {pendingDays.map((missedDay) => (
            <div
              key={missedDay.dateKey}
              className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white shadow-lg shadow-red-700/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-red-400/40"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-6 h-6 text-white animate-pulse" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black tracking-tight flex flex-wrap items-center gap-2 break-words">
                    ⚠️ You have missed a Day-End Close for {missedDay.formattedDate}.
                  </h3>
                  <p className="text-xs text-red-100 mt-0.5 leading-relaxed break-words">
                    This past day has <strong>{missedDay.transactionCount} counter sales</strong> (Cash: ₹{missedDay.totalCash.toFixed(2)}, UPI: ₹{missedDay.totalUPI.toFixed(2)}, Expenses: ₹{missedDay.totalExpenses.toFixed(2)}) without a finalized ledger entry. Please close it first to keep audit books accurate.
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  setSelectedPendingDay(missedDay);
                  setIsBackdatedModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-red-700 hover:bg-red-50 text-xs font-black shadow-md transition-all active:scale-95 shrink-0 cursor-pointer"
              >
                <CalendarCheck className="w-4 h-4 text-red-600" />
                <span>Backdated Close for {missedDay.formattedDate}</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Backdated Close Modal */}
      <BackdatedCloseModal
        isOpen={isBackdatedModalOpen}
        onClose={() => {
          setIsBackdatedModalOpen(false);
          setSelectedPendingDay(null);
        }}
        dayData={selectedPendingDay}
        onSuccess={fetchData}
      />

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight break-words">
              Daily Sales, Expenses & EOD Closing
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-50 border border-cyan-200 text-[#0284c7] shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" />
              {role} View
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 break-words">
            Reconcile opening cash float, counter sales, petty cash payouts, and execute time-locked day closing.
          </p>
        </div>

        {/* Action Buttons: Red "Record Expense", Quick Sale, and Refresh */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
          <button
            onClick={() => setIsExpenseModalOpen(true)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 hover:from-rose-500 hover:to-red-500 text-white text-xs font-bold transition-all shadow-sm shadow-rose-700/25 active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <TrendingDown className="w-4 h-4 shrink-0" />
            <span>Record Expense</span>
          </button>

          <button
            onClick={() => setShowQuickSaleDrawer(!showQuickSaleDrawer)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition-all active:scale-95 whitespace-nowrap"
          >
            <Zap className="w-4 h-4 text-[#00aeef] shrink-0" />
            <span>{showQuickSaleDrawer ? 'Hide Quick Sale' : '+ Log Quick Sale'}</span>
          </button>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all shadow-sm active:scale-95 disabled:opacity-50 whitespace-nowrap cursor-pointer disabled:cursor-wait"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Record Expense Modal */}
      <RecordExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        onExpenseRecorded={fetchData}
      />

      {/* Edit Expense Modal */}
      <EditExpenseModal
        isOpen={!!editingExpense}
        onClose={() => setEditingExpense(null)}
        expense={editingExpense}
        onSuccess={fetchData}
      />

      {/* Settle Udhar Modal */}
      <SettleUdharModal
        isOpen={Boolean(settlingUdharRecord)}
        onClose={() => setSettlingUdharRecord(null)}
        record={settlingUdharRecord}
        userRole={role}
        onSuccess={async () => {
          await Promise.all([fetchData(), fetchUdharRecords()]);
        }}
      />

      {/* Adjust / Complete Advance Modal */}
      <AdjustAdvanceModal
        isOpen={Boolean(adjustingAdvanceRecord)}
        onClose={() => setAdjustingAdvanceRecord(null)}
        record={adjustingAdvanceRecord}
        userRole={role}
        onSuccess={async () => {
          await Promise.all([fetchData(), fetchUdharRecords()]);
        }}
      />

      {/* Mark Shop Closed / Holiday Modal */}
      <MarkShopClosedModal
        isOpen={isMarkClosedModalOpen}
        onClose={() => setIsMarkClosedModalOpen(false)}
        defaultOpeningBalance={stats?.openingBalance || 0}
        userRole={role}
        onSuccess={async () => {
          setClosingSuccessMsg('Date marked as Shop Closed / Holiday (₹0 sales, float preserved).');
          await fetchData();
        }}
      />

      {/* Collapsible Quick Sale Entry Area */}
      {showQuickSaleDrawer && (
        <div className="p-6 bg-cyan-50/50 rounded-2xl border-2 border-cyan-200/80 animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#00aeef]" />
              Quick Counter Sale (Immediate Sync)
            </h3>
            <button
              onClick={() => setShowQuickSaleDrawer(false)}
              className="text-xs text-slate-400 hover:text-slate-600 font-semibold"
            >
              Close
            </button>
          </div>
          <QuickSaleForm
            onTransactionSaved={handleQuickSaleSaved}
            showRecentFeed={false}
          />
        </div>
      )}

      {/* Feedback Messages */}
      {closingSuccessMsg && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 animate-in fade-in duration-150">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <p className="text-sm font-bold">{closingSuccessMsg}</p>
        </div>
      )}

      {closingErrorMsg && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 animate-in fade-in duration-150">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          <p className="text-sm font-bold">{closingErrorMsg}</p>
        </div>
      )}

      {/* PROMPT 2 PHASE 1: OPENING CASH DRAWER BALANCE BAR */}
      <div className="w-full min-w-0 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <Banknote className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 break-words">
                Opening Cash Drawer Float (Start of Day)
              </span>
              <span className="text-[10px] bg-slate-100 text-slate-600 font-mono px-2 py-0.5 rounded shrink-0">
                Current: ₹{(stats?.openingBalance || 0).toFixed(2)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 break-words">
              Initial float change in drawer. Factored into Net Cash: <code className="text-slate-700 font-mono font-bold break-words">(Opening + Cash Sales) - Expenses</code>
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <div className="relative w-full sm:w-44">
            <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold text-xs">
              ₹
            </span>
            <input
              type="number"
              step="any"
              min="0"
              placeholder="0.00"
              value={openingBalanceInput}
              onChange={(e) => setOpeningBalanceInput(e.target.value)}
              className="w-full pl-7 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#00aeef]"
              disabled={stats?.isClosed}
            />
          </div>
          <button
            onClick={handleSaveOpeningBalance}
            disabled={savingOpeningBalance || stats?.isClosed}
            className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all shadow-sm active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Save className="w-3.5 h-3.5 text-cyan-400" />
            <span>{savingOpeningBalance ? 'Saving...' : 'Set Float'}</span>
          </button>
        </div>
      </div>

      {/* Live Stats Cards: Opening Float, Cash Sales, Expenses, Net Cash in Drawer, UPI, Total */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 w-full min-w-0">
        {/* Card 1: Opening Balance Float */}
        <div className="min-w-0 w-full bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-amber-300 transition-colors">
          <div className="flex items-center justify-between text-slate-500 mb-2 gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Opening Float
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Banknote className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900 tracking-tight break-words">
            ₹{stats ? stats.openingBalance.toFixed(2) : '0.00'}
          </div>
          <div className="mt-2 text-[10px] text-slate-400 border-t border-slate-100 pt-1.5">
            Drawer Start Float
          </div>
        </div>

        {/* Card 2: Today's Cash Sales */}
        <div className="min-w-0 w-full bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-emerald-300 transition-colors">
          <div className="flex items-center justify-between text-slate-500 mb-2 gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Cash Sales
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Banknote className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-emerald-800 tracking-tight break-words">
            +₹{stats ? stats.totalCash.toFixed(2) : '0.00'}
          </div>
          <div className="mt-2 text-[10px] text-slate-400 border-t border-slate-100 pt-1.5">
            {stats?.cashCount || 0} Cash Sales
            {(stats?.settledCashToday || 0) > 0 && (
              <span className="block text-emerald-700 font-semibold">
                +₹{(stats?.settledCashToday || 0).toFixed(2)} Udhar recovery
              </span>
            )}
          </div>
        </div>

        {/* Card 3: Today's Expenses (Petty Cash) in Red */}
        <div className="min-w-0 w-full bg-white rounded-2xl p-4 border border-rose-200 shadow-sm relative overflow-hidden group hover:border-rose-400 transition-colors bg-gradient-to-b from-rose-50/30 to-white">
          <div className="flex items-center justify-between text-slate-500 mb-2 gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
              Total Expenses
            </span>
            <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <TrendingDown className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-rose-600 tracking-tight break-words">
            -₹{stats ? stats.totalExpenses.toFixed(2) : '0.00'}
          </div>
          <div className="mt-2 text-[10px] text-rose-600/80 border-t border-rose-100 pt-1.5 flex items-center justify-between">
            <span>{stats?.drawerExpenseCount ?? stats?.expenses?.filter((e: any) => !isOwnerFundedSource(e.paymentSource)).length ?? 0} Galla Vouchers</span>
            <button
              onClick={() => setIsExpenseModalOpen(true)}
              className="font-bold text-rose-700 hover:underline"
            >
              + Add
            </button>
          </div>
        </div>

        {/* Card 4: Net Cash in Drawer (Formula: Opening + Cash - Expenses) */}
        <div className="min-w-0 w-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-4 shadow-md shadow-emerald-800/20 relative overflow-hidden">
          <div className="flex items-center justify-between text-emerald-100 mb-2 gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">
              Net Cash in Drawer
            </span>
            <div className="w-7 h-7 rounded-lg bg-white/20 text-white flex items-center justify-center shrink-0">
              <Banknote className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-white tracking-tight break-words">
            ₹{stats ? stats.netExpectedCash.toFixed(2) : '0.00'}
          </div>
          <div className="mt-2 text-[10px] text-emerald-100/90 border-t border-white/20 pt-1.5">
            Physical Cash to Count
          </div>
        </div>

        {/* Card 5: Today's UPI Total */}
        <div className="min-w-0 w-full bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-cyan-300 transition-colors">
          <div className="flex items-center justify-between text-slate-500 mb-2 gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              UPI Total (Bank)
            </span>
            <div className="w-7 h-7 rounded-lg bg-cyan-50 text-[#00aeef] flex items-center justify-center shrink-0">
              <QrCode className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900 tracking-tight break-words">
            ₹{stats ? stats.totalUPI.toFixed(2) : '0.00'}
          </div>
          <div className="mt-2 text-[10px] text-slate-400 border-t border-slate-100 pt-1.5">
            {stats?.upiCount || 0} Soundbox Txns
            {(stats?.settledUpiToday || 0) > 0 && (
              <span className="block text-[#0284c7] font-semibold">
                +₹{(stats?.settledUpiToday || 0).toFixed(2)} Udhar recovery
              </span>
            )}
          </div>
        </div>

        {/* Card 6: Total Revenue */}
        <div className="min-w-0 w-full bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-purple-300 transition-colors">
          <div className="flex items-center justify-between text-slate-500 mb-2 gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Total Revenue
            </span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-purple-950 tracking-tight break-words">
            ₹{stats ? stats.totalSales.toFixed(2) : '0.00'}
          </div>
          <div className="mt-2 text-[10px] text-slate-400 border-t border-slate-100 pt-1.5 flex items-center justify-between">
            <span>Received (Cash + UPI)</span>
            {stats?.isClosed ? (
              <span className="text-emerald-600 font-bold">Closed</span>
            ) : (
              <span className="text-amber-600 font-bold">Open</span>
            )}
          </div>
        </div>
      </div>

      {/* Paid from Home / Owner Funds & Cumulative Owner Capital Invested (Excluded from Shop Drawer) */}
      <div className="w-full min-w-0 bg-indigo-50/60 rounded-2xl border border-indigo-200 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-indigo-950">
                Paid from Home / Owner Funds: ₹{(stats?.ownerFundsToday || 0).toFixed(2)}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-700 shrink-0">
                Not Deducted from Galla
              </span>
            </div>
            <p className="text-[11px] text-indigo-900/80 mt-0.5 break-words">
              Today: Home Cash <strong>₹{(stats?.ownerHomeCashToday || 0).toFixed(2)}</strong> • Owner Bank / Personal UPI <strong>₹{(stats?.ownerBankUpiToday || 0).toFixed(2)}</strong> ({stats?.ownerFundsTodayCount || 0} voucher{(stats?.ownerFundsTodayCount || 0) === 1 ? '' : 's'})
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-indigo-200 px-3.5 py-2 text-left sm:text-right shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">
            Cumulative Owner Capital Invested
          </span>
          <span className="text-base font-black text-indigo-950 font-mono">
            ₹{(stats?.ownerCapitalTotal || 0).toFixed(2)}
          </span>
          <span className="text-[10px] text-indigo-700/80 block">
            {stats?.ownerCapitalCount || 0} personal / bank payout{(stats?.ownerCapitalCount || 0) === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Pending Receivables (Udhar) & Sales Filter View — Kept Strictly Separate from Cash Drawer & Expenses */}
      <div className="w-full min-w-0 bg-amber-50/70 rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-amber-950">
                  Udhar &amp; Receivables Tracker
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-800 shrink-0">
                  Excluded from Expenses
                </span>
              </div>
              <p className="text-[11px] text-amber-900/80 mt-0.5 break-words">
                Only cash/UPI actually received is counted in Net Cash in Drawer. Later Udhar recoveries are logged on the settlement date without double-counting as new sales.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-stretch gap-2 shrink-0">
            <div className="flex-1 sm:flex-none bg-white rounded-xl border border-amber-200 px-3 py-2 text-left sm:text-right min-w-[115px]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">
                Today&apos;s Pending
              </span>
              <span className="text-base font-black text-amber-900 font-mono">
                ₹{(stats?.totalPendingToday || 0).toFixed(2)}
              </span>
              <span className="text-[10px] text-amber-700/80 block">
                {stats?.pendingTodayCount || 0} sale{(stats?.pendingTodayCount || 0) === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex-1 sm:flex-none bg-white rounded-xl border border-emerald-200 px-3 py-2 text-left sm:text-right min-w-[125px]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                Recovered Today
              </span>
              <span className="text-base font-black text-emerald-800 font-mono">
                ₹{(stats?.totalSettledToday || 0).toFixed(2)}
              </span>
              <span className="text-[10px] text-emerald-700/80 block">
                {stats?.settlementCountToday || 0} settlement{(stats?.settlementCountToday || 0) === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex-1 sm:flex-none bg-white rounded-xl border border-amber-300 px-3 py-2 text-left sm:text-right min-w-[135px]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                Total Pending Udhar
              </span>
              <span className="text-base font-black text-amber-950 font-mono">
                ₹{(udharTotalPending || stats?.allPendingTotal || 0).toFixed(2)}
              </span>
              <span className="text-[10px] text-amber-700/80 block">
                {udharPendingCount || stats?.allPendingCount || 0} unpaid record{(udharPendingCount || stats?.allPendingCount || 0) === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex-1 sm:flex-none bg-white rounded-xl border border-teal-200 px-3 py-2 text-left sm:text-right min-w-[125px]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 block">
                Open Advances
              </span>
              <span className="text-base font-black text-teal-900 font-mono">
                ₹{(udharOpenAdvanceTotal || stats?.openAdvanceTotal || 0).toFixed(2)}
              </span>
              <span className="text-[10px] text-teal-700/80 block">
                {udharOpenAdvanceCount || stats?.openAdvanceCount || 0} deposit{(udharOpenAdvanceCount || stats?.openAdvanceCount || 0) === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>

        {/* Filter Pills + Customer Name / Mobile Search */}
        <div className="px-4 sm:px-5 py-3 bg-white border-t border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
              const active = udharFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUdharFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 border-slate-900 text-white shadow-2xs'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-amber-50 hover:border-amber-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={udharSearch}
              onChange={(e) => setUdharSearch(e.target.value)}
              placeholder="Search customer name or mobile..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#00aeef] text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {udharSearch && (
              <button
                type="button"
                onClick={() => setUdharSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {udharLoading ? (
          <div className="bg-white border-t border-slate-100 py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
            <span>Loading receivables...</span>
          </div>
        ) : udharRecords.length === 0 ? (
          <div className="bg-white border-t border-slate-100 py-8 text-center text-xs text-slate-400">
            No records found for this filter{udharSearch.trim() ? ` matching "${udharSearch.trim()}"` : ''}.
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-slate-100 bg-white">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-amber-50/50 border-b border-amber-100 text-[10px] uppercase tracking-wider text-amber-900/80 font-bold">
                  <th className="py-2.5 px-4">Sale Date</th>
                  <th className="py-2.5 px-4">Customer &amp; Mobile</th>
                  <th className="py-2.5 px-4">Note</th>
                  <th className="py-2.5 px-4 text-right">Total Sale</th>
                  <th className="py-2.5 px-4 text-right">Received</th>
                  <th className="py-2.5 px-4 text-right">Pending Udhar</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {udharRecords.map((tx) => {
                  const pendingVal = Number(tx.pendingAmount) || 0;
                  const totalVal = getTotalBillAmount(tx);
                  const receivedVal = getTotalReceivedAmount(tx);
                  const settledLaterVal = getSettledTotal(tx);
                  const isSettled = tx.paymentStatus === 'SETTLED';
                  const isAdvanceOpen = tx.paymentStatus === 'ADVANCE_OPEN';
                  const isAdvanceSettled = tx.paymentStatus === 'ADVANCE_SETTLED';
                  const isAdvanceRefund = isAdvanceSettled && Number(tx.amount) < 0;
                  const isPaidFull = tx.paymentStatus === 'PAID' && pendingVal <= 0;
                  const callHref = buildCallHref(tx.customerPhone);
                  const waHref = buildWhatsAppReminderUrl(tx);
                  const txDate = new Date(tx.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  });

                  return (
                    <tr key={tx.id} className="hover:bg-amber-50/30 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {txDate}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {tx.customerName || 'Walk-in Customer'}
                        </div>
                        {tx.customerPhone && (
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono text-slate-600">
                            <span>{tx.customerPhone}</span>
                            {callHref && (
                              <a
                                href={callHref}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-sans font-semibold"
                                title={`Call ${tx.customerPhone}`}
                              >
                                <Phone className="w-2.5 h-2.5 text-emerald-700" />
                                Call
                              </a>
                            )}
                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[10px] font-sans font-semibold"
                                title="Send WhatsApp reminder"
                              >
                                <MessageCircle className="w-2.5 h-2.5" />
                                Remind
                              </a>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {tx.note || 'Counter Sale'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                        ₹{totalVal.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700 whitespace-nowrap">
                        <div className={isAdvanceRefund ? 'text-rose-600' : undefined}>
                          {isAdvanceRefund
                            ? `-₹${Math.abs(Number(tx.amount)).toFixed(2)}`
                            : `₹${receivedVal.toFixed(2)}`}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {isAdvanceRefund
                            ? `Refund ${tx.paymentMode}`
                            : tx.amount > 0
                              ? tx.paymentMode === 'SPLIT'
                                ? (() => {
                                    const sp = resolveTransactionSplit(tx);
                                    return `Sale: ${formatSplitMoney(sp.cash)} Cash + ${formatSplitMoney(sp.upi)} UPI`;
                                  })()
                                : `Sale: ₹${Number(tx.amount).toFixed(0)} ${tx.paymentMode}`
                              : tx.paymentStatus === 'ADVANCE_SETTLED'
                                ? 'Adjusted'
                                : 'Full Credit'}
                          {settledLaterVal > 0 ? ` + ₹${settledLaterVal.toFixed(0)} recovered` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {isAdvanceOpen ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold text-[10px] text-teal-900 bg-teal-100 border border-teal-300">
                            <Wallet className="w-2.5 h-2.5" />
                            Open Advance
                          </span>
                        ) : isAdvanceSettled ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md font-bold text-[10px] border ${
                              isAdvanceRefund
                                ? 'text-rose-800 bg-rose-50 border-rose-200'
                                : 'text-cyan-800 bg-cyan-50 border-cyan-200'
                            }`}
                          >
                            {isAdvanceRefund ? 'Refunded' : 'Advance Done'}
                          </span>
                        ) : pendingVal > 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-extrabold text-amber-900 bg-amber-100 border border-amber-200">
                            ₹{pendingVal.toFixed(2)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md font-bold text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200">
                            {isSettled ? 'Settled' : isPaidFull ? 'Paid' : '₹0.00'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {isAdvanceOpen ? (
                          <button
                            type="button"
                            onClick={() => setAdjustingAdvanceRecord(tx)}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold transition-colors shadow-2xs cursor-pointer"
                          >
                            Adjust / Complete
                          </button>
                        ) : pendingVal > 0 ? (
                          <button
                            type="button"
                            onClick={() => setSettlingUdharRecord(tx)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors shadow-2xs cursor-pointer"
                          >
                            Settle Udhar
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Day-End Closing Action Section */}
      <div className="w-full min-w-0 bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50/70 px-4 sm:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-[#00aeef] shrink-0" />
              <span>Day-End Closing (EOD) Register</span>
            </h2>
            <p className="text-xs text-slate-500 break-words">
              Commit day-end totals to the permanent ledger after verifying cash drawer and merchant settlement
            </p>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="flex flex-wrap sm:flex-nowrap items-center p-1 bg-slate-200/80 rounded-xl text-xs font-bold w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setActiveClosingTab('AUTO')}
              className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg transition-all ${
                activeClosingTab === 'AUTO'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Option A: Auto Totals
            </button>
            <button
              type="button"
              onClick={() => setActiveClosingTab('MANUAL')}
              className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg transition-all ${
                activeClosingTab === 'MANUAL'
                  ? 'bg-white text-[#0284c7] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Option B: Rush Mode / Override
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-8">
          {activeClosingTab === 'AUTO' ? (
            /* OPTION A: AUTO TOTALS */
            <div className="max-w-2xl space-y-6">
              <div className="p-5 rounded-2xl bg-gradient-to-br from-cyan-50/50 via-slate-50 to-blue-50/30 border border-cyan-100 space-y-4">
                <div className="flex items-center gap-2 text-cyan-900 font-extrabold text-sm">
                  <Sparkles className="w-4 h-4 text-[#00aeef]" />
                  <span>Auto-Calculated Ledger Summary (Opening Float + Sales - Expenses)</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                  <div className="p-2.5 bg-white rounded-xl border border-slate-100 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Opening Float</span>
                    <span className="text-sm font-black text-slate-800">
                      ₹{stats ? stats.openingBalance.toFixed(2) : '0.00'}
                    </span>
                  </div>

                  <div className="p-2.5 bg-white rounded-xl border border-slate-100 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Cash Sales</span>
                    <span className="text-sm font-black text-slate-800">
                      ₹{stats ? stats.totalCash.toFixed(2) : '0.00'}
                    </span>
                  </div>

                  <div className="p-2.5 bg-white rounded-xl border border-rose-100 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-rose-500 block">Expenses</span>
                    <span className="text-sm font-black text-rose-600">
                      -₹{stats ? stats.totalExpenses.toFixed(2) : '0.00'}
                    </span>
                  </div>

                  <div className="p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">Net Cash</span>
                    <span className="text-sm font-black text-emerald-800">
                      ₹{stats ? stats.netExpectedCash.toFixed(2) : '0.00'}
                    </span>
                  </div>

                  <div className="p-2.5 bg-white rounded-xl border border-slate-100 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">UPI Total</span>
                    <span className="text-sm font-black text-[#00aeef]">
                      ₹{stats ? stats.totalUPI.toFixed(2) : '0.00'}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-500">
                  Total new sales revenue received: <strong>₹{stats ? stats.totalSales.toFixed(2) : '0.00'}</strong>.
                  Expected physical cash in drawer: <strong>₹{stats ? stats.netExpectedCash.toFixed(2) : '0.00'}</strong>.
                  {(stats?.totalSettledToday || 0) > 0 && (
                    <span className="block mt-1 text-emerald-700 font-semibold">
                      Includes Udhar recoveries collected today: ₹{(stats?.totalSettledToday || 0).toFixed(2)} (Cash: ₹{(stats?.settledCashToday || 0).toFixed(2)}, UPI: ₹{(stats?.settledUpiToday || 0).toFixed(2)}) — not double-counted as new sales.
                    </span>
                  )}
                  {(stats?.totalPendingToday || 0) > 0 && (
                    <span className="block mt-1 text-amber-800 font-semibold">
                      Pending receivables (Udhar) today: ₹{(stats?.totalPendingToday || 0).toFixed(2)} (excluded from Net Cash in Drawer and Expenses).
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <button
                  type="button"
                  onClick={handleAutoClose}
                  disabled={closingActionLoading}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#00aeef] to-[#0284c7] hover:from-cyan-400 hover:to-sky-600 text-white font-extrabold text-sm shadow-md shadow-cyan-600/20 active:scale-98 transition-all disabled:opacity-50 cursor-pointer"
                >
                  <FileCheck2 className="w-5 h-5" />
                  <span>
                    {closingActionLoading ? 'Closing Day...' : 'Close Day with Auto Totals'}
                  </span>
                </button>
                {stats?.isClosed && (
                  <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    Today is already closed. Submitting will update the record.
                  </span>
                )}
              </div>
            </div>
          ) : (
            /* OPTION B: RUSH MODE / MANUAL OVERRIDE */
            <form onSubmit={handleManualClose} className="max-w-2xl space-y-6">
              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
                <Sliders className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-amber-950">
                    Rush Mode / Physical Drawer Count Override
                  </p>
                  <p className="text-amber-800 mt-0.5">
                    Count the physical cash remaining in your cash drawer (including opening float, minus all petty cash payouts) and check the UPI settlement report from your merchant app.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Manual Cash Input */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex flex-wrap items-center justify-between gap-1">
                    <span>Actual Cash in Drawer (₹)</span>
                    <span className="text-[10px] text-emerald-700 font-bold">
                      Expected Net: ₹{stats ? stats.netExpectedCash.toFixed(2) : '0.00'}
                    </span>
                  </label>
                  <div className="relative rounded-xl border border-slate-300 focus-within:border-[#00aeef] bg-white shadow-2xs">
                    <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={manualCash}
                      onChange={(e) => setManualCash(e.target.value)}
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl text-slate-900 font-bold text-base focus:outline-none"
                      required
                    />
                  </div>
                </div>

                {/* Manual UPI Input */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex flex-wrap items-center justify-between gap-1">
                    <span>Actual UPI Total (Merchant App ₹)</span>
                    <span className="text-[10px] text-slate-400">
                      System: ₹{stats ? stats.totalUPI.toFixed(2) : '0.00'}
                    </span>
                  </label>
                  <div className="relative rounded-xl border border-slate-300 focus-within:border-[#00aeef] bg-white shadow-2xs">
                    <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={manualUPI}
                      onChange={(e) => setManualUPI(e.target.value)}
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl text-slate-900 font-bold text-base focus:outline-none"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Live Variance Calculation vs Net Expected Cash */}
              {(manualCash || manualUPI) && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-3">
                  <div>
                    <span className="text-slate-500">Calculated Manual Total: </span>
                    <span className="font-extrabold text-slate-900 text-sm">
                      ₹{manualTotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    {manualCash && (
                      <div>
                        <span className="text-slate-500">Cash in Drawer Variance: </span>
                        <span
                          className={`font-black text-sm ${
                            cashVariance >= 0 ? 'text-emerald-600' : 'text-red-600'
                          }`}
                        >
                          {cashVariance >= 0
                            ? `+₹${cashVariance.toFixed(2)} (Excess)`
                            : `-₹${Math.abs(cashVariance).toFixed(2)} (Shortage)`}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <button
                  type="submit"
                  disabled={closingActionLoading}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-extrabold text-sm shadow-md shadow-amber-700/20 active:scale-98 transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Sliders className="w-5 h-5" />
                  <span>
                    {closingActionLoading
                      ? 'Submitting Override...'
                      : 'Submit Day-End with Manual Override'}
                  </span>
                </button>
                <span className="text-[11px] text-slate-400 font-medium">
                  Will flag ledger entry with <code className="text-amber-700 font-bold">isManualEntry: true</code>
                </span>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* PROMPT 2 PHASE 2: PETTY CASH CONTROLS (EDITABLE BUT TIME-LOCKED) */}
      <div className="w-full min-w-0 bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden space-y-4">
        <div className="p-4 sm:p-8 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                <Receipt className="w-5 h-5 text-rose-600 shrink-0" />
                <span>Today&apos;s Expenses &amp; Purchase Payouts ({stats?.expenses?.length || 0})</span>
              </h2>
              {stats?.isClosed ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                  <Lock className="w-3 h-3 text-slate-500" />
                  Locked (Day Closed)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Editable (Open Day)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              Only <strong>Shop Drawer (Galla Cash)</strong> payouts deduct from Net Cash in Drawer. Personal Home / Bank payouts are tracked separately under Owner Funds.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="text-xs font-black text-rose-600 bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200">
              Galla Outflow: -₹{stats ? stats.totalExpenses.toFixed(2) : '0.00'}
            </div>
            {(stats?.ownerFundsToday || 0) > 0 && (
              <div className="text-xs font-black text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200">
                Owner Funds: ₹{(stats?.ownerFundsToday || 0).toFixed(2)}
              </div>
            )}
            {!stats?.isClosed && (
              <button
                onClick={() => setIsExpenseModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all shadow-xs"
              >
                + Add Voucher
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <TableSkeleton columns={PETTY_CASH_SKELETON_COLUMNS} rows={4} />
        ) : !stats?.expenses || stats.expenses.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-xs">
            No petty cash expenses logged for today. Click "+ Add Voucher" above if needed.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
                  <th className="py-3 px-6">Reason / Note</th>
                  <th className="py-3 px-4">Paid From</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Recorded By</th>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {stats.expenses.map((exp) => {
                  const sourceMeta = getPaymentSourceMeta(exp.paymentSource);
                  const isOwnerPaid = isOwnerFundedSource(exp.paymentSource);
                  return (
                  <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-6 font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isOwnerPaid ? 'bg-indigo-500' : 'bg-rose-500'
                          }`}
                        />
                        <span>{exp.reason}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full border font-bold text-[10px] ${sourceMeta.badgeClass}`}
                      >
                        {sourceMeta.shortLabel}
                      </span>
                    </td>
                    <td
                      className={`py-3.5 px-4 font-black text-sm whitespace-nowrap ${
                        isOwnerPaid ? 'text-indigo-700' : 'text-rose-600'
                      }`}
                    >
                      {isOwnerPaid ? `₹${exp.amount.toFixed(2)}` : `-₹${exp.amount.toFixed(2)}`}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-slate-400" />
                        {exp.addedBy?.name || 'Manager / Admin'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-400 font-mono text-[11px]">
                      {new Date(exp.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      {stats.isClosed ? (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-semibold cursor-not-allowed"
                          title="Locked: This day has been closed and cannot be edited."
                        >
                          <Lock className="w-3 h-3 text-slate-400" />
                          Locked
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setEditingExpense(exp)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                            title="Edit Voucher"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteExpense(exp)}
                            disabled={deletingExpenseId === exp.id}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 transition-colors cursor-pointer disabled:opacity-50"
                            title="Delete Voucher"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* PROMPT 2 PHASE 3: IMMUTABLE DAY-END HISTORY TABLE */}
      <div className="w-full min-w-0 bg-white rounded-3xl border border-slate-200/90 shadow-sm space-y-4">
        <div className="p-4 sm:p-8 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-slate-700 shrink-0" />
                <span>Day-End Closing History</span>
              </h2>
              {/* IMMUTABLE AUDIT TRAIL BADGE */}
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-slate-900 text-white tracking-wide shrink-0">
                <Lock className="w-2.5 h-2.5 text-cyan-400" />
                Immutable Audit Trail (Read-Only)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              Permanent chronological ledger snapshots. Historical records cannot be modified or deleted.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
            <MonthYearPicker
              month={historyMonth}
              year={historyYear}
              years={historyYears}
              onMonthChange={setHistoryMonth}
              onYearChange={setHistoryYear}
            />
            <ExportPeriodPicker
              value={exportPeriod}
              currentMonthLabel={selectedHistoryMonth?.fullLabel ?? String(historyMonth)}
              currentYear={historyYear}
              years={historyYears}
              financialStartYears={financialStartYears}
              disabled={exportingFormat !== null}
              onChange={(next) => {
                setExportPeriod(next);
                setExportStatus(null);
              }}
            />
            <button
              type="button"
              onClick={() => setIsMarkClosedModalOpen(true)}
              className="inline-flex items-center gap-1.5 bg-white border border-gray-200 shadow-sm rounded-md px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
              title="Mark any date (including missed past dates) as Shop Closed / Holiday"
            >
              <CalendarOff className="w-3.5 h-3.5 text-slate-600" />
              <span>Mark Closed</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportHistory('excel')}
              disabled={isCurrentMonthExportEmpty || exportingFormat !== null}
              className="inline-flex items-center gap-1.5 bg-white border border-gray-200 shadow-sm rounded-md px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:text-gray-700 disabled:hover:border-gray-200"
              title={
                isCurrentMonthExportEmpty
                  ? 'No closing records available to export for the selected month'
                  : `Export ${selectedExportLabel} to Excel`
              }
            >
              {exportingFormat === 'excel' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>{exportingFormat === 'excel' ? 'Exporting...' : 'Export Excel'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportHistory('pdf')}
              disabled={isCurrentMonthExportEmpty || exportingFormat !== null}
              className="inline-flex items-center gap-1.5 bg-white border border-gray-200 shadow-sm rounded-md px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:text-gray-700 disabled:hover:border-gray-200"
              title={
                isCurrentMonthExportEmpty
                  ? 'No closing records available to export for the selected month'
                  : `Export ${selectedExportLabel} to PDF`
              }
            >
              {exportingFormat === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-rose-600" />
              )}
              <span>{exportingFormat === 'pdf' ? 'Exporting...' : 'Export PDF'}</span>
            </button>
            <span className="text-xs font-semibold text-slate-400 whitespace-nowrap sm:ml-1">
              {history.length} total closing records
            </span>
          </div>
        </div>

        {exportStatus && (
          <div
            role="status"
            aria-live="polite"
            className={`mx-4 sm:mx-8 px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              exportStatus.tone === 'loading'
                ? 'bg-sky-50 border-sky-200 text-sky-800'
                : exportStatus.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {exportStatus.tone === 'loading' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : exportStatus.tone === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{exportStatus.text}</span>
          </div>
        )}

        {loading || historyLoading ? (
          <TableSkeleton
            columns={CLOSING_HISTORY_SKELETON_COLUMNS}
            rows={4}
            headerRowClassName="py-3.5 px-4"
          />
        ) : history.length === 0 ? (
          <div className="text-center py-12 text-slate-400 text-sm">
            No day-end closings recorded for{' '}
            {selectedHistoryMonth?.fullLabel} {historyYear}.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-b-3xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
                  <th className="py-3.5 px-6">Closing Date</th>
                  <th className="py-3.5 px-4">Opening Float</th>
                  <th className="py-3.5 px-4">Cash Sales</th>
                  <th className="py-3.5 px-4">Total Expenses</th>
                  <th className="py-3.5 px-4">Net Cash in Drawer</th>
                  <th className="py-3.5 px-4">UPI Total</th>
                  <th className="py-3.5 px-4">Total Revenue</th>
                  <th className="py-3.5 px-4">Closing Mode</th>
                  <th className="py-3.5 px-4">Closed By Role</th>
                  <th className="py-3.5 px-6 text-right">Recorded At</th>
                  <th className="py-3.5 px-4 text-center">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {history.map((record) => {
                  const recordDate = new Date(record.date).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  });

                  const createdAtTime = new Date(record.createdAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  const openFloat = record.openingBalance ?? 0;
                  const expensesVal = record.totalExpenses ?? 0;
                  const netCashVal = record.netExpectedCash ?? ((openFloat + record.totalCash) - expensesVal);
                  const isExpanded = expandedRowId === record.id;
                  const details = rowDetailsCache[record.id];

                  return (
                    <React.Fragment key={record.id}>
                      <tr
                        onClick={() => handleToggleRow(record.id, record.date)}
                        className={`hover:bg-slate-50/90 transition-colors cursor-pointer group ${
                          isExpanded ? 'bg-cyan-50/30' : ''
                        }`}
                      >
                        <td className="py-4 px-6 font-bold text-slate-900 flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${isExpanded ? 'bg-[#00aeef]' : 'bg-slate-300'}`} />
                          <span>{recordDate}</span>
                        </td>
                        <td className="py-4 px-4 font-semibold text-slate-600">
                          ₹{openFloat.toFixed(2)}
                        </td>
                        <td className="py-4 px-4 font-semibold text-slate-800">
                          ₹{record.totalCash.toFixed(2)}
                        </td>
                        <td className="py-4 px-4">
                          <span className="px-2 py-0.5 rounded-md font-bold text-rose-700 bg-rose-50 border border-rose-100">
                            -₹{expensesVal.toFixed(2)}
                          </span>
                        </td>
                        <td className="py-4 px-4 font-extrabold text-emerald-800 text-sm bg-emerald-50/30">
                          ₹{netCashVal.toFixed(2)}
                        </td>
                        <td className="py-4 px-4 font-semibold text-[#0284c7]">
                          ₹{record.totalUPI.toFixed(2)}
                        </td>
                        <td className="py-4 px-4 font-extrabold text-slate-900 text-sm">
                          ₹{record.totalSales.toFixed(2)}
                        </td>
                        <td className="py-4 px-4">
                          {record.isShopClosed ? (
                            <div className="space-y-0.5">
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 text-[10px] font-extrabold border border-slate-300"
                                title={record.closedReason || 'Shop Closed / Holiday'}
                              >
                                <CalendarOff className="w-3 h-3 text-slate-600" />
                                Closed
                              </span>
                              {record.closedReason && (
                                <div className="text-[10px] text-slate-500 max-w-[140px] truncate">
                                  {record.closedReason}
                                </div>
                              )}
                            </div>
                          ) : record.isManualEntry ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold border border-amber-200">
                              <Sliders className="w-3 h-3 text-amber-700" />
                              Manual Override
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                              Auto
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px] font-semibold">
                            {record.closedByRole}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right text-slate-400 font-mono text-[11px]">
                          {createdAtTime}
                        </td>
                        <td className="py-4 px-4 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleRow(record.id, record.date);
                            }}
                            className="p-1 rounded-lg hover:bg-slate-200 text-slate-400 group-hover:text-slate-700 transition-colors"
                            title={isExpanded ? 'Collapse breakdown' : 'Expand full breakdown'}
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4 text-[#00aeef]" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>

                      {/* PHASE 3: NESTED ACCORDION AREA (On-Demand Detailed View) */}
                      {isExpanded && (
                        <tr className="bg-slate-100/70 border-b border-slate-200 animate-in fade-in duration-200">
                          <td colSpan={11} className="p-4 sm:p-6">
                            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4">
                              {/* Accordion Detail Header */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
                                <div className="flex items-center gap-2">
                                  <Sparkles className="w-4 h-4 text-[#00aeef]" />
                                  <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                                    Full Daily Transaction Audit — {recordDate}
                                  </span>
                                  {details && !details.loading && (
                                    <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono font-bold">
                                      {details.transactions.length} Sales • {details.expenses.length} Vouchers
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-medium">
                                  Opening Float: <strong className="text-slate-800 font-mono">₹{openFloat.toFixed(2)}</strong> • Net Cash in Drawer: <strong className="text-emerald-700 font-mono">₹{netCashVal.toFixed(2)}</strong>
                                  {record.isShopClosed && (
                                    <>
                                      {' '}• <strong className="text-slate-700">Shop Closed / Holiday</strong>
                                      {record.closedReason ? ` (${record.closedReason})` : ''}
                                    </>
                                  )}
                                  {(Number(record.totalReceivables) || 0) > 0 && (
                                    <>
                                      {' '}• Pending Udhar: <strong className="text-amber-800 font-mono">₹{Number(record.totalReceivables).toFixed(2)}</strong>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Loading Spinner during on-demand fetch */}
                              {details?.loading ? (
                                <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-slate-400 text-xs">
                                  <Loader2 className="w-6 h-6 animate-spin text-[#00aeef]" />
                                  <span className="font-semibold text-slate-500">
                                    Fetching transactions & petty cash vouchers for {recordDate}...
                                  </span>
                                </div>
                              ) : details?.error ? (
                                <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-semibold">
                                  {details.error}
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                  {/* 1. SALES BREAKDOWN (styled like Recent Quick Sales) */}
                                  <div className="space-y-2.5">
                                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                                      <span className="flex items-center gap-1.5">
                                        <Zap className="w-3.5 h-3.5 text-[#00aeef]" />
                                        Sales Breakdown ({details?.transactions.length || 0})
                                      </span>
                                      <span className="text-slate-500 font-mono text-[11px]">
                                        ₹{record.totalSales.toFixed(2)} Recorded
                                      </span>
                                    </div>

                                    {(!details?.transactions || details.transactions.length === 0) ? (
                                      <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200">
                                        No individual counter transactions found for this date.
                                      </div>
                                    ) : (
                                      <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto bg-slate-50/60 rounded-xl border border-slate-200/80 p-2">
                                        {details.transactions.map((tx: any) => {
                                          const isCash = tx.paymentMode === 'CASH';
                                          const isSplit = tx.paymentMode === 'SPLIT';
                                          const txSplit = resolveTransactionSplit(tx);
                                          const isVoid = Boolean(tx.isVoid);
                                          const pendingVal = Number(tx.pendingAmount) || 0;
                                          const totalVal = Number(tx.totalAmount ?? tx.amount + pendingVal);
                                          const hasPending = pendingVal > 0;
                                          const isFullCredit = tx.paymentStatus === 'CREDIT' || (hasPending && tx.amount === 0);
                                          const isAdvOpen = tx.paymentStatus === 'ADVANCE_OPEN';
                                          const isAdvSettled = tx.paymentStatus === 'ADVANCE_SETTLED';
                                          const isAdvRefund = isAdvSettled && Number(tx.amount) < 0;
                                          const txTime = new Date(tx.createdAt).toLocaleTimeString('en-IN', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                            second: '2-digit',
                                          });
                                          return (
                                            <div
                                              key={tx.id}
                                              className={`py-2.5 px-3 flex items-center justify-between gap-2 text-xs rounded-lg transition-colors ${
                                                isVoid ? 'bg-red-50/50 text-slate-500' : 'hover:bg-white'
                                              }`}
                                            >
                                              <div className="flex items-center gap-2.5 min-w-0">
                                                <span
                                                  className={`px-1.5 py-0.5 rounded font-bold text-[9px] flex items-center gap-1 shrink-0 whitespace-nowrap ${
                                                    isVoid
                                                      ? 'bg-slate-100 text-slate-500 border border-slate-200'
                                                      : isFullCredit
                                                      ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                                      : isSplit
                                                      ? 'bg-indigo-100 text-indigo-800 border border-indigo-300'
                                                      : isCash
                                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                                      : 'bg-purple-100 text-purple-800 border border-purple-300'
                                                  }`}
                                                >
                                                  {isFullCredit && !isVoid ? (
                                                    <Clock className="w-2.5 h-2.5" />
                                                  ) : isSplit ? (
                                                    <ArrowLeftRight className="w-2.5 h-2.5" />
                                                  ) : isCash ? (
                                                    <Banknote className="w-2.5 h-2.5" />
                                                  ) : (
                                                    <QrCode className="w-2.5 h-2.5" />
                                                  )}
                                                  {isFullCredit && !isVoid
                                                    ? 'UDHAR'
                                                    : isSplit
                                                    ? `SPLIT (${formatSplitMoney(txSplit.cash)} Cash + ${formatSplitMoney(txSplit.upi)} UPI)`
                                                    : tx.paymentMode}
                                                </span>
                                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                                  <span className={`font-semibold ${isVoid ? 'text-slate-500 line-through decoration-slate-400' : 'text-slate-800'}`}>
                                                    {tx.customerName
                                                      ? `${tx.customerName}${tx.note ? ` — ${tx.note}` : ''}`
                                                      : tx.note || 'General Counter Sale'}
                                                  </span>
                                                  {hasPending && !isVoid && (
                                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                                                      {isFullCredit ? 'CREDIT' : 'PARTIAL'} • ₹{pendingVal.toFixed(2)} DUE
                                                    </span>
                                                  )}
                                                  {isAdvOpen && !isVoid && (
                                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-teal-100 text-teal-900 border border-teal-300">
                                                      ADVANCE OPEN
                                                    </span>
                                                  )}
                                                  {isAdvSettled && !isVoid && (
                                                    <span
                                                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border ${
                                                        isAdvRefund
                                                          ? 'bg-rose-100 text-rose-800 border-rose-200'
                                                          : 'bg-cyan-100 text-cyan-900 border-cyan-200'
                                                      }`}
                                                    >
                                                      {isAdvRefund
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
                                                  <span className="text-[10px] text-slate-400 ml-2 font-mono">{txTime}</span>
                                                </div>
                                              </div>
                                              <div className="text-right shrink-0">
                                                <span className={`font-extrabold text-xs font-mono block ${isVoid || isAdvRefund ? 'text-rose-600' : 'text-slate-900'}`}>
                                                  {isVoid
                                                    ? `-₹${totalVal.toFixed(2)}`
                                                    : isAdvRefund
                                                      ? `-₹${Math.abs(Number(tx.amount)).toFixed(2)}`
                                                      : hasPending
                                                        ? `₹${tx.amount.toFixed(2)} rcvd`
                                                        : `₹${tx.amount.toFixed(2)}`}
                                                </span>
                                                {hasPending && !isVoid && (
                                                  <span className="text-[10px] font-mono text-amber-700 block">
                                                    of ₹{totalVal.toFixed(2)}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>

                                  {/* 2. EXPENSE BREAKDOWN (styled like Petty Cash Vouchers) */}
                                  <div className="space-y-2.5">
                                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                                      <span className="flex items-center gap-1.5">
                                        <Receipt className="w-3.5 h-3.5 text-rose-600" />
                                        Petty Cash Outflows ({details?.expenses.length || 0})
                                      </span>
                                      <span className="text-rose-600 font-mono text-[11px] font-bold">
                                        -₹{expensesVal.toFixed(2)} Total Outflow
                                      </span>
                                    </div>

                                    {(!details?.expenses || details.expenses.length === 0) ? (
                                      <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200">
                                        No petty cash expenses logged for this date.
                                      </div>
                                    ) : (
                                      <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto bg-slate-50/60 rounded-xl border border-slate-200/80 p-2">
                                        {details.expenses.map((exp: any) => {
                                          const sourceMeta = getPaymentSourceMeta(exp.paymentSource);
                                          const isOwnerPaid = isOwnerFundedSource(exp.paymentSource);
                                          const expTime = new Date(exp.createdAt).toLocaleTimeString('en-IN', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                            second: '2-digit',
                                          });
                                          return (
                                            <div
                                              key={exp.id}
                                              className="py-2.5 px-3 flex items-center justify-between gap-2 text-xs hover:bg-white rounded-lg transition-colors"
                                            >
                                              <div className="flex items-center gap-2 min-w-0">
                                                <span
                                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                    isOwnerPaid ? 'bg-indigo-500' : 'bg-rose-500'
                                                  }`}
                                                />
                                                <div className="min-w-0">
                                                  <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="font-semibold text-slate-800">{exp.reason}</span>
                                                    <span
                                                      className={`px-1.5 py-0.5 rounded-full border font-bold text-[9px] whitespace-nowrap ${sourceMeta.badgeClass}`}
                                                    >
                                                      {sourceMeta.shortLabel}
                                                    </span>
                                                  </div>
                                                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                                    <span>{exp.addedBy?.name || 'Manager / Admin'}</span>
                                                    <span>•</span>
                                                    <span className="font-mono">{expTime}</span>
                                                  </div>
                                                </div>
                                              </div>
                                              <span
                                                className={`font-black text-xs font-mono shrink-0 ${
                                                  isOwnerPaid ? 'text-indigo-700' : 'text-rose-600'
                                                }`}
                                              >
                                                {isOwnerPaid ? `₹${exp.amount.toFixed(2)}` : `-₹${exp.amount.toFixed(2)}`}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50/95 border-t-2 border-slate-200 text-xs">
                  <td className="py-4 px-6 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-900">
                        Monthly Total
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {selectedHistoryMonth?.fullLabel} {historyYear}
                      </span>
                    </div>
                  </td>
                  <td className="py-4 px-4 text-slate-400 font-medium">—</td>
                  <td className="py-4 px-4 font-extrabold text-slate-900 text-sm whitespace-nowrap">
                    ₹{monthlyTotals.cashSales.toFixed(2)}
                  </td>
                  <td className="py-4 px-4 whitespace-nowrap">
                    <span className="inline-block px-2 py-0.5 rounded-md font-extrabold text-rose-700 bg-rose-50 border border-rose-200 text-xs">
                      -₹{monthlyTotals.expenses.toFixed(2)}
                    </span>
                  </td>
                  <td className="py-4 px-4 text-slate-400 font-medium bg-emerald-50/20">—</td>
                  <td className="py-4 px-4 font-extrabold text-[#0284c7] text-sm whitespace-nowrap">
                    ₹{monthlyTotals.upi.toFixed(2)}
                  </td>
                  <td className="py-4 px-4 font-black text-slate-950 text-sm whitespace-nowrap">
                    ₹{monthlyTotals.revenue.toFixed(2)}
                  </td>
                  <td
                    colSpan={4}
                    className="py-4 px-6 text-right text-[11px] font-semibold text-slate-500 whitespace-nowrap"
                  >
                    {history.length} {history.length === 1 ? 'closing record' : 'closing records'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
