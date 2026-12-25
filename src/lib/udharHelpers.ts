export interface UdharSettlementLike {
  id: string;
  amount: number;
  paymentMode: 'CASH' | 'UPI';
  note?: string | null;
  settledByRole?: string | null;
  settledAt: string | Date;
}

export interface UdharTransactionLike {
  id: string;
  amount: number; // Received at the time of sale
  totalAmount?: number | null;
  pendingAmount?: number | null;
  customerName?: string | null;
  customerPhone?: string | null;
  paymentStatus?: 'PAID' | 'PARTIAL' | 'CREDIT' | 'SETTLED' | string | null;
  paymentMode: 'CASH' | 'UPI';
  note?: string | null;
  isVoid?: boolean;
  createdAt: string | Date;
  settlements?: UdharSettlementLike[];
}

export function normalizeIndianMobile(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 10);
}

export function isValidIndianMobile(digits: string): boolean {
  return /^\d{10}$/.test(digits);
}

export function getSettledTotal(tx: UdharTransactionLike): number {
  const list = tx.settlements ?? [];
  const total = list.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  return Number(total.toFixed(2));
}

export function getTotalBillAmount(tx: UdharTransactionLike): number {
  const pending = Number(tx.pendingAmount) || 0;
  const settled = getSettledTotal(tx);
  const fallback = Number(tx.amount) + settled + pending;
  return Number((tx.totalAmount ?? fallback).toFixed(2));
}

export function getTotalReceivedAmount(tx: UdharTransactionLike): number {
  return Number((Number(tx.amount) + getSettledTotal(tx)).toFixed(2));
}

export function buildCallHref(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = normalizeIndianMobile(phone);
  if (!isValidIndianMobile(digits)) return null;
  return `tel:+91${digits}`;
}

export function buildWhatsAppReminderUrl(tx: UdharTransactionLike): string | null {
  if (!tx.customerPhone) return null;
  const digits = normalizeIndianMobile(tx.customerPhone);
  if (!isValidIndianMobile(digits)) return null;

  const pending = Number(tx.pendingAmount) || 0;
  const total = getTotalBillAmount(tx);
  const received = getTotalReceivedAmount(tx);
  const customer = tx.customerName?.trim() || 'Customer';
  const saleDate = new Date(tx.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const itemNote = tx.note?.trim() ? ` (${tx.note.trim()})` : '';

  const message =
    pending > 0
      ? `Namaste ${customer}, this is a gentle reminder from *Siddhi Stationery* regarding your pending balance of *₹${pending.toFixed(2)}* (Total: ₹${total.toFixed(2)}, Paid: ₹${received.toFixed(2)}) for your purchase on ${saleDate}${itemNote}. Thank you!`
      : `Namaste ${customer}, thank you for clearing your balance of ₹${total.toFixed(2)} with *Siddhi Stationery* (purchase date: ${saleDate}).`;

  return `https://wa.me/91${digits}?text=${encodeURIComponent(message)}`;
}
