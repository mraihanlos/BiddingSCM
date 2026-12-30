import type {
  AwardBreakdownEntry,
  BidCase,
  DiscountParseKind,
  EvaluationSummary,
  FixedDiscountRule,
  LineItem,
  TermParseStatus,
  Vendor,
  VendorCommercialTerms,
  VendorComputedTotals,
} from '../types/bid';

export type ParsedQuotePrice =
  | { kind: 'nq'; value: null }
  | { kind: 'empty'; value: null }
  | { kind: 'number'; value: number }
  | { kind: 'invalid'; value: null; raw: string };

export interface ParsedTransportTerm {
  status: TermParseStatus;
  /** 0 for none/free, positive integer for parsed, null for unclear */
  amount: number | null;
  reason?: string;
}

export interface DiscountEvalContext {
  subtotal: number;
  rule?: FixedDiscountRule;
  isFullAward?: boolean;
  fullQuotedSubtotal?: number;
}

export interface ParsedDiscountTerm {
  status: TermParseStatus;
  kind: DiscountParseKind;
  /** Effective IDR discount amount, or null when unclear */
  amount: number | null;
  /** Raw parsed fixed IDR amount prior to condition evaluation */
  rawFixedAmount: number | null;
  percent: number | null;
  applied: boolean;
  reason?: string;
}

/**
 * Parses a vendor unit price input cell.
 * Distinguishes blank/empty, NQ, valid numeric currency, and unreadable/invalid text
 * (never silently converting unreadable input into 0 or empty).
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
  if (num === null) return { kind: 'invalid', value: null, raw: trimmed };
  return { kind: 'number', value: num };
}

/**
 * Parses a core numeric token (without currency prefix or shorthand multiplier)
 * supporting Indonesian and international thousand/decimal formats:
 * - "125.000" / "1.250.000" / "125.000,50"
 * - "125,000" / "1,250,000.50"
 * - "125000,50" / "1250,5" / "0,75" (decimal comma)
 * - "125000.50" / "1250.5" (decimal dot)
 */
