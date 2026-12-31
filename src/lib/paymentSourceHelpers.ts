export type PaymentSourceType = 'DRAWER_CASH' | 'OWNER_HOME_CASH' | 'OWNER_BANK_UPI';

export interface PaymentSourceOption {
  value: PaymentSourceType;
  label: string;
  shortLabel: string;
  description: string;
  deductsFromDrawer: boolean;
  badgeClass: string;
}

export const PAYMENT_SOURCE_OPTIONS: readonly PaymentSourceOption[] = [
  {
    value: 'DRAWER_CASH',
    label: 'Shop Drawer (Galla Cash)',
    shortLabel: 'Shop Drawer (Galla)',
    description: 'Deducted from today’s Net Cash in Drawer',
    deductsFromDrawer: true,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    value: 'OWNER_HOME_CASH',
    label: 'Home / Owner Cash (Personal)',
    shortLabel: 'Home / Owner Cash',
    description: 'Tracked as Owner Capital (drawer unchanged)',
    deductsFromDrawer: false,
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    value: 'OWNER_BANK_UPI',
    label: 'Owner Bank / Personal UPI',
    shortLabel: 'Owner Bank / UPI',
    description: 'Tracked as Owner Capital (drawer unchanged)',
    deductsFromDrawer: false,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
] as const;

export function getPaymentSourceMeta(source?: string | null): PaymentSourceOption {
  return (
    PAYMENT_SOURCE_OPTIONS.find((opt) => opt.value === source) ?? PAYMENT_SOURCE_OPTIONS[0]
  );
}

export function isOwnerFundedSource(source?: string | null): boolean {
  return source === 'OWNER_HOME_CASH' || source === 'OWNER_BANK_UPI';
}
