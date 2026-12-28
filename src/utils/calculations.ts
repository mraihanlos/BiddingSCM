import type {
  AwardBreakdownEntry,
  BidCase,
  EvaluationSummary,
  LineItem,
  Vendor,
  VendorComputedTotals,
} from '../types/bid';

export type ParsedQuotePrice =
  | { kind: 'nq'; value: null }
  | { kind: 'empty'; value: null }
  | { kind: 'number'; value: number };

/**
 * Parses a vendor unit price input cell.
 * Accepts "NQ" (case-insensitive), numbers with comma or dot thousand separators,
 * or "Rp 125,000" formatted strings.
 */
export function parseQuoteUnitPrice(raw: string | undefined | null): ParsedQuotePrice {
  if (raw == null) return { kind: 'empty', value: null };
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '-') return { kind: 'empty', value: null };

  const upper = trimmed.toUpperCase();
  if (upper === 'NQ' || upper === 'NO QUOTE' || upper === 'N/Q') {
    return { kind: 'nq', value: null };
  }

  const num = parseNumericCurrency(trimmed);
  if (num === null) return { kind: 'empty', value: null };
  return { kind: 'number', value: num };
}

/**
 * Parses Indonesian/international numeric currency text into a JS number.
 */
export function parseNumericCurrency(raw: string): number | null {
  const cleaned = raw
    .replace(/^(rp\.?|idr)\s*/i, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned) return null;

  // Handle patterns like 125.000 or 1.250.000 (dots as thousand separators)
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    const val = Number(cleaned.replace(/\./g, ''));
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // Handle patterns like 125,000 or 1,250,000.50 (commas as thousand separators)
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    const val = Number(cleaned.replace(/,/g, ''));
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // Handle Indonesian decimal comma: 125.000,50
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(cleaned)) {
    const val = Number(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // Standard plain number
  const normalized = cleaned.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const val = Number(normalized);
  return Number.isFinite(val) && val >= 0 ? val : null;
}

/**
 * Computes discount amount in IDR from a commercial term string such as "5%", "2.5%", or "50,000".
 */
export function parseDiscountAmount(raw: string | undefined, subtotal: number): number {
  if (!raw || subtotal <= 0) return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || /^(none|no|nil|0)$/i.test(trimmed)) return 0;

  const pctMatch = trimmed.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (pctMatch) {
    const pct = Number(pctMatch[1].replace(',', '.'));
    if (Number.isFinite(pct) && pct > 0) {
      return Math.min(subtotal, Math.round((subtotal * pct) / 100));
    }
  }

  const fixed = parseNumericCurrency(trimmed);
  if (fixed !== null && fixed > 0) {
    return Math.min(subtotal, Math.round(fixed));
  }

  return 0;
}

/**
 * Parses numeric transportation cost in IDR if provided (returns 0 for "Free", "Included", or blank).
 */
export function parseTransportCost(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || /free|include|gratis|franco|nil/i.test(trimmed)) {
    return 0;
  }
  const fixed = parseNumericCurrency(trimmed);
  return fixed !== null && fixed > 0 ? Math.round(fixed) : 0;
}

export function formatIdr(value: number | null | undefined, showDashForZero = true): string {
  if (value == null || !Number.isFinite(value)) return '-';
  if (showDashForZero && Math.round(value) === 0) return '-';
  return Math.round(value).toLocaleString('en-US');
}

export function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value === 0) return '-';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

/**
 * Computes auto-numbered row labels for items; sub-items remain blank without incrementing No.
 */
export function getDisplayRowNumbers(items: LineItem[]): string[] {
  let counter = 0;
  return items.map((item) => {
    if (item.isSubItem) return '';
    counter += 1;
    return String(counter);
  });
}

/**
 * Computes line item total for a given vendor cell.
 * Returns 'NQ' if the vendor marked NQ, null if blank, or numeric Qty * UnitPrice.
 */