function parseCoreNumberToken(token: string): number | null {
  const cleaned = token.replace(/\s+/g, '').replace(/(?:,-|\.-)$/, '');
  if (!cleaned) return null;

  // Reject negative signs or stray characters
  if (!/^[\d.,]+$/.test(cleaned)) return null;

  // 1. Dot-grouped thousands with optional decimal comma: 125.000 or 1.250.000,50
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    const val = Number(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // 2. Comma-grouped thousands with optional decimal dot: 125,000 or 1,250,000.50
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    const val = Number(cleaned.replace(/,/g, ''));
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // 3. Single comma used as decimal separator (e.g. "125000,50", "1250,5", "0,75")
  if (/^\d+,\d+$/.test(cleaned)) {
    const val = Number(cleaned.replace(',', '.'));
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // 4. Plain integer or dot-decimal (e.g. "125000", "1250.5", "125000.50")
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    const val = Number(cleaned);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  return null;
}

/**
 * Parses Indonesian/international numeric currency text into a JS number,
 * including shorthand suffixes ("500rb", "1,5jt", "250k").
 * Returns null if the text is unreadable.
 */
export function parseNumericCurrency(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withoutPrefix = trimmed
    .replace(/^(?:rp\.?|idr)\s*/i, '')
    .replace(/\s*(?:idr|rupiah)$/i, '')
    .replace(/(?:,-|\.-)$/, '')
    .trim();

  if (!withoutPrefix) return null;

  // Handle Indonesian/international shorthand multipliers: 500rb, 500 ribu, 1,5jt, 1.5 juta, 250k
  const suffixMatch = withoutPrefix.match(/^([\d.,]+)\s*(rb|ribu|jt|juta|k)$/i);
  if (suffixMatch) {
    const base = parseCoreNumberToken(suffixMatch[1]);
    if (base === null) return null;
    const unit = suffixMatch[2].toLowerCase();
    const multiplier = unit === 'jt' || unit === 'juta' ? 1_000_000 : 1_000;
    const val = base * multiplier;
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  return parseCoreNumberToken(withoutPrefix);
}

/**
 * Extracts an explicit monetary amount from annotated commercial term strings such as:
 * - "500rb"
 * - "Rp 500.000 (include asuransi)"
 * - "IDR 1.250.000 + bongkar"
 * - "500.000 (include packing)"
 */
function extractCurrencyAmountFromText(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Direct full-string currency parse
  const direct = parseNumericCurrency(trimmed);
  if (direct !== null) return direct;

  // 2. Explicit currency prefix inside annotated text: "Rp 500.000 (include asuransi)", "IDR 500rb"
  const prefixedMatch = trimmed.match(
    /(?:rp\.?|idr)\s*([\d.,]+(?:\s*(?:rb|ribu|jt|juta|k)\b)?)(?:,-|\.-)?/i
  );
  if (prefixedMatch) {
    const parsed = parseNumericCurrency(prefixedMatch[1]);
    if (parsed !== null) return parsed;
  }

  // 3. Shorthand amount inside text: "ongkir 500rb (include asuransi)", "potongan 1,5jt"
  const shorthandMatch = trimmed.match(/\b(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k))\b/i);
  if (shorthandMatch) {
    const parsed = parseNumericCurrency(shorthandMatch[1]);
    if (parsed !== null) return parsed;
  }

  // 4. Leading numeric value followed by parenthetical/separator notes: "500.000 (include asuransi)"
  const leadingMatch = trimmed.match(
    /^([\d.,]+)(?:,-|\.-)?\s*(?:\(|\/|\+|per\b|include|termasuk|sudah|exclude|belum|estimasi|est\.?|ongkir|biaya|potongan|cashback)/i
  );
  if (leadingMatch) {
    const parsed = parseCoreNumberToken(leadingMatch[1]);
    if (parsed !== null) return parsed;
  }

  return null;
}

const ZERO_COST_TRANSPORT_PATTERN =
  /^(?:free|gratis|included?|termasuk|sudah\s+termasuk|free\s+delivery.*|free\s+ongkir.*|gratis\s+ongkir.*|franco\b.*|ddp\b.*|cif\b.*|delivered\b.*|include\s+(?:ongkir|delivery|pengiriman|kirim|transport|freight|asuransi).*|termasuk\s+(?:ongkir|pengiriman|kirim|transport|asuransi).*|ditanggung\s+(?:vendor|supplier|penjual).*)$/i;

/**
 * Structured parser for vendor transportation/shipping terms.
 * Extracts explicit monetary amounts BEFORE checking free/included keywords
 * (so "Rp 500.000 (include asuransi)" parses as 500000 instead of 0),
 * and flags ambiguous terms such as "Loco Bekasi" as 'unclear' instead of silently returning 0.
 */
export function parseTransportTerm(raw: string | undefined): ParsedTransportTerm {
  if (!raw) return { status: 'none', amount: 0 };
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || /^(?:none|no|nil|n\/a|tidak\s+ada)$/i.test(trimmed)) {
    return { status: 'none', amount: 0 };
  }

  // Always check explicit monetary amount first
  const extracted = extractCurrencyAmountFromText(trimmed);
  if (extracted !== null) {
    if (extracted === 0) return { status: 'free', amount: 0 };
    return { status: 'parsed', amount: Math.round(extracted) };
  }

  // Only treat as zero-cost when unambiguously free/included with no cost attached
  if (ZERO_COST_TRANSPORT_PATTERN.test(trimmed)) {
    return { status: 'free', amount: 0 };
  }

  return {
    status: 'unclear',
    amount: null,
    reason: `Unclear shipping term ("${trimmed}")`,
  };
}

/**
 * Structured parser for vendor discount terms supporting percentages, shorthand/annotated IDR amounts,
 * per-vendor fixed-discount conditions, and unclear-term flagging.
 */
export function parseDiscountTerm(
  raw: string | undefined,
  context: DiscountEvalContext
): ParsedDiscountTerm {
  const { subtotal, rule, isFullAward = true, fullQuotedSubtotal } = context;
  if (!raw) {
    return {
      status: 'none',
      kind: 'none',
      amount: 0,
      rawFixedAmount: null,
      percent: null,
      applied: false,
    };
  }

  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === '-' ||
    /^(?:none|no|nil|n\/a|tidak\s+ada|0|0%|-)$/i.test(trimmed)
  ) {
    return {
      status: 'none',
      kind: 'none',
      amount: 0,
      rawFixedAmount: null,
      percent: null,
      applied: false,
    };
  }

  // 1. Percentage discount: "5%", "2,5%", "disc 2.5% (promo)"
  const pctMatch = trimmed.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (pctMatch) {
    const pct = Number(pctMatch[1].replace(',', '.'));
    if (Number.isFinite(pct) && pct === 0) {
      return {
        status: 'none',
        kind: 'none',
        amount: 0,
        rawFixedAmount: null,
        percent: 0,
        applied: false,
      };
    }
    if (Number.isFinite(pct) && pct > 0 && pct <= 100) {
      const amount = subtotal > 0 ? Math.min(subtotal, Math.round((subtotal * pct) / 100)) : 0;
      return {
        status: 'parsed',
        kind: 'percent',
        amount,
        rawFixedAmount: null,
        percent: pct,
        applied: amount > 0,
      };
    }
    return {
      status: 'unclear',
      kind: 'unclear',
      amount: null,
      rawFixedAmount: null,
      percent: null,
      applied: false,
      reason: `Invalid discount percentage ("${trimmed}")`,
    };
  }

  // 2. Fixed IDR discount (supports "500rb", "Rp 500.000 (potongan awal)", "Rp 75,000")
  const extracted = extractCurrencyAmountFromText(trimmed);
  if (extracted !== null) {
    const rawFixed = Math.round(extracted);
    if (rawFixed === 0) {
      return {
        status: 'none',
        kind: 'none',
        amount: 0,
        rawFixedAmount: 0,
        percent: null,
        applied: false,
      };
    }

    const condition = rule?.condition ?? 'always';
    let effective = 0;
    let applied = false;

    if (subtotal > 0) {
      if (condition === 'always') {
        effective = Math.min(subtotal, rawFixed);
        applied = effective > 0;
      } else if (condition === 'full_award_only') {
        if (isFullAward) {
          effective = Math.min(subtotal, rawFixed);
          applied = effective > 0;
        }
      } else if (condition === 'min_subtotal') {
        const minReq =
          rule?.minSubtotalIdr !== undefined && Number.isFinite(rule.minSubtotalIdr)
            ? rule.minSubtotalIdr
            : 0;
        if (subtotal >= minReq) {
          effective = Math.min(subtotal, rawFixed);
          applied = effective > 0;
        }
      } else if (condition === 'prorated') {
        if (fullQuotedSubtotal && fullQuotedSubtotal > 0) {
          const share = Math.min(1, subtotal / fullQuotedSubtotal);
          effective = Math.min(subtotal, Math.round(rawFixed * share));
          applied = effective > 0;
        } else {
          effective = Math.min(subtotal, rawFixed);
          applied = effective > 0;
        }
      }
    }

    return {
      status: 'parsed',
      kind: 'fixed',
      amount: effective,
      rawFixedAmount: rawFixed,
      percent: null,
      applied,
    };
  }

  return {
    status: 'unclear',
    kind: 'unclear',
    amount: null,
    rawFixedAmount: null,
    percent: null,
    applied: false,
    reason: `Unclear discount term ("${trimmed}")`,
  };
}

/**
 * Computes effective discount amount in IDR (convenience wrapper over parseDiscountTerm).
 */
export function parseDiscountAmount(
  raw: string | undefined,
  subtotal: number,
  rule?: FixedDiscountRule,
  opts?: { isFullAward?: boolean; fullQuotedSubtotal?: number }
): number {
  const parsed = parseDiscountTerm(raw, {
    subtotal,
    rule,
    isFullAward: opts?.isFullAward,
    fullQuotedSubtotal: opts?.fullQuotedSubtotal,
  });
  return parsed.amount ?? 0;
}

/**
 * Parses numeric transportation cost in IDR if unambiguously known (convenience wrapper over parseTransportTerm).
 */
export function parseTransportCost(raw: string | undefined): number {
  const parsed = parseTransportTerm(raw);
  return parsed.amount ?? 0;
}

export function formatIdr(value: number | null | undefined, showDashForZero = true): string {
  if (value == null || !Number.isFinite(value)) return '-';
  if (showDashForZero && Math.round(value) === 0) return '-';
  return Math.round(value).toLocaleString('en-US');
}

/**
 * Formats unit prices while preserving fractional decimals (e.g. 125000.5 -> "125,000.5").
 */
export function formatUnitPrice(value: number | null | undefined, showDashForZero = true): string {
  if (value == null || !Number.isFinite(value)) return '-';
  if (showDashForZero && value === 0) return '-';
  const hasFraction = Math.abs(value - Math.round(value)) > 1e-9;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: hasFraction ? 4 : 0,
  });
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
 * Returns 'NQ' if the vendor marked NQ, 'INVALID' if unreadable, null if blank, or numeric Qty * UnitPrice.
 */
