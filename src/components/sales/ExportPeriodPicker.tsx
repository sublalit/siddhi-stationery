'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CalendarRange, Check, ChevronDown } from 'lucide-react';
import type { AnnualExportPeriod } from '@/lib/exportDayEndHistory';

function formatFinancialYearLabel(startYear: number): string {
  const endTwoDigits = String((startYear + 1) % 100).padStart(2, '0');
  return `FY ${startYear}-${endTwoDigits}`;
}

export type ExportPeriodOptionValue =
  | { kind: 'CURRENT_MONTH' }
  | AnnualExportPeriod;

export function getExportPeriodOptionKey(value: ExportPeriodOptionValue): string {
  if (value.kind === 'CURRENT_MONTH') return 'CURRENT_MONTH';
  if (value.kind === 'CALENDAR_YEAR') return `CALENDAR_YEAR:${value.year}`;
  return `FINANCIAL_YEAR:${value.startYear}`;
}

export function getExportPeriodDisplayLabel(
  value: ExportPeriodOptionValue,
  currentMonthLabel: string,
  currentYear: number
): string {
  if (value.kind === 'CURRENT_MONTH') return `Current Month (${currentMonthLabel} ${currentYear})`;
  if (value.kind === 'CALENDAR_YEAR') return `Full Year (${value.year})`;
  return formatFinancialYearLabel(value.startYear);
}

interface ExportPeriodPickerProps {
  value: ExportPeriodOptionValue;
  currentMonthLabel: string;
  currentYear: number;
  years: number[];
  financialStartYears: number[];
  disabled?: boolean;
  onChange: (value: ExportPeriodOptionValue) => void;
}

export default function ExportPeriodPicker({
  value,
  currentMonthLabel,
  currentYear,
  years,
  financialStartYears,
  disabled = false,
  onChange,
}: ExportPeriodPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const selectedKey = getExportPeriodOptionKey(value);
  const shortTriggerLabel =
    value.kind === 'CURRENT_MONTH'
      ? 'Current Month'
      : value.kind === 'CALENDAR_YEAR'
        ? `Full Year (${value.year})`
        : formatFinancialYearLabel(value.startYear);

  const selectOption = (next: ExportPeriodOptionValue) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => !disabled && setOpen((prev) => !prev)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Choose period scope for Excel & PDF export"
        className="inline-flex items-center gap-1.5 bg-white border border-gray-200 shadow-sm rounded-md px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <CalendarRange className="w-3.5 h-3.5 text-slate-500" />
        <span>{shortTriggerLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Export period scope"
          className="absolute right-0 mt-2 w-60 bg-white border border-gray-200 rounded-xl shadow-lg p-1.5 z-30"
        >
          <button
            type="button"
            role="option"
            aria-selected={selectedKey === 'CURRENT_MONTH'}
            onClick={() => selectOption({ kind: 'CURRENT_MONTH' })}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
              selectedKey === 'CURRENT_MONTH'
                ? 'bg-slate-900 text-white'
                : 'text-gray-700 hover:bg-gray-50'
            }`}
          >
            <div>
              <div className="text-xs font-semibold">Current Month</div>
              <div
                className={`text-[10px] ${
                  selectedKey === 'CURRENT_MONTH' ? 'text-slate-300' : 'text-gray-400'
                }`}
              >
                {currentMonthLabel} {currentYear}
              </div>
            </div>
            {selectedKey === 'CURRENT_MONTH' && <Check className="w-3.5 h-3.5 text-cyan-400" />}
          </button>

          <div className="my-1.5 border-t border-slate-100" />
          <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Calendar Year
          </div>
          {years.map((optionYear) => {
            const opt: ExportPeriodOptionValue = { kind: 'CALENDAR_YEAR', year: optionYear };
            const optKey = getExportPeriodOptionKey(opt);
            const active = selectedKey === optKey;
            return (
              <button
                key={optKey}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => selectOption(opt)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">Full Year ({optionYear})</div>
                  <div className={`text-[10px] ${active ? 'text-slate-300' : 'text-gray-400'}`}>
                    Jan {optionYear} – Dec {optionYear}
                  </div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-cyan-400" />}
              </button>
            );
          })}

          <div className="my-1.5 border-t border-slate-100" />
          <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Financial Year (Apr–Mar)
          </div>
          {financialStartYears.map((startYear) => {
            const opt: ExportPeriodOptionValue = { kind: 'FINANCIAL_YEAR', startYear };
            const optKey = getExportPeriodOptionKey(opt);
            const active = selectedKey === optKey;
            const fyLabel = formatFinancialYearLabel(startYear);
            return (
              <button
                key={optKey}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => selectOption(opt)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">{fyLabel}</div>
                  <div className={`text-[10px] ${active ? 'text-slate-300' : 'text-gray-400'}`}>
                    Apr {startYear} – Mar {startYear + 1}
                  </div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-cyan-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
