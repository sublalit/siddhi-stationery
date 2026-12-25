'use client';

import React, { useState } from 'react';
import { X, CalendarOff, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { markDayAsShopClosed } from '@/lib/actions/sales';

const QUICK_REASONS = [
  'Personal work',
  'Holiday',
  'Power / Market closed',
  'Weekly off',
] as const;

interface MarkShopClosedModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDate?: string;
  defaultOpeningBalance?: number;
  userRole?: string;
  onSuccess: () => Promise<void> | void;
}

function getTodayYmd(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export default function MarkShopClosedModal({
  isOpen,
  onClose,
  defaultDate,
  defaultOpeningBalance = 0,
  userRole,
  onSuccess,
}: MarkShopClosedModalProps) {
  if (!isOpen) return null;

  return (
    <MarkShopClosedModalContent
      key={`${defaultDate || 'today'}-${defaultOpeningBalance}`}
      defaultDate={defaultDate || getTodayYmd()}
      defaultOpeningBalance={defaultOpeningBalance}
      userRole={userRole}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function MarkShopClosedModalContent({
  defaultDate,
  defaultOpeningBalance,
  userRole,
  onClose,
  onSuccess,
}: {
  defaultDate: string;
  defaultOpeningBalance: number;
  userRole?: string;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}) {
  const [date, setDate] = useState(defaultDate);
  const [openingBalance, setOpeningBalance] = useState(String(defaultOpeningBalance || 0));
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedFloat = parseFloat(openingBalance);
  const safeFloat = isNaN(parsedFloat) || parsedFloat < 0 ? 0 : Number(parsedFloat.toFixed(2));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!date) {
      setErrorMsg('Please choose the date to mark as Shop Closed / Holiday.');
      return;
    }
    if (isNaN(parsedFloat) || parsedFloat < 0) {
      setErrorMsg('Opening float must be ₹0 or greater.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await markDayAsShopClosed(
        {
          date,
          openingBalance: safeFloat,
          reason: reason.trim() || undefined,
          closedByRole: userRole,
        },
        userRole
      );

      if (!res.success) {
        setErrorMsg(res.error || 'Failed to mark date as Shop Closed / Holiday.');
        return;
      }

      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to mark date as Shop Closed / Holiday.'
      );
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
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-800 to-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <CalendarOff className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold leading-tight truncate">
                Mark Shop Closed / Holiday
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                No fake transactions • ₹0 sales • float preserved
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] block">
              Date *
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#00aeef]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px]">
                Opening Cash Float (₹)
              </label>
              <span className="text-[10px] text-slate-400">Net Cash will match this</span>
            </div>
            <div className="relative">
              <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold">
                ₹
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#00aeef]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] block">
              Reason (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Personal work, Holiday, Power/Market closed"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={80}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00aeef]"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {QUICK_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer ${
                    reason === preset
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
            <div className="flex items-center gap-1.5 font-bold text-slate-700">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Audit Snapshot Preview</span>
            </div>
            <p className="text-slate-600">
              Cash Sales: <strong className="font-mono">₹0.00</strong> • UPI:{' '}
              <strong className="font-mono">₹0.00</strong> • Expenses:{' '}
              <strong className="font-mono">₹0.00</strong> • Revenue:{' '}
              <strong className="font-mono">₹0.00</strong>
            </p>
            <p className="text-slate-600">
              Opening Float = Net Cash in Drawer:{' '}
              <strong className="font-mono text-emerald-700">₹{safeFloat.toFixed(2)}</strong>
            </p>
            <p className="text-[10px] text-slate-400">
              Excluded from average daily sales calculations in Excel &amp; PDF exports.
            </p>
          </div>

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
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CalendarOff className="w-3.5 h-3.5 text-cyan-300" />
              )}
              <span>{submitting ? 'Saving...' : 'Mark as Closed'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