export function computeVendorLineTotal(
  item: LineItem,
  vendorId: string,
  useInitial = false
): number | 'NQ' | 'INVALID' | null {
  const cell = item.quotes[vendorId];
  const raw = useInitial ? (cell?.initialUnitPrice ?? cell?.unitPrice) : cell?.unitPrice;
  const parsed = parseQuoteUnitPrice(raw);
  if (parsed.kind === 'nq') return 'NQ';
  if (parsed.kind === 'invalid') return 'INVALID';
  if (parsed.kind === 'empty') return null;
  const qty = Number.isFinite(item.qtyOrder) ? item.qtyOrder : 0;
  return Math.round(qty * parsed.value);
}

/**
 * Evaluates a vendor's landed NET cost for a given subset of awarded items,
 * respecting both percentage/fixed discounts (with per-vendor fixedDiscountRule) and shipping cost.
 */
function computeVendorLandedNetForSubset(
  vendor: Vendor,
  awardedSubtotal: number,
  awardedItemCount: number,
  totalPrItemsCount: number,
  fullQuotedSubtotal: number
): {
  discountAmount: number;
  transportAmount: number;
  net: number;
  fixedDiscountApplied: boolean;
} {
  if (awardedItemCount === 0 || awardedSubtotal <= 0) {
    return { discountAmount: 0, transportAmount: 0, net: 0, fixedDiscountApplied: false };
  }
  const isFullAward = totalPrItemsCount > 0 && awardedItemCount === totalPrItemsCount;
  const disc = parseDiscountTerm(vendor.terms.discount, {
    subtotal: awardedSubtotal,
    rule: vendor.fixedDiscountRule,
    isFullAward,
    fullQuotedSubtotal,
  });
  const transport = parseTransportTerm(vendor.terms.transportationCosts);
  const discountAmount = disc.amount ?? 0;
  const transportAmount = transport.amount ?? 0;
  const net = Math.max(0, awardedSubtotal - discountAmount) + transportAmount;
  return {
    discountAmount,
    transportAmount,
    net,
    fixedDiscountApplied: disc.kind === 'fixed' && disc.applied,
  };
}