export function computeVendorLineTotal(
  item: LineItem,
  vendorId: string,
  useInitial = false
): number | 'NQ' | null {
  const cell = item.quotes[vendorId];
  const raw = useInitial ? (cell?.initialUnitPrice ?? cell?.unitPrice) : cell?.unitPrice;
  const parsed = parseQuoteUnitPrice(raw);
  if (parsed.kind === 'nq') return 'NQ';
  if (parsed.kind === 'empty') return null;
  const qty = Number.isFinite(item.qtyOrder) ? item.qtyOrder : 0;
  return Math.round(qty * parsed.value);
}

/**
 * Full real-time evaluation engine for a BidCase.
 */
export function computeEvaluation(bidCase: BidCase): EvaluationSummary {
  const taxRate = Number.isFinite(bidCase.taxRatePercent) ? bidCase.taxRatePercent : 11;

  // 1. OE Grand Totals
  let oeGrandTotalRp = 0;
  for (const item of bidCase.items) {
    const qty = Number.isFinite(item.qtyOrder) ? item.qtyOrder : 0;
    const oeUnit = Number.isFinite(item.oeUnitPrice) ? item.oeUnitPrice : 0;
    oeGrandTotalRp += Math.round(qty * oeUnit);
  }
  const oeGrandTotalUsd = bidCase.forexUsd > 0 ? oeGrandTotalRp / bidCase.forexUsd : null;
  const oeGrandTotalEur = bidCase.forexEur > 0 ? oeGrandTotalRp / bidCase.forexEur : null;
  const oeGrandTotalInclPpn = Math.round(oeGrandTotalRp * (1 + taxRate / 100));

  // 2. Lowest unit price per line item across all vendors
  const lowestUnitPriceByItem: Record<string, number | null> = {};
  for (const item of bidCase.items) {
    let minPrice: number | null = null;
    for (const vendor of bidCase.vendors) {
      const parsed = parseQuoteUnitPrice(item.quotes[vendor.id]?.unitPrice);
      if (parsed.kind === 'number' && parsed.value > 0) {
        if (minPrice === null || parsed.value < minPrice) {
          minPrice = parsed.value;
        }
      }
    }
    lowestUnitPriceByItem[item.id] = minPrice;
  }

  // 3. Per-vendor totals, completeness, and variances
  const vendorTotals: Record<string, VendorComputedTotals> = {};
  const incompleteVendorIds: string[] = [];

  for (const vendor of bidCase.vendors) {
    let subtotalItems = 0;
    let initialSubtotalItems = 0;
    let nqCount = 0;
    let missingCount = 0;

    for (const item of bidCase.items) {
      const lineTotal = computeVendorLineTotal(item, vendor.id, false);
      if (lineTotal === 'NQ') {
        nqCount += 1;
      } else if (lineTotal === null) {
        missingCount += 1;
      } else {
        subtotalItems += lineTotal;
      }

      const initTotal = computeVendorLineTotal(item, vendor.id, true);
      if (typeof initTotal === 'number') {
        initialSubtotalItems += initTotal;
      }
    }

    const discountAmount = parseDiscountAmount(vendor.terms.discount, subtotalItems);
    const transportAmount = parseTransportCost(vendor.terms.transportationCosts);
    const net = Math.max(0, subtotalItems - discountAmount) + transportAmount;
    const ppn = Math.round(net * (taxRate / 100));
    const total = net + ppn;

    const initDiscount = parseDiscountAmount(vendor.terms.discount, initialSubtotalItems);
    const initNet = Math.max(0, initialSubtotalItems - initDiscount) + transportAmount;
    const initialTotal = initNet + Math.round(initNet * (taxRate / 100));

    const isComplete = bidCase.items.length > 0 && nqCount === 0 && missingCount === 0;
    if (!isComplete) {
      incompleteVendorIds.push(vendor.id);
    }

    const savingsVsOePct =
      oeGrandTotalRp > 0 && net > 0 ? ((oeGrandTotalRp - net) / oeGrandTotalRp) * 100 : null;

    const savingsVsInitialPct =
      initialSubtotalItems > 0 && subtotalItems > 0
        ? ((initialSubtotalItems - subtotalItems) / initialSubtotalItems) * 100
        : null;

    vendorTotals[vendor.id] = {
      vendorId: vendor.id,
      vendorName: vendor.name,
      subtotalItems,
      initialSubtotalItems,
      discountAmount,
      transportAmount,
      net,
      ppn,
      total,
      initialTotal,
      nqCount,
      missingCount,
      isComplete,
      savingsVsOePct,
      savingsVsInitialPct,
    };
  }

  // 4. Identify lowest complete & lowest overall vendor
  let lowestCompleteVendorId: string | null = null;
  let lowestCompleteTotal = Infinity;
  let lowestOverallVendorId: string | null = null;
  let lowestOverallTotal = Infinity;

  for (const vendor of bidCase.vendors) {
    const vt = vendorTotals[vendor.id];
    if (!vt || vt.total <= 0) continue;

    if (vt.total < lowestOverallTotal) {
      lowestOverallTotal = vt.total;
      lowestOverallVendorId = vendor.id;
    }
    if (vt.isComplete && vt.total < lowestCompleteTotal) {
      lowestCompleteTotal = vt.total;
      lowestCompleteVendorId = vendor.id;
    }
  }

  // 5. Award Breakdown (Unified item-level selection supporting 1 or multiple winning vendors)
  const awardEntries: AwardBreakdownEntry[] = [];
  const hasExplicitItemAwards = bidCase.items.some((it) => it.awardedVendorId !== undefined);

  if (bidCase.awardMode === 'overall' && !hasExplicitItemAwards) {
    const winner = bidCase.vendors.find((v) => v.id === bidCase.selectedWinnerId);
    if (winner && vendorTotals[winner.id]) {
      const vt = vendorTotals[winner.id];
      awardEntries.push({
        vendorId: winner.id,
        vendorName: winner.name,
        itemIds: bidCase.items
          .filter((it) => typeof computeVendorLineTotal(it, winner.id) === 'number')
          .map((it) => it.id),
        net: vt.net,
        ppn: vt.ppn,
        total: vt.total,
      });
    }
  } else {
    // Group awarded line items per vendor (supports single vendor winning all items OR multiple vendors winning different items)
    const grouped = new Map<string, { itemIds: string[]; subtotal: number }>();
    for (const item of bidCase.items) {
      const vId =
        item.awardedVendorId !== undefined
          ? item.awardedVendorId
          : bidCase.awardMode === 'overall'
            ? bidCase.selectedWinnerId
            : '';
      if (!vId) continue;
      const lineTotal = computeVendorLineTotal(item, vId, false);
      if (typeof lineTotal !== 'number') continue;
      const existing = grouped.get(vId) || { itemIds: [], subtotal: 0 };
      existing.itemIds.push(item.id);
      existing.subtotal += lineTotal;
      grouped.set(vId, existing);
    }

    for (const vendor of bidCase.vendors) {
      const entry = grouped.get(vendor.id);
      if (!entry) continue;
      const discountAmount = parseDiscountAmount(vendor.terms.discount, entry.subtotal);
      const transportAmount = parseTransportCost(vendor.terms.transportationCosts);
      const net = Math.max(0, entry.subtotal - discountAmount) + transportAmount;
      const ppn = Math.round(net * (taxRate / 100));
      awardEntries.push({
        vendorId: vendor.id,
        vendorName: vendor.name,
        itemIds: entry.itemIds,
        net,
        ppn,
        total: net + ppn,
      });
    }
  }

  const awardedNetTotal = awardEntries.reduce((sum, e) => sum + e.net, 0);
  const awardedGrandTotalInclPpn = awardEntries.reduce((sum, e) => sum + e.total, 0);
  const exceedsOeBudget = oeGrandTotalRp > 0 && awardedNetTotal > oeGrandTotalRp;
  const oeVarianceRp = oeGrandTotalRp > 0 ? oeGrandTotalRp - awardedNetTotal : 0;
  const oeVariancePct =
    oeGrandTotalRp > 0 && awardedNetTotal > 0
      ? ((oeGrandTotalRp - awardedNetTotal) / oeGrandTotalRp) * 100
      : null;

  return {
    oeGrandTotalRp,
    oeGrandTotalUsd,
    oeGrandTotalEur,
    oeGrandTotalInclPpn,
    vendorTotals,
    lowestCompleteVendorId,
    lowestOverallVendorId,
    lowestUnitPriceByItem,
    incompleteVendorIds,
    awardEntries,
    awardedGrandTotalInclPpn,
    awardedNetTotal,
    exceedsOeBudget,
    oeVarianceRp,
    oeVariancePct,
  };
}

