'use client';

import React, { useEffect } from 'react';
import { X, Zap } from 'lucide-react';
import QuickSaleForm from '@/components/sales/QuickSaleForm';
import type { QuickSaleProductOption } from '@/lib/actions/sales';

interface QuickSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialProduct?: QuickSaleProductOption | null;
  products?: QuickSaleProductOption[];
  onSaleSaved?: () => Promise<void> | void;
}

export default function QuickSaleModal({
  isOpen,
  onClose,
  initialProduct = null,
  products,
  onSaleSaved,
}: QuickSaleModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick Sale"
    >
      <div
        className="relative max-w-2xl w-full my-auto max-h-[92vh] overflow-y-auto rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-20 flex items-center justify-between px-4 py-2.5 bg-slate-900 text-white border-b border-slate-700/80 rounded-t-2xl">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Zap className="w-4 h-4 text-[#00aeef] fill-[#00aeef]" />
            <span>
              {initialProduct
                ? `Quick Sell — ${initialProduct.name} (${initialProduct.sku})`
                : 'Quick Sale Counter'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close Quick Sale modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <QuickSaleForm
          key={initialProduct?.id || 'amount-only'}
          initialProduct={initialProduct}
          initialProducts={products}
          showRecentFeed={false}
          onTransactionSaved={async () => {
            await onSaleSaved?.();
          }}
        />
      </div>
    </div>
  );
}
