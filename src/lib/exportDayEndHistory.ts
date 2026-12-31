export interface DailyLedgerExportRecord {
  id: string;
  date: string | Date;
  openingBalance?: number | null;
  totalCash: number;
  totalUPI: number;
  totalSales: number;
  totalExpenses?: number | null;
  totalOwnerFunds?: number | null;
  netExpectedCash?: number | null;
  isManualEntry?: boolean;
  isShopClosed?: boolean;
  closedReason?: string | null;
  closedByRole?: string | null;
  createdAt: string | Date;
}

export interface MonthlyLedgerTotals {
  cashSales: number;
  expenses: number;
  ownerFunds: number;
  upi: number;
  revenue: number;
}

export const DAY_END_EXPORT_HEADERS = [
  'Closing Date',
  'Opening Float (INR)',
  'Cash Sales (INR)',
  'Galla Expenses (INR)',
  'Owner Funds (INR)',
  'Net Cash in Drawer (INR)',
  'UPI Total (INR)',
  'Total Revenue (INR)',
  'Closing Mode',
  'Closed By Role',
  'Recorded At',
] as const;

const CURRENCY_COL_INDICES = [1, 2, 3, 4, 5, 6, 7] as const;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeMonthlyLedgerTotals(
  records: DailyLedgerExportRecord[]
): MonthlyLedgerTotals {
  const sums = records.reduce(
    (acc, record) => ({
      cashSales: acc.cashSales + (Number(record.totalCash) || 0),
      expenses: acc.expenses + (Number(record.totalExpenses ?? 0) || 0),
      ownerFunds: acc.ownerFunds + (Number(record.totalOwnerFunds ?? 0) || 0),
      upi: acc.upi + (Number(record.totalUPI) || 0),
      revenue: acc.revenue + (Number(record.totalSales) || 0),
    }),
    { cashSales: 0, expenses: 0, ownerFunds: 0, upi: 0, revenue: 0 }
  );

  return {
    cashSales: round2(sums.cashSales),
    expenses: round2(sums.expenses),
    ownerFunds: round2(sums.ownerFunds),
    upi: round2(sums.upi),
    revenue: round2(sums.revenue),
  };
}

function buildExportFileBaseName(monthLabel: string, year: number): string {
  const safeMonth = monthLabel.trim().replace(/\s+/g, '-');
  return `Siddhi-Stationery-Day-End-Closing-${safeMonth}-${year}`;
}