/**
 * Generates default official Reason & Justification bullet points based on current evaluation.
 */
export function buildDefaultJustifications(
  bidCase: BidCase,
  evaluation: EvaluationSummary
): string[] {
  const vendorCount = bidCase.vendors.length;
  const winnerNames =
    evaluation.awardEntries.length > 0
      ? evaluation.awardEntries.map((e) => e.vendorName).join(' & ')
      : '(Belum ditentukan)';

  const points: string[] = [
    `Quotation terdiri dari ${vendorCount} rekanan`,
  ];

  if (evaluation.awardEntries.length > 1) {
    points.push(
      `Pemenang Pengadaan ditetapkan kepada ${evaluation.awardEntries.length} rekanan (${winnerNames}) sesuai penawaran terbaik pada masing-masing item`
    );
  } else {
    const budgetNote = evaluation.exceedsOeBudget
      ? 'dengan catatan total penawaran melebihi OE dan memerlukan persetujuan tambahan'
      : 'sesuai dengan budget dan kebutuhan user';
    points.push(`Pemenang Pengadaan ialah ${winnerNames}, ${budgetNote}`);
  }

  points.push('Pengadaan sudah sesuai dengan permintaan user');

  if (evaluation.incompleteVendorIds.length > 0) {
    const incompleteNames = bidCase.vendors
      .filter((v) => evaluation.incompleteVendorIds.includes(v.id))
      .map((v) => v.name)
      .join(', ');
    points.push(`Catatan kelengkapan penawaran: ${incompleteNames} memiliki item NQ / belum lengkap`);
  }

  return points;
}