/**
 * Auto-pick solver that selects the vendor assignment minimizing total landed NET cost
 * across all quotable items, factoring in per-vendor shipping costs, percentage discounts,
 * and configurable fixed-discount conditions.
 */
export function computeOptimalLandedSplitAward(bidCase: BidCase): {
  assignments: Record<string, string>;
  totalLandedNet: number;
} {
  const items = bidCase.items;
  const vendors = bidCase.vendors;
  if (items.length === 0 || vendors.length === 0) {
    return { assignments: {}, totalLandedNet: 0 };
  }

  // Precompute per-vendor full quoted subtotal (used for prorated fixed discounts)
  const fullQuotedSubtotalByVendor: Record<string, number> = {};
  for (const v of vendors) {
    let sum = 0;
    for (const it of items) {
      const lt = computeVendorLineTotal(it, v.id, false);
      if (typeof lt === 'number' && lt > 0) sum += lt;
    }
    fullQuotedSubtotalByVendor[v.id] = sum;
  }

  // Eligible vendor candidates per item (valid positive numeric price)
  const candidatesByItem: Array<{
    itemId: string;
    options: Array<{ vendorId: string; lineTotal: number }>;
  }> = items.map((it) => {
    const options: Array<{ vendorId: string; lineTotal: number }> = [];
    for (const v of vendors) {
      const parsed = parseQuoteUnitPrice(it.quotes[v.id]?.unitPrice);
      const lineTotal = computeVendorLineTotal(it, v.id, false);
      if (parsed.kind === 'number' && parsed.value > 0 && typeof lineTotal === 'number') {
        options.push({ vendorId: v.id, lineTotal });
      }
    }
    return { itemId: it.id, options };
  });

  const quotableItems = candidatesByItem.filter((c) => c.options.length > 0);
  if (quotableItems.length === 0) {
    return { assignments: {}, totalLandedNet: 0 };
  }

  const vendorById = new Map(vendors.map((v) => [v.id, v]));

  const evaluateAssignment = (
    chosen: Record<string, string>
  ): { totalNet: number; distinctVendors: number } => {
    const subtotals = new Map<string, { subtotal: number; count: number }>();
    for (const entry of quotableItems) {
      const vId = chosen[entry.itemId];
      if (!vId) continue;
      const opt = entry.options.find((o) => o.vendorId === vId);
      if (!opt) continue;
      const prev = subtotals.get(vId) || { subtotal: 0, count: 0 };
      prev.subtotal += opt.lineTotal;
      prev.count += 1;
      subtotals.set(vId, prev);
    }

    let totalNet = 0;
    for (const [vId, stats] of subtotals.entries()) {
      const vendor = vendorById.get(vId);
      if (!vendor) continue;
      const res = computeVendorLandedNetForSubset(
        vendor,
        stats.subtotal,
        stats.count,
        items.length,
        fullQuotedSubtotalByVendor[vId] || 0
      );
      totalNet += res.net;
    }
    return { totalNet, distinctVendors: subtotals.size };
  };

  // Check total combination count for exact search
  let comboCount = 1;
  for (const q of quotableItems) {
    comboCount *= q.options.length;
    if (comboCount > 25000) break;
  }

  let bestAssignments: Record<string, string> = {};
  let bestNet = Infinity;
  let bestVendorCount = Infinity;

  const tryCandidate = (candidate: Record<string, string>) => {
    const { totalNet, distinctVendors } = evaluateAssignment(candidate);
    if (
      totalNet < bestNet ||
      (totalNet === bestNet && distinctVendors < bestVendorCount)
    ) {
      bestNet = totalNet;
      bestVendorCount = distinctVendors;
      bestAssignments = { ...candidate };
    }
  };

  if (comboCount <= 25000) {
    // Exact global optimum across all vendor combinations
    const current: Record<string, string> = {};
    const dfs = (idx: number) => {
      if (idx === quotableItems.length) {
        tryCandidate(current);
        return;
      }
      const q = quotableItems[idx];
      for (const opt of q.options) {
        current[q.itemId] = opt.vendorId;
        dfs(idx + 1);
      }
    };
    dfs(0);
  } else {
    // Large-sheet fallback: test every complete single vendor + raw lowest-item seed + coordinate descent
    for (const v of vendors) {
      const coversAllQuotable = quotableItems.every((q) =>
        q.options.some((o) => o.vendorId === v.id)
      );
      if (coversAllQuotable) {
        const single: Record<string, string> = {};
        for (const q of quotableItems) single[q.itemId] = v.id;
        tryCandidate(single);
      }
    }

    // Seed with cheapest marginal line-item choice (accounting for % discount)
    const greedy: Record<string, string> = {};
    for (const q of quotableItems) {
      let bestOpt = q.options[0];
      let bestCost = Infinity;
      for (const opt of q.options) {
        const vendor = vendorById.get(opt.vendorId);
        const disc = vendor
          ? parseDiscountTerm(vendor.terms.discount, { subtotal: opt.lineTotal })
          : null;
        const eff =
          disc?.kind === 'percent' && disc.percent
            ? opt.lineTotal * (1 - disc.percent / 100)
            : opt.lineTotal;
        if (eff < bestCost) {
          bestCost = eff;
          bestOpt = opt;
        }
      }
      greedy[q.itemId] = bestOpt.vendorId;
    }
    tryCandidate(greedy);

    // Coordinate-descent refinement from best found solution
    let improved = true;
    while (improved) {
      improved = false;
      for (const q of quotableItems) {
        const originalV = bestAssignments[q.itemId];
        for (const opt of q.options) {
          if (opt.vendorId === originalV) continue;
          const trial = { ...bestAssignments, [q.itemId]: opt.vendorId };
          const { totalNet, distinctVendors } = evaluateAssignment(trial);
          if (
            totalNet < bestNet ||
            (totalNet === bestNet && distinctVendors < bestVendorCount)
          ) {
            bestNet = totalNet;
            bestVendorCount = distinctVendors;
            bestAssignments = trial;
            improved = true;
          }
        }
      }
    }
  }

  return {
    assignments: bestAssignments,
    totalLandedNet: Number.isFinite(bestNet) ? bestNet : 0,
  };
}

