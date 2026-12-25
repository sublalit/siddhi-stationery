'use client';

import React, { useState } from 'react';
import {
  X,
  Banknote,
  QrCode,
  Phone,
  MessageCircle,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { settleUdharPayment, type PaymentModeType } from '@/lib/actions/sales';
import {
  buildCallHref,
  buildWhatsAppReminderUrl,
  getTotalBillAmount,
  getTotalReceivedAmount,
  type UdharTransactionLike,
} from '@/lib/udharHelpers';

interface SettleUdharModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: UdharTransactionLike | null;
  userRole?: string;
  onSuccess: () => Promise<void> | void;
}

export default function SettleUdharModal({
  isOpen,
  onClose,
  record,
  userRole,
  onSuccess,
}: SettleUdharModalProps) {
  if (!isOpen || !record) return null;

  return (
    <SettleUdharModalContent
      key={`${record.id}-${record.pendingAmount ?? 0}`}
      record={record}
      userRole={userRole}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function SettleUdharModalContent({
  record,
  userRole,
  onClose,
  onSuccess,
}: {
  record: UdharTransactionLike;
  userRole?: string;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}) {
  const pendingAmount = Number(record.pendingAmount) || 0;
  const [amountInput, setAmountInput] = useState(String(pendingAmount));
  const [paymentMode, setPaymentMode] = useState<PaymentModeType>('CASH');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalBill = getTotalBillAmount(record);
  const totalReceived = getTotalReceivedAmount(record);
  const parsedAmount = parseFloat(amountInput);
  const remainingAfter =
    !isNaN(parsedAmount) && parsedAmount >= 0
      ? Number(Math.max(0, pendingAmount - parsedAmount).toFixed(2))
      : pendingAmount;
  const callHref = buildCallHref(record.customerPhone);
  const waHref = buildWhatsAppReminderUrl(record);
  const saleDate = new Date(record.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Enter a valid recovery amount greater than ₹0.');
      return;
    }
    if (parsedAmount > pendingAmount) {
      setErrorMsg(`Amount cannot exceed the pending balance of ₹${pendingAmount.toFixed(2)}.`);
      return;
    }

    try {
      setSubmitting(true);
      const res = await settleUdharPayment(
        {
          transactionId: record.id,
          amount: parsedAmount,
          paymentMode,
          note: note.trim() || undefined,
        },
        userRole
      );

      if (!res.success) {
        setErrorMsg(res.error || 'Failed to record Udhar settlement.');
        return;
      }

      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record Udhar settlement.');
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
        <div className="px-5 py-4 bg-gradient-to-r from-amber-600 to-orange-600 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/20 shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold leading-tight truncate">
                Settle Udhar Payment
              </h3>
              <p className="text-[11px] text-amber-100 truncate">
                {record.customerName || 'Unnamed Customer'} • Sale {saleDate}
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Customer Quick Contact & Balance Breakdown */}
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-extrabold text-slate-900 truncate">
                  {record.customerName || 'Unnamed Customer'}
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

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-amber-200/80 text-center">
              <div className="bg-white rounded-lg p-2 border border-amber-100">
                <span className="text-[10px] text-slate-500 font-bold block">Total Sale</span>
                <span className="font-extrabold text-slate-900 font-mono">
                  ₹{totalBill.toFixed(2)}
                </span>
              </div>
              <div className="bg-white rounded-lg p-2 border border-emerald-100">
                <span className="text-[10px] text-emerald-700 font-bold block">Paid So Far</span>
                <span className="font-extrabold text-emerald-700 font-mono">
                  ₹{totalReceived.toFixed(2)}
                </span>
              </div>
              <div className="bg-amber-100/80 rounded-lg p-2 border border-amber-300">
                <span className="text-[10px] text-amber-900 font-bold block">Pending</span>
                <span className="font-black text-amber-950 font-mono">
                  ₹{pendingAmount.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Amount Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px]">
                Recovery Amount (₹) *
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAmountInput(String(Number((pendingAmount / 2).toFixed(2))))}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => setAmountInput(String(pendingAmount))}
                  className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold cursor-pointer"
                >
                  Full (₹{pendingAmount.toFixed(2)})
                </button>
              </div>
            </div>
            <div className="relative">
              <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 font-bold">
                ₹
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0.01"
                max={pendingAmount}
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm font-black text-slate-900 focus:outline-none focus:border-[#00aeef]"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Remaining after this recovery:{' '}
              <strong className={remainingAfter === 0 ? 'text-emerald-700' : 'text-amber-800'}>
                {remainingAfter === 0 ? '₹0.00 (Settled in Full)' : `₹${remainingAfter.toFixed(2)}`}
              </strong>
            </p>
          </div>

          {/* Payment Mode */}
          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] block">
              Collection Mode *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPaymentMode('CASH')}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border font-bold transition-all cursor-pointer ${
                  paymentMode === 'CASH'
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
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border font-bold transition-all cursor-pointer ${
                  paymentMode === 'UPI'
                    ? 'bg-[#00aeef] border-[#00aeef] text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-cyan-50'
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>UPI</span>
              </button>
            </div>
          </div>

          {/* Optional Note */}
          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-slate-600 text-[11px] block">
              Settlement Note (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Balance received at counter"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00aeef]"
            />
          </div>

          {/* Prior Settlement History */}
          {record.settlements && record.settlements.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Previous Recoveries ({record.settlements.length})
              </div>
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {record.settlements.map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">
                      {new Date(s.settledAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}{' '}
                      • {s.paymentMode}
                    </span>
                    <span className="font-mono font-bold text-emerald-700">
                      +₹{Number(s.amount).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
            Recorded on <strong>today&apos;s settlement date</strong>. Adds to today&apos;s{' '}
            {paymentMode} drawer/collection total without double-counting as a new sale.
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
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {submitting
                  ? 'Recording...'
                  : `Record ₹${(!isNaN(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0).toFixed(2)} ${paymentMode}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