/**
 * Builds a deterministic, ready-to-send Award / PO Notification Email for a winning vendor.
 */
export function buildAwardEmailTemplate(
  bidCase: BidCase,
  evaluation: EvaluationSummary,
  vendor: Vendor,
  language: 'id' | 'en' = 'id'
): { subject: string; body: string } {
  const awardEntry = evaluation.awardEntries.find((e) => e.vendorId === vendor.id);
  const awardedItemIds = new Set(
    awardEntry ? awardEntry.itemIds : bidCase.items.map((i) => i.id)
  );
  const rowNumbers = getDisplayRowNumbers(bidCase.items);

  const itemLines = bidCase.items
    .map((item, idx) => {
      if (!awardedItemIds.has(item.id)) return null;
      const parsed = parseQuoteUnitPrice(item.quotes[vendor.id]?.unitPrice);
      const lineTotal = computeVendorLineTotal(item, vendor.id);
      if (parsed.kind !== 'number' || typeof lineTotal !== 'number') return null;
      const noLabel = rowNumbers[idx] ? `${rowNumbers[idx]}. ` : '   - ';
      return `${noLabel}${item.description} | Qty: ${item.qtyOrder} ${item.unit} | Unit Price: Rp ${formatIdr(parsed.value)} | Total: Rp ${formatIdr(lineTotal)}`;
    })
    .filter(Boolean)
    .join('\n');

  const net = awardEntry?.net ?? evaluation.vendorTotals[vendor.id]?.net ?? 0;
  const ppn = awardEntry?.ppn ?? evaluation.vendorTotals[vendor.id]?.ppn ?? 0;
  const total = awardEntry?.total ?? evaluation.vendorTotals[vendor.id]?.total ?? 0;
  const delivery = vendor.terms.deliveryDate || 'Sesuai kesepakatan / As agreed';
  const payment = vendor.terms.termOfPayment || '30 working days after receive goods and invoice';
  const greetingName = vendor.contactPerson || `Tim Sales ${vendor.name}`;

  if (language === 'en') {
    return {
      subject: `Purchase Order Award Notification - ${bidCase.prNumber} - ${bidCase.subject}`,
      body: `Dear ${greetingName} (${vendor.name}),

We are pleased to inform you that your final negotiated quotation has been selected for the following procurement:

PR Number     : ${bidCase.prNumber}
Subject       : ${bidCase.subject}

Awarded Items & Final Negotiated Prices:
${itemLines || '(No awarded line items)'}

Commercial & Financial Summary:
- NET Subtotal        : IDR ${formatIdr(net)}
- PPN ${bidCase.taxRatePercent}%            : IDR ${formatIdr(ppn)}
- GRAND TOTAL         : IDR ${formatIdr(total)}
- Delivery Lead Time  : ${delivery}
- Term of Payment     : ${payment}
${vendor.terms.warranty ? `- Warranty            : ${vendor.terms.warranty}\n` : ''}${vendor.terms.transportationCosts ? `- Transportation      : ${vendor.terms.transportationCosts}\n` : ''}
Please confirm acceptance of this award and proceed with order preparation. The official signed Purchase Order (PO) document will follow shortly.

Best regards,
Supply Chain Management Team`,
    };
  }

  return {
    subject: `Pemberitahuan Pemenang Pengadaan / Award PO - ${bidCase.prNumber} - ${bidCase.subject}`,
    body: `Yth. ${greetingName} (${vendor.name}),

Dengan hormat,
Berdasarkan hasil evaluasi penawaran dan negosiasi akhir, kami informasikan bahwa perusahaan Bapak/Ibu ditetapkan sebagai pemenang pengadaan untuk kebutuhan berikut:

No. PR        : ${bidCase.prNumber}
Subject       : ${bidCase.subject}

Rincian Item & Harga Final Negosiasi:
${itemLines || '(Belum ada item terpilih)'}

Ringkasan Komersial & Nilai Pengadaan:
- NET                 : Rp ${formatIdr(net)}
- PPN ${bidCase.taxRatePercent}%            : Rp ${formatIdr(ppn)}
- GRAND TOTAL         : Rp ${formatIdr(total)}
- Delivery Date       : ${delivery}
- Term of Payment     : ${payment}
${vendor.terms.warranty ? `- Warranty            : ${vendor.terms.warranty}\n` : ''}${vendor.terms.transportationCosts ? `- Transportation      : ${vendor.terms.transportationCosts}\n` : ''}
Mohon konfirmasi penerimaan dan kesiapan pengiriman sesuai jadwal di atas. Dokumen resmi Purchase Order (PO) akan segera kami kirimkan.

Terima kasih atas kerja samanya.

Hormat kami,
Tim Supply Chain Management`,
  };
}