function prepareChronologicalRows(records: DailyLedgerExportRecord[]) {
  const sorted = [...records].sort((a, b) => {
    const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (dateDiff !== 0) return dateDiff;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  const rows = sorted.map((record) => {
    const closingDate = new Date(record.date).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    const recordedAt = new Date(record.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const isShopClosed = Boolean(record.isShopClosed);
    const openingFloat = round2(Number(record.openingBalance ?? 0) || 0);
    const cashSales = isShopClosed ? 0 : round2(Number(record.totalCash) || 0);
    const totalExpenses = isShopClosed ? 0 : round2(Number(record.totalExpenses ?? 0) || 0);
    const totalOwnerFunds = isShopClosed ? 0 : round2(Number(record.totalOwnerFunds ?? 0) || 0);
    const netCashInDrawer = isShopClosed
      ? openingFloat
      : round2(
          record.netExpectedCash !== undefined && record.netExpectedCash !== null
            ? Number(record.netExpectedCash)
            : openingFloat + cashSales - totalExpenses
        );
    const upiTotal = isShopClosed ? 0 : round2(Number(record.totalUPI) || 0);
    const totalRevenue = isShopClosed ? 0 : round2(Number(record.totalSales) || 0);
    const closingMode = isShopClosed
      ? record.closedReason?.trim()
        ? `Closed (${record.closedReason.trim()})`
        : 'Closed'
      : record.isManualEntry
        ? 'Manual Override'
        : 'Auto';
    const closedByRole = record.closedByRole || 'ADMIN';

    return {
      closingDate,
      openingFloat,
      cashSales,
      totalExpenses,
      totalOwnerFunds,
      netCashInDrawer,
      upiTotal,
      totalRevenue,
      closingMode,
      closedByRole,
      recordedAt,
      isShopClosed,
    };
  });

  const totals = computeMonthlyLedgerTotals(sorted);
  return { rows, totals };
}

function formatInrAmount(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export async function exportDayEndHistoryToExcel(params: {
  records: DailyLedgerExportRecord[];
  monthLabel: string;
  year: number;
}): Promise<void> {
  const { records, monthLabel, year } = params;
  const XLSX = await import('xlsx');
  const { rows, totals } = prepareChronologicalRows(records);

  const openDaysCount = rows.filter((r) => !r.isShopClosed).length;
  const closedDaysCount = rows.length - openDaysCount;
  const avgDailyRevenue = openDaysCount > 0 ? round2(totals.revenue / openDaysCount) : 0;

  const sheetData: (string | number | null)[][] = [
    [...DAY_END_EXPORT_HEADERS],
    ...rows.map((r) => [
      r.closingDate,
      r.openingFloat,
      r.cashSales,
      r.totalExpenses,
      r.totalOwnerFunds,
      r.netCashInDrawer,
      r.upiTotal,
      r.totalRevenue,
      r.closingMode,
      r.closedByRole,
      r.recordedAt,
    ]),
    [
      'Total',
      null,
      totals.cashSales,
      totals.expenses,
      totals.ownerFunds,
      null,
      totals.upi,
      totals.revenue,
      closedDaysCount > 0
        ? `${openDaysCount} open, ${closedDaysCount} closed`
        : `${openDaysCount} open`,
      `Avg/open: ${formatInrAmount(avgDailyRevenue)}`,
      '',
    ],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

  // Format currency cells with standard comma-grouped two-decimal numeric format
  for (let rowIdx = 1; rowIdx < sheetData.length; rowIdx++) {
    for (const colIdx of CURRENCY_COL_INDICES) {
      const cellAddress = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
      const cell = worksheet[cellAddress];
      if (cell && cell.t === 'n') {
        cell.z = '#,##0.00';
      }
    }
  }

  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 24 },
    { wch: 17 },
    { wch: 20 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  const sheetName = `${monthLabel} ${year}`.slice(0, 31);
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  const fileName = `${buildExportFileBaseName(monthLabel, year)}.xlsx`;
  XLSX.writeFile(workbook, fileName);
}

export async function exportDayEndHistoryToPdf(params: {
  records: DailyLedgerExportRecord[];
  monthLabel: string;
  year: number;
}): Promise<void> {
  const { records, monthLabel, year } = params;
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const { rows, totals } = prepareChronologicalRows(records);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const exportedAt = new Date().toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const openDaysCount = rows.filter((r) => !r.isShopClosed).length;
  const closedDaysCount = rows.length - openDaysCount;
  const avgDailyRevenue = openDaysCount > 0 ? round2(totals.revenue / openDaysCount) : 0;

  // Clean document header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Siddhi Stationery \u2014 Day-End Closing History', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Month: ${monthLabel} ${year}  |  Open Days: ${openDaysCount}${closedDaysCount > 0 ? ` (${closedDaysCount} Closed/Holiday)` : ''}  |  Avg/Open Day: INR ${formatInrAmount(avgDailyRevenue)}`,
    14,
    22
  );
  doc.text(`Exported: ${exportedAt}`, pageWidth - 14, 22, { align: 'right' });

  const bodyRows = rows.map((r) => [
    r.closingDate,
    formatInrAmount(r.openingFloat),
    formatInrAmount(r.cashSales),
    formatInrAmount(r.totalExpenses),
    formatInrAmount(r.totalOwnerFunds),
    formatInrAmount(r.netCashInDrawer),
    formatInrAmount(r.upiTotal),
    formatInrAmount(r.totalRevenue),
    r.closingMode,
    r.closedByRole,
    r.recordedAt,
  ]);

  const totalRow = [
    'Total',
    '-',
    formatInrAmount(totals.cashSales),
    formatInrAmount(totals.expenses),
    formatInrAmount(totals.ownerFunds),
    '-',
    formatInrAmount(totals.upi),
    formatInrAmount(totals.revenue),
    '',
    '',
    '',
  ];

  autoTable(doc, {
    startY: 27,
    margin: { left: 14, right: 14, bottom: 16 },
    head: [[...DAY_END_EXPORT_HEADERS]],
    body: bodyRows,
    foot: [totalRow],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.4,
      textColor: [51, 65, 85],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 23, halign: 'left' },
      1: { cellWidth: 24, halign: 'right' },
      2: { cellWidth: 23, halign: 'right' },
      3: { cellWidth: 25, halign: 'right' },
      4: { cellWidth: 23, halign: 'right' },
      5: { cellWidth: 28, halign: 'right' },
      6: { cellWidth: 22, halign: 'right' },
      7: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 28, halign: 'left' },
      9: { cellWidth: 24, halign: 'center' },
      10: { cellWidth: 24, halign: 'right' },
    },
    didParseCell: (hookData) => {
      const colIndex = hookData.column.index;
      if (hookData.section === 'head' || hookData.section === 'foot') {
        if ((colIndex >= 1 && colIndex <= 7) || colIndex === 10) {
          hookData.cell.styles.halign = 'right';
        } else if (colIndex === 9) {
          hookData.cell.styles.halign = 'center';
        } else {
          hookData.cell.styles.halign = 'left';
        }
      }
    },
    didDrawPage: (hookData) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Open Days: ${openDaysCount}${closedDaysCount > 0 ? ` | Closed/Holiday: ${closedDaysCount}` : ''} | Avg/Open Day: INR ${formatInrAmount(avgDailyRevenue)} | Immutable Audit Snapshot`,
        14,
        pageHeight - 8
      );
      doc.text(
        `Page ${hookData.pageNumber} of ${pageCount}`,
        pageWidth - 14,
        pageHeight - 8,
        { align: 'right' }
      );
    },
  });

  const fileName = `${buildExportFileBaseName(monthLabel, year)}.pdf`;
  doc.save(fileName);
}

export type AnnualExportPeriod =
  | { kind: 'CALENDAR_YEAR'; year: number }
  | { kind: 'FINANCIAL_YEAR'; startYear: number };

export interface MonthlySummaryRow {
  monthKey: string;
  monthLabel: string;
  openingFloat: number;
  cashSales: number;
  totalExpenses: number;
  totalOwnerFunds: number;
  netCashInDrawer: number;
  upiTotal: number;
  totalRevenue: number;
  recordCount: number;
  openDaysCount: number;
  closedDaysCount: number;
}

export interface AnnualSummaryTotals {
  openingFloat: number;
  cashSales: number;
  totalExpenses: number;
  totalOwnerFunds: number;
  netCashInDrawer: number;
  upiTotal: number;
  totalRevenue: number;
  recordCount: number;
  openDaysCount: number;
  closedDaysCount: number;
}

const MONTH_FULL_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const ANNUAL_SUMMARY_HEADERS = [
  'Month',
  'Opening Float (INR)',
  'Cash Sales (INR)',
  'Galla Expenses (INR)',
  'Owner Funds (INR)',
  'Net Cash in Drawer (INR)',
  'UPI Total (INR)',
  'Total Revenue (INR)',
  'Record Count',
] as const;

export function formatFinancialYearLabel(startYear: number): string {
  const endTwoDigits = String((startYear + 1) % 100).padStart(2, '0');
  return `FY ${startYear}-${endTwoDigits}`;
}

export function buildAnnualPeriodMeta(period: AnnualExportPeriod): {
  label: string;
  rangeSubtitle: string;
  fileSuffix: string;
} {
  if (period.kind === 'CALENDAR_YEAR') {
    return {
      label: `Full Year ${period.year}`,
      rangeSubtitle: `Jan ${period.year} \u2013 Dec ${period.year}`,
      fileSuffix: `${period.year}`,
    };
  }
  const fyLabel = formatFinancialYearLabel(period.startYear);
  return {
    label: fyLabel,
    rangeSubtitle: `Apr ${period.startYear} \u2013 Mar ${period.startYear + 1}`,
    fileSuffix: fyLabel.replace(/\s+/g, '-'),
  };
}

function buildPeriodMonths(period: AnnualExportPeriod) {
  const slots: Array<{ year: number; month: number; key: string; label: string; shortLabel: string }> = [];
  if (period.kind === 'CALENDAR_YEAR') {
    for (let month = 1; month <= 12; month++) {
      slots.push({
        year: period.year,
        month,
        key: `${period.year}-${String(month).padStart(2, '0')}`,
        label: `${MONTH_FULL_NAMES[month - 1]} ${period.year}`,
        shortLabel: `${MONTH_SHORT_NAMES[month - 1]} ${period.year}`,
      });
    }
  } else {
    for (let i = 0; i < 12; i++) {
      const monthIndex = (3 + i) % 12; // Apr (3) .. Mar (2)
      const year = monthIndex >= 3 ? period.startYear : period.startYear + 1;
      const month = monthIndex + 1;
      slots.push({
        year,
        month,
        key: `${year}-${String(month).padStart(2, '0')}`,
        label: `${MONTH_FULL_NAMES[monthIndex]} ${year}`,
        shortLabel: `${MONTH_SHORT_NAMES[monthIndex]} ${year}`,
      });
    }
  }
  return slots;
}

export function computeMonthlySummary(
  records: DailyLedgerExportRecord[],
  period: AnnualExportPeriod
): { months: MonthlySummaryRow[]; grandTotal: AnnualSummaryTotals } {
  const slots = buildPeriodMonths(period);
  const bucketMap = new Map<string, MonthlySummaryRow>(
    slots.map((slot) => [
      slot.key,
      {
        monthKey: slot.key,
        monthLabel: slot.label,
        openingFloat: 0,
        cashSales: 0,
        totalExpenses: 0,
        totalOwnerFunds: 0,
        netCashInDrawer: 0,
        upiTotal: 0,
        totalRevenue: 0,
        recordCount: 0,
        openDaysCount: 0,
        closedDaysCount: 0,
      },
    ])
  );

  for (const record of records) {
    const d = new Date(record.date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const bucket = bucketMap.get(key);
    if (!bucket) continue;

    const isShopClosed = Boolean(record.isShopClosed);
    const openingFloat = Number(record.openingBalance ?? 0) || 0;
    const cashSales = isShopClosed ? 0 : Number(record.totalCash) || 0;
    const totalExpenses = isShopClosed ? 0 : Number(record.totalExpenses ?? 0) || 0;
    const totalOwnerFunds = isShopClosed ? 0 : Number(record.totalOwnerFunds ?? 0) || 0;
    const netCashInDrawer = isShopClosed
      ? openingFloat
      : record.netExpectedCash !== undefined && record.netExpectedCash !== null
        ? Number(record.netExpectedCash)
        : openingFloat + cashSales - totalExpenses;
    const upiTotal = isShopClosed ? 0 : Number(record.totalUPI) || 0;
    const totalRevenue = isShopClosed ? 0 : Number(record.totalSales) || 0;

    bucket.openingFloat += openingFloat;
    bucket.cashSales += cashSales;
    bucket.totalExpenses += totalExpenses;
    bucket.totalOwnerFunds += totalOwnerFunds;
    bucket.netCashInDrawer += netCashInDrawer;
    bucket.upiTotal += upiTotal;
    bucket.totalRevenue += totalRevenue;
    bucket.recordCount += 1;
    if (isShopClosed) {
      bucket.closedDaysCount += 1;
    } else {
      bucket.openDaysCount += 1;
    }
  }

  const months: MonthlySummaryRow[] = slots.map((slot) => {
    const b = bucketMap.get(slot.key)!;
    return {
      ...b,
      openingFloat: round2(b.openingFloat),
      cashSales: round2(b.cashSales),
      totalExpenses: round2(b.totalExpenses),
      totalOwnerFunds: round2(b.totalOwnerFunds),
      netCashInDrawer: round2(b.netCashInDrawer),
      upiTotal: round2(b.upiTotal),
      totalRevenue: round2(b.totalRevenue),
    };
  });

  const rawTotals = months.reduce<AnnualSummaryTotals>(
    (acc, m) => ({
      openingFloat: acc.openingFloat + m.openingFloat,
      cashSales: acc.cashSales + m.cashSales,
      totalExpenses: acc.totalExpenses + m.totalExpenses,
      totalOwnerFunds: acc.totalOwnerFunds + m.totalOwnerFunds,
      netCashInDrawer: acc.netCashInDrawer + m.netCashInDrawer,
      upiTotal: acc.upiTotal + m.upiTotal,
      totalRevenue: acc.totalRevenue + m.totalRevenue,
      recordCount: acc.recordCount + m.recordCount,
      openDaysCount: acc.openDaysCount + m.openDaysCount,
      closedDaysCount: acc.closedDaysCount + m.closedDaysCount,
    }),
    {
      openingFloat: 0,
      cashSales: 0,
      totalExpenses: 0,
      totalOwnerFunds: 0,
      netCashInDrawer: 0,
      upiTotal: 0,
      totalRevenue: 0,
      recordCount: 0,
      openDaysCount: 0,
      closedDaysCount: 0,
    }
  );

  const grandTotal: AnnualSummaryTotals = {
    openingFloat: round2(rawTotals.openingFloat),
    cashSales: round2(rawTotals.cashSales),
    totalExpenses: round2(rawTotals.totalExpenses),
    totalOwnerFunds: round2(rawTotals.totalOwnerFunds),
    netCashInDrawer: round2(rawTotals.netCashInDrawer),
    upiTotal: round2(rawTotals.upiTotal),
    totalRevenue: round2(rawTotals.totalRevenue),
    recordCount: rawTotals.recordCount,
    openDaysCount: rawTotals.openDaysCount,
    closedDaysCount: rawTotals.closedDaysCount,
  };

  return { months, grandTotal };
}

export async function exportDayEndAnnualHistoryToExcel(params: {
  records: DailyLedgerExportRecord[];
  period: AnnualExportPeriod;
}): Promise<void> {
  const { records, period } = params;
  const XLSX = await import('xlsx');
  const { label, rangeSubtitle, fileSuffix } = buildAnnualPeriodMeta(period);
  const { months, grandTotal } = computeMonthlySummary(records, period);
  const { rows } = prepareChronologicalRows(records);

  const avgDailyRevenue =
    grandTotal.openDaysCount > 0
      ? round2(grandTotal.totalRevenue / grandTotal.openDaysCount)
      : 0;

  const summarySheetData: (string | number | null)[][] = [
    [`Siddhi Stationery — Day-End Closing Monthly Summary (${label})`],
    [
      `Period: ${rangeSubtitle} | Open Days: ${grandTotal.openDaysCount} | Closed/Holiday: ${grandTotal.closedDaysCount} | Avg Daily Revenue (Open Days): INR ${formatInrAmount(avgDailyRevenue)}`,
    ],
    [],
    [...ANNUAL_SUMMARY_HEADERS],
    ...months.map((m) => [
      m.monthLabel,
      m.openingFloat,
      m.cashSales,
      m.totalExpenses,
      m.totalOwnerFunds,
      m.netCashInDrawer,
      m.upiTotal,
      m.totalRevenue,
      m.recordCount,
    ]),
    [
      'Grand Total',
      grandTotal.openingFloat,
      grandTotal.cashSales,
      grandTotal.totalExpenses,
      grandTotal.totalOwnerFunds,
      grandTotal.netCashInDrawer,
      grandTotal.upiTotal,
      grandTotal.totalRevenue,
      grandTotal.recordCount,
    ],
  ];

  const summarySheet = XLSX.utils.aoa_to_sheet(summarySheetData);
  const summaryDataStartRow = 4; // 0-indexed row right after header
  for (let rowIdx = summaryDataStartRow; rowIdx < summarySheetData.length; rowIdx++) {
    for (let colIdx = 1; colIdx <= 7; colIdx++) {
      const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
      const cell = summarySheet[addr];
      if (cell && cell.t === 'n') {
        cell.z = '#,##0.00';
      }
    }
    const countAddr = XLSX.utils.encode_cell({ r: rowIdx, c: 8 });
    const countCell = summarySheet[countAddr];
    if (countCell && countCell.t === 'n') {
      countCell.z = '#,##0';
    }
  }
  summarySheet['!cols'] = [
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 24 },
    { wch: 17 },
    { wch: 20 },
    { wch: 14 },
  ];

  const allRecordsSheetData: (string | number | null)[][] = [
    [...DAY_END_EXPORT_HEADERS],
    ...rows.map((r) => [
      r.closingDate,
      r.openingFloat,
      r.cashSales,
      r.totalExpenses,
      r.totalOwnerFunds,
      r.netCashInDrawer,
      r.upiTotal,
      r.totalRevenue,
      r.closingMode,
      r.closedByRole,
      r.recordedAt,
    ]),
    [
      'Grand Total',
      grandTotal.openingFloat,
      grandTotal.cashSales,
      grandTotal.totalExpenses,
      grandTotal.totalOwnerFunds,
      grandTotal.netCashInDrawer,
      grandTotal.upiTotal,
      grandTotal.totalRevenue,
      '',
      '',
      `${rows.length} records`,
    ],
  ];

  const allRecordsSheet = XLSX.utils.aoa_to_sheet(allRecordsSheetData);
  for (let rowIdx = 1; rowIdx < allRecordsSheetData.length; rowIdx++) {
    for (const colIdx of CURRENCY_COL_INDICES) {
      const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
      const cell = allRecordsSheet[addr];
      if (cell && cell.t === 'n') {
        cell.z = '#,##0.00';
      }
    }
  }
  allRecordsSheet['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 24 },
    { wch: 17 },
    { wch: 20 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Monthly Summary');
  XLSX.utils.book_append_sheet(workbook, allRecordsSheet, 'All Records');

  const fileName = `Siddhi-Stationery-Day-End-Closing-${fileSuffix}.xlsx`;
  XLSX.writeFile(workbook, fileName);
}

export async function exportDayEndAnnualHistoryToPdf(params: {
  records: DailyLedgerExportRecord[];
  period: AnnualExportPeriod;
}): Promise<void> {
  const { records, period } = params;
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const { label, rangeSubtitle, fileSuffix } = buildAnnualPeriodMeta(period);
  const { months, grandTotal } = computeMonthlySummary(records, period);
  const { rows } = prepareChronologicalRows(records);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const exportedAt = new Date().toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // --- PAGE 1: Executive Summary + Monthly Summary Table ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`Siddhi Stationery \u2014 Day-End Closing Report (${label})`, 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Period: ${rangeSubtitle}`, 14, 21.5);
  doc.text(`Exported: ${exportedAt}`, pageWidth - 14, 21.5, { align: 'right' });

  // Executive KPI cards across 269mm usable width (CLOSED/Holiday days excluded from average)
  const avgDailyRevenue =
    grandTotal.openDaysCount > 0
      ? round2(grandTotal.totalRevenue / grandTotal.openDaysCount)
      : 0;
  const activeMonths = months.filter((m) => m.openDaysCount > 0).length;

  const kpis = [
    { title: 'TOTAL REVENUE', value: `INR ${formatInrAmount(grandTotal.totalRevenue)}`, accent: [15, 23, 42] as const },
    { title: 'CASH SALES', value: `INR ${formatInrAmount(grandTotal.cashSales)}`, accent: [5, 150, 105] as const },
    { title: 'UPI TOTAL', value: `INR ${formatInrAmount(grandTotal.upiTotal)}`, accent: [2, 132, 199] as const },
    { title: 'TOTAL EXPENSES', value: `INR ${formatInrAmount(grandTotal.totalExpenses)}`, accent: [225, 29, 72] as const },
    {
      title: `OPEN DAYS (${activeMonths}/12 MO)`,
      value:
        grandTotal.closedDaysCount > 0
          ? `${grandTotal.openDaysCount} (+${grandTotal.closedDaysCount} off) | Avg ${formatInrAmount(avgDailyRevenue)}`
          : `${grandTotal.openDaysCount}  |  Avg ${formatInrAmount(avgDailyRevenue)}`,
      accent: [71, 85, 105] as const,
    },
  ];

  const gap = 4;
  const cardWidth = (pageWidth - 28 - gap * (kpis.length - 1)) / kpis.length;
  const cardY = 27;
  const cardH = 18;

  kpis.forEach((kpi, index) => {
    const x = 14 + index * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cardY, cardWidth, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.title, x + 3.5, cardY + 6.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.text(kpi.value, x + 3.5, cardY + 13.5);
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Monthly Summary Breakdown', 14, 53);

  const summaryBodyRows = months.map((m) => [
    m.monthLabel,
    formatInrAmount(m.openingFloat),
    formatInrAmount(m.cashSales),
    formatInrAmount(m.totalExpenses),
    formatInrAmount(m.totalOwnerFunds),
    formatInrAmount(m.netCashInDrawer),
    formatInrAmount(m.upiTotal),
    formatInrAmount(m.totalRevenue),
    String(m.recordCount),
  ]);

  const summaryFootRow = [
    'Grand Total',
    formatInrAmount(grandTotal.openingFloat),
    formatInrAmount(grandTotal.cashSales),
    formatInrAmount(grandTotal.totalExpenses),
    formatInrAmount(grandTotal.totalOwnerFunds),
    formatInrAmount(grandTotal.netCashInDrawer),
    formatInrAmount(grandTotal.upiTotal),
    formatInrAmount(grandTotal.totalRevenue),
    String(grandTotal.recordCount),
  ];

  autoTable(doc, {
    startY: 56,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [[...ANNUAL_SUMMARY_HEADERS]],
    body: summaryBodyRows,
    foot: [summaryFootRow],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [51, 65, 85],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 9,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 37, halign: 'left', fontStyle: 'bold' },
      1: { cellWidth: 29, halign: 'right' },
      2: { cellWidth: 28, halign: 'right' },
      3: { cellWidth: 29, halign: 'right' },
      4: { cellWidth: 28, halign: 'right' },
      5: { cellWidth: 34, halign: 'right' },
      6: { cellWidth: 28, halign: 'right' },
      7: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 24, halign: 'center' },
    },
    didParseCell: (hookData) => {
      const colIndex = hookData.column.index;
      if (hookData.section === 'head' || hookData.section === 'foot') {
        if (colIndex >= 1 && colIndex <= 7) {
          hookData.cell.styles.halign = 'right';
        } else if (colIndex === 8) {
          hookData.cell.styles.halign = 'center';
        } else {
          hookData.cell.styles.halign = 'left';
        }
      }
      if (hookData.section === 'body') {
        const monthRow = months[hookData.row.index];
        if (monthRow && monthRow.recordCount === 0) {
          hookData.cell.styles.textColor = [148, 163, 184];
          hookData.cell.styles.fontStyle = 'normal';
        }
      }
    },
  });

  const lastSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 175;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Note: Cumulative Opening Float and Net Cash totals represent summed closed-day snapshots. Ledger records are immutable and read-only.',
    14,
    Math.min(lastSummaryY + 6, pageHeight - 15)
  );

  // --- SUBSEQUENT PAGES: Full Chronological Ledger Rows ---
  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`Chronological Day-End Ledger \u2014 ${label}`, 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`${rangeSubtitle}  \u2022  ${rows.length} closing records`, 14, 21);

  if (rows.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(148, 163, 184);
    doc.text('No day-end closing records found for this period.', pageWidth / 2, 60, {
      align: 'center',
    });
  } else {
    const ledgerBodyRows = rows.map((r) => [
      r.closingDate,
      formatInrAmount(r.openingFloat),
      formatInrAmount(r.cashSales),
      formatInrAmount(r.totalExpenses),
      formatInrAmount(r.totalOwnerFunds),
      formatInrAmount(r.netCashInDrawer),
      formatInrAmount(r.upiTotal),
      formatInrAmount(r.totalRevenue),
      r.closingMode,
      r.closedByRole,
      r.recordedAt,
    ]);

    const ledgerFootRow = [
      'Grand Total',
      formatInrAmount(grandTotal.openingFloat),
      formatInrAmount(grandTotal.cashSales),
      formatInrAmount(grandTotal.totalExpenses),
      formatInrAmount(grandTotal.totalOwnerFunds),
      formatInrAmount(grandTotal.netCashInDrawer),
      formatInrAmount(grandTotal.upiTotal),
      formatInrAmount(grandTotal.totalRevenue),
      '',
      '',
      `${rows.length} rec`,
    ];

    autoTable(doc, {
      startY: 26,
      margin: { left: 14, right: 14, bottom: 16 },
      head: [[...DAY_END_EXPORT_HEADERS]],
      body: ledgerBodyRows,
      foot: [ledgerFootRow],
      showHead: 'everyPage',
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2.1,
        textColor: [51, 65, 85],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 7.8,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 23, halign: 'left' },
        1: { cellWidth: 24, halign: 'right' },
        2: { cellWidth: 23, halign: 'right' },
        3: { cellWidth: 25, halign: 'right' },
        4: { cellWidth: 23, halign: 'right' },
        5: { cellWidth: 28, halign: 'right' },
        6: { cellWidth: 22, halign: 'right' },
        7: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
        8: { cellWidth: 28, halign: 'left' },
        9: { cellWidth: 24, halign: 'center' },
        10: { cellWidth: 24, halign: 'right' },
      },
      didParseCell: (hookData) => {
        const colIndex = hookData.column.index;
        if (hookData.section === 'head' || hookData.section === 'foot') {
          if ((colIndex >= 1 && colIndex <= 7) || colIndex === 10) {
            hookData.cell.styles.halign = 'right';
          } else if (colIndex === 9) {
            hookData.cell.styles.halign = 'center';
          } else {
            hookData.cell.styles.halign = 'left';
          }
        }
      },
    });
  }

  // Stamp consistent footers & true total page counts on every page
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    doc.setPage(pageNum);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Period: ${label} | Records: ${rows.length} | Immutable Day-End Audit Snapshot`,
      14,
      pageHeight - 8
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - 14, pageHeight - 8, {
      align: 'right',
    });
  }

  const fileName = `Siddhi-Stationery-Day-End-Closing-${fileSuffix}.pdf`;
  doc.save(fileName);
}
