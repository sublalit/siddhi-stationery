export type NeedPriorityType = 'NORMAL' | 'URGENT';
export type NeedSourceType = 'MANUAL' | 'LOW_STOCK';

export interface NeedItemDTO {
  id: string;
  itemName: string;
  quantityUnit: string;
  categoryNote: string | null;
  priority: NeedPriorityType;
  isPurchased: boolean;
  source?: NeedSourceType;
  productId: string | null;
  purchasedAddedToProductId?: string | null;
  stockSyncedAt?: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export function getPendingNeedItemsSorted(items: NeedItemDTO[]): NeedItemDTO[] {
  return items
    .filter((item) => !item.isPurchased)
    .sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority === 'URGENT' ? -1 : 1;
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
}

export function formatNeedListForWhatsApp(items: NeedItemDTO[]): string {
  const pending = getPendingNeedItemsSorted(items);
  if (pending.length === 0) return '';

  const dateLabel = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const urgentCount = pending.filter((i) => i.priority === 'URGENT').length;
  const headerMeta =
    urgentCount > 0
      ? `_${dateLabel} • ${pending.length} item${pending.length === 1 ? '' : 's'} (${urgentCount} urgent)_`
      : `_${dateLabel} • ${pending.length} item${pending.length === 1 ? '' : 's'}_`;

  const lines = pending.map((item) => {
    const urgentPrefix = item.priority === 'URGENT' ? '*[URGENT]* ' : '';
    const noteSuffix = item.categoryNote?.trim() ? ` _(${item.categoryNote.trim()})_` : '';
    return `• ${urgentPrefix}*${item.itemName}* — ${item.quantityUnit}${noteSuffix}`;
  });

  return [
    '*Siddhi Stationery — Restock / Order List*',
    headerMeta,
    '',
    ...lines,
  ].join('\n');
}

export async function exportNeedListToPdf(items: NeedItemDTO[]): Promise<void> {
  const pending = getPendingNeedItemsSorted(items);
  if (pending.length === 0) return;

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const urgentCount = pending.filter((i) => i.priority === 'URGENT').length;
  const exportedAt = new Date().toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Siddhi Stationery \u2014 Restock / Purchase Need List', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Pending Items: ${pending.length}${urgentCount > 0 ? ` (${urgentCount} Urgent)` : ''}`,
    14,
    23
  );
  doc.text(`Generated: ${exportedAt}`, pageWidth - 14, 23, { align: 'right' });

  const bodyRows = pending.map((item, idx) => [
    String(idx + 1),
    item.itemName,
    item.quantityUnit,
    item.categoryNote?.trim() || '-',
    item.priority === 'URGENT' ? 'URGENT' : 'Normal',
  ]);

  autoTable(doc, {
    startY: 28,
    margin: { left: 14, right: 14, bottom: 16 },
    head: [['#', 'Item Name', 'Quantity / Unit', 'Category / Supplier', 'Priority']],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 3,
      textColor: [51, 65, 85],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 68, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 36, halign: 'left' },
      3: { cellWidth: 44, halign: 'left' },
      4: { cellWidth: 22, halign: 'center' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'head') {
        if (hookData.column.index === 0 || hookData.column.index === 4) {
          hookData.cell.styles.halign = 'center';
        }
      }
      if (hookData.section === 'body' && hookData.column.index === 4) {
        const val = String(hookData.cell.raw ?? '');
        if (val === 'URGENT') {
          hookData.cell.styles.textColor = [190, 18, 60];
          hookData.cell.styles.fillColor = [255, 241, 242];
          hookData.cell.styles.fontStyle = 'bold';
        } else {
          hookData.cell.styles.textColor = [71, 85, 105];
        }
      }
    },
    didDrawPage: (hookData) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text('Siddhi Stationery • Purchase Need List', 14, pageHeight - 8);
      doc.text(
        `Page ${hookData.pageNumber} of ${pageCount}`,
        pageWidth - 14,
        pageHeight - 8,
        { align: 'right' }
      );
    },
  });

  const now = new Date();
  const dateStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  doc.save(`Siddhi-Stationery-Need-List-${dateStamp}.pdf`);
}