/**
 * Builds a polite Regret Email template for non-winning bidders.
 */
export function buildRegretEmailTemplate(
  bidCase: BidCase,
  vendor: Vendor,
  language: 'id' | 'en' = 'id'
): { subject: string; body: string } {
  const greetingName = vendor.contactPerson || `Tim Sales ${vendor.name}`;

  if (language === 'en') {
    return {
      subject: `Procurement Outcome Notification - ${bidCase.prNumber} - ${bidCase.subject}`,
      body: `Dear ${greetingName} (${vendor.name}),

Thank you for submitting your quotation and participating in our bidding process for:

PR Number : ${bidCase.prNumber}
Subject   : ${bidCase.subject}

After a thorough commercial and technical evaluation, we regret to inform you that your proposal was not selected on this occasion.

We sincerely appreciate the time and effort invested by your team and look forward to inviting ${vendor.name} to future procurement opportunities.

Best regards,
Supply Chain Management Team`,
    };
  }

  return {
    subject: `Informasi Hasil Pengadaan - ${bidCase.prNumber} - ${bidCase.subject}`,
    body: `Yth. ${greetingName} (${vendor.name}),

Dengan hormat,
Kami mengucapkan terima kasih atas partisipasi dan penawaran harga yang telah Bapak/Ibu sampaikan untuk pengadaan berikut:

No. PR    : ${bidCase.prNumber}
Subject   : ${bidCase.subject}

Setelah dilakukan evaluasi teknis dan komersial secara menyeluruh, dengan berat hati kami informasikan bahwa penawaran dari ${vendor.name} belum dapat kami pilih pada kesempatan pengadaan kali ini.

Kami sangat menghargai dukungan serta kerja sama tim Bapak/Ibu, dan berharap dapat kembali mengundang ${vendor.name} pada proses pengadaan kami selanjutnya.

Hormat kami,
Tim Supply Chain Management`,
  };
}