/**
 * Applies AI-parsed quotation prices & commercial terms to a vendor column
 * while ALWAYS preserving existing original/initial bid prices for variance tracking.
 */
export function applyParsedQuotationToCase(
  bidCase: BidCase,
  vendorId: string,
  parsed: {
    vendorName?: string;
    itemQuotes: Array<{ itemId: string; unitPrice: string }>;
    terms: Partial<VendorCommercialTerms>;
  }
): BidCase {
  const quoteMap = new Map(parsed.itemQuotes.map((q) => [q.itemId, q.unitPrice]));

  return {
    ...bidCase,
    vendors: bidCase.vendors.map((v) => {
      if (v.id !== vendorId) return v;
      return {
        ...v,
        name: parsed.vendorName?.trim() ? parsed.vendorName.trim() : v.name,
        terms: {
          note: parsed.terms.note || v.terms.note,
          deliveryDate: parsed.terms.deliveryDate || v.terms.deliveryDate,
          termOfPayment: parsed.terms.termOfPayment || v.terms.termOfPayment,
          discount: parsed.terms.discount || v.terms.discount,
          warranty: parsed.terms.warranty || v.terms.warranty,
          validityOffers: parsed.terms.validityOffers || v.terms.validityOffers,
          transportationCosts: parsed.terms.transportationCosts || v.terms.transportationCosts,
        },
      };
    }),
    items: bidCase.items.map((it) => {
      const extracted = quoteMap.get(it.id);
      if (extracted === undefined) return it;
      const existing = it.quotes[vendorId];
      const existingInitial = existing?.initialUnitPrice?.trim();
      const existingCurrent = existing?.unitPrice?.trim();
      const preservedInitial =
        existingInitial
          ? existing!.initialUnitPrice!
          : existingCurrent
            ? existing!.unitPrice
            : extracted;

      return {
        ...it,
        quotes: {
          ...it.quotes,
          [vendorId]: {
            ...existing,
            unitPrice: extracted,
            initialUnitPrice: preservedInitial,
          },
        },
      };
    }),
  };
}