export interface SimpleDateParts {
  year: number;
  /** 0-indexed month (0 = January, 11 = December) */
  month: number;
  day: number;
}

const ENGLISH_MONTH_NAMES = [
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
];

const INDONESIAN_MONTH_MAP: Record<string, number> = {
  januari: 0,
  februari: 1,
  maret: 2,
  april: 3,
  mei: 4,
  juni: 5,
  juli: 6,
  agustus: 7,
  september: 8,
  oktober: 9,
  november: 10,
  desember: 11,
};

/**
 * Formats { year, month (0-indexed), day } into the official sheet date format (e.g. "December 7, 2026").
 */
export function formatDatePartsToDisplay(year: number, month: number, day: number): string {
  const monthName = ENGLISH_MONTH_NAMES[month];
  if (!monthName || day < 1 || day > 31) return '';
  return `${monthName} ${day}, ${year}`;
}

/**
 * Parses common display or numeric date strings ("December 7, 2026", "2026-10-01", "08/10/2026",
 * "7 Juli 2025") into local calendar parts without UTC timezone shifting.
 */
export function parseDisplayDateToParts(raw: string): SimpleDateParts | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // ISO format: YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const check = new Date(year, month, day);
    if (check.getFullYear() === year && check.getMonth() === month && check.getDate() === day) {
      return { year, month, day };
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const year = Number(dmyMatch[3]);
    const check = new Date(year, month, day);
    if (check.getFullYear() === year && check.getMonth() === month && check.getDate() === day) {
      return { year, month, day };
    }
    return null;
  }

  // "7 Juli 2025" or "7 December 2026"
  const dMonthY = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/);
  if (dMonthY) {
    const day = Number(dMonthY[1]);
    const monthWord = dMonthY[2].toLowerCase();
    const year = Number(dMonthY[3]);
    const enIdx = ENGLISH_MONTH_NAMES.findIndex(
      (m) => m.toLowerCase() === monthWord || m.toLowerCase().startsWith(monthWord.slice(0, 3))
    );
    const month = enIdx >= 0 ? enIdx : (INDONESIAN_MONTH_MAP[monthWord] ?? -1);
    if (month >= 0) {
      const check = new Date(year, month, day);
      if (check.getFullYear() === year && check.getMonth() === month && check.getDate() === day) {
        return { year, month, day };
      }
    }
  }

  // "December 7, 2026" or "Oct 1, 2026"
  const monthDY = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (monthDY) {
    const monthWord = monthDY[1].toLowerCase();
    const day = Number(monthDY[2]);
    const year = Number(monthDY[3]);
    const enIdx = ENGLISH_MONTH_NAMES.findIndex(
      (m) => m.toLowerCase() === monthWord || m.toLowerCase().startsWith(monthWord.slice(0, 3))
    );
    const month = enIdx >= 0 ? enIdx : (INDONESIAN_MONTH_MAP[monthWord] ?? -1);
    if (month >= 0) {
      const check = new Date(year, month, day);
      if (check.getFullYear() === year && check.getMonth() === month && check.getDate() === day) {
        return { year, month, day };
      }
    }
  }

  return null;
}