/**
 * Computes human-readable warning reasons before selecting an incomplete vendor
 * or a vendor with unreadable prices / unclear shipping or discount terms.
 */
export function getVendorSelectionWarnings(
  bidCase: BidCase,
  evaluation: EvaluationSummary,
  vendorId: string
): { needsWarning: boolean; reasons: string[] } {
  const vendor = bidCase.vendors.find((v) => v.id === vendorId);
  const vt = evaluation.vendorTotals[vendorId];
  if (!vendor || !vt) return { needsWarning: false, reasons: [] };

  const reasons: string[] = [];
  if (vt.nqCount > 0) {
    reasons.push(`${vt.nqCount} item${vt.nqCount === 1 ? '' : 's'} marked NQ (No Quote)`);
  }
  if (vt.missingCount > 0) {
    reasons.push(`${vt.missingCount} item${vt.missingCount === 1 ? '' : 's'} missing a unit price`);
  }
  if (vt.invalidPriceCount > 0) {
    reasons.push(
      `${vt.invalidPriceCount} item${vt.invalidPriceCount === 1 ? '' : 's'} with unreadable price text`
    );
  }
  if (vt.discountParseStatus === 'unclear') {
    reasons.push(`Unclear discount term ("${vendor.terms.discount.trim()}")`);
  }
  if (vt.transportParseStatus === 'unclear') {
    reasons.push(`Unclear shipping cost ("${vendor.terms.transportationCosts.trim()}")`);
  }

  return { needsWarning: reasons.length > 0, reasons };
}

/**
 * Full real-time evaluation engine for a BidCase.
 */
export function computeEvaluation(bidCase: BidCase): EvaluationSummary {
  const taxRate = Number.isFinite(bidCase.taxRatePercent) ? bidCase.taxRatePercent : 11;

  // 1. OE Grand Totals (all PR items)
  let oeGrandTotalRp = 0;
  const oeLineTotalByItem: Record<string, number> = {};
  for (const item of bidCase.items) {
    const qty = Number.isFinite(item.qtyOrder) ? item.qtyOrder : 0;
    const oeUnit = Number.isFinite(item.oeUnitPrice) ? item.oeUnitPrice : 0;
    const lineOe = Math.round(qty * oeUnit);
    oeLineTotalByItem[item.id] = lineOe;
    oeGrandTotalRp += lineOe;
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

  // 3. Per-vendor totals, completeness, term diagnostics, and variances
  const vendorTotals: Record<string, VendorComputedTotals> = {};
  const incompleteVendorIds: string[] = [];
  const unclearTermsVendorIds: string[] = [];

  for (const vendor of bidCase.vendors) {
    let subtotalItems = 0;
    let initialSubtotalItems = 0;
    let nqCount = 0;
    let missingCount = 0;
    let invalidPriceCount = 0;

    for (const item of bidCase.items) {
      const lineTotal = computeVendorLineTotal(item, vendor.id, false);
      if (lineTotal === 'NQ') {
        nqCount += 1;
      } else if (lineTotal === 'INVALID') {
        invalidPriceCount += 1;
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

    const isComplete =
      bidCase.items.length > 0 && nqCount === 0 && missingCount === 0 && invalidPriceCount === 0;
    if (!isComplete) {
      incompleteVendorIds.push(vendor.id);
    }

    const discParsed = parseDiscountTerm(vendor.terms.discount, {
      subtotal: subtotalItems,
      rule: vendor.fixedDiscountRule,
      isFullAward: isComplete,
      fullQuotedSubtotal: subtotalItems,
    });
    const transportParsed = parseTransportTerm(vendor.terms.transportationCosts);

    const hasUnclearTerms =
      discParsed.status === 'unclear' || transportParsed.status === 'unclear';
    if (hasUnclearTerms) {
      unclearTermsVendorIds.push(vendor.id);
    }

    const discountAmount = discParsed.amount ?? 0;
    const transportAmount = transportParsed.amount ?? 0;
    const net = Math.max(0, subtotalItems - discountAmount) + transportAmount;
    const ppn = Math.round(net * (taxRate / 100));
    const total = net + ppn;

    const initDiscount = parseDiscountAmount(vendor.terms.discount, initialSubtotalItems, vendor.fixedDiscountRule, {
      isFullAward: isComplete,
      fullQuotedSubtotal: initialSubtotalItems,
    });
    const initNet = Math.max(0, initialSubtotalItems - initDiscount) + transportAmount;
    const initialTotal = initNet + Math.round(initNet * (taxRate / 100));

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
      invalidPriceCount,
      isComplete,
      discountParseStatus: discParsed.status,
      discountKind: discParsed.kind,
      fixedDiscountRawAmount: discParsed.rawFixedAmount,
      fixedDiscountApplied: discParsed.kind === 'fixed' && discParsed.applied,
      transportParseStatus: transportParsed.status,
      hasUnclearTerms,
      savingsVsOePct,
      savingsVsInitialPct,
    };
  }

  // 4. Identify lowest complete & lowest overall vendor (using landed totals with shipping & discounts)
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
      const awardedIds = bidCase.items
        .filter((it) => typeof computeVendorLineTotal(it, winner.id) === 'number')
        .map((it) => it.id);
      if (awardedIds.length > 0) {
        awardEntries.push({
          vendorId: winner.id,
          vendorName: winner.name,
          itemIds: awardedIds,
          subtotal: vt.subtotalItems,
          discountAmount: vt.discountAmount,
          transportAmount: vt.transportAmount,
          fixedDiscountApplied: vt.fixedDiscountApplied,
          net: vt.net,
          ppn: vt.ppn,
          total: vt.total,
        });
      }
    }
  } else {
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
      const fullQuotedSubtotal = vendorTotals[vendor.id]?.subtotalItems ?? entry.subtotal;
      const landed = computeVendorLandedNetForSubset(
        vendor,
        entry.subtotal,
        entry.itemIds.length,
        bidCase.items.length,
        fullQuotedSubtotal
      );
      const ppn = Math.round(landed.net * (taxRate / 100));
      awardEntries.push({
        vendorId: vendor.id,
        vendorName: vendor.name,
        itemIds: entry.itemIds,
        subtotal: entry.subtotal,
        discountAmount: landed.discountAmount,
        transportAmount: landed.transportAmount,
        fixedDiscountApplied: landed.fixedDiscountApplied,
        net: landed.net,
        ppn,
        total: landed.net + ppn,
      });
    }
  }

  // 6. Compare OE strictly against awarded items & identify unawarded items
  const awardedItemIdSet = new Set(awardEntries.flatMap((e) => e.itemIds));
  const awardedItemIds = bidCase.items
    .filter((it) => awardedItemIdSet.has(it.id))
    .map((it) => it.id);
  const unawardedItemIds = bidCase.items
    .filter((it) => !awardedItemIdSet.has(it.id))
    .map((it) => it.id);

  const awardedOeNetRp = awardedItemIds.reduce(
    (sum, id) => sum + (oeLineTotalByItem[id] ?? 0),
    0
  );

  const awardedNetTotal = awardEntries.reduce((sum, e) => sum + e.net, 0);
  const awardedGrandTotalInclPpn = awardEntries.reduce((sum, e) => sum + e.total, 0);

  const hasAwardedScope = awardedItemIds.length > 0 && awardedOeNetRp > 0;
  const exceedsOeBudget = hasAwardedScope && awardedNetTotal > awardedOeNetRp;
  const oeVarianceRp = hasAwardedScope ? awardedOeNetRp - awardedNetTotal : 0;
  const oeVariancePct =
    hasAwardedScope && awardedNetTotal > 0
      ? ((awardedOeNetRp - awardedNetTotal) / awardedOeNetRp) * 100
      : null;

  return {
    oeGrandTotalRp,
    oeGrandTotalUsd,
    oeGrandTotalEur,
    oeGrandTotalInclPpn,
    awardedOeNetRp,
    awardedItemIds,
    unawardedItemIds,
    vendorTotals,
    lowestCompleteVendorId,
    lowestOverallVendorId,
    lowestUnitPriceByItem,
    incompleteVendorIds,
    unclearTermsVendorIds,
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

  if (evaluation.unawardedItemIds.length > 0) {
    points.push(
      `Catatan cakupan item: ${evaluation.unawardedItemIds.length} dari ${bidCase.items.length} item belum ditetapkan pemenangnya`
    );
  }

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

