import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CornerDownRight,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  AppSettings,
  BidCase,
  EvaluationSummary,
  FixedDiscountCondition,
  FixedDiscountRule,
  LineItem,
  VendorCommercialTerms,
  VendorDirectoryEntry,
} from '../types/bid';
import {
  computeVendorLineTotal,
  formatIdr,
  formatPercent,
  formatUnitPrice,
  formatUsd,
  getDisplayRowNumbers,
  getVendorSelectionWarnings,
  parseNumericCurrency,
  parseQuoteUnitPrice,
} from '../utils/calculations';
import { DateFieldWithCalendar } from './DateFieldWithCalendar';

interface BidSheetProps {
  bidCase: BidCase;
  evaluation: EvaluationSummary;
  settings: AppSettings;
  showVariance: boolean;
  vendorDirectory: VendorDirectoryEntry[];
  onAddDirectoryVendor: (entry: VendorDirectoryEntry) => void;
  onUpdateCase: (updater: (prev: BidCase) => BidCase) => void;
  onAutoFillJustifications: () => void;
}

const COMMERCIAL_TERM_ROWS: Array<{
  key: keyof VendorCommercialTerms;
  label: string;
  placeholder: string;
}> = [
  { key: 'note', label: 'Note:', placeholder: 'Remarks / stock status' },
  { key: 'deliveryDate', label: 'Delivery Date:', placeholder: 'max 2 weeks after PO' },
  {
    key: 'termOfPayment',
    label: 'Term of Payment:',
    placeholder: '30 working days after receive goods and invoice',
  },
  { key: 'discount', label: 'Discount:', placeholder: 'e.g. 5%, 500rb, or Rp 50.000' },
  { key: 'warranty', label: 'Warranty:', placeholder: 'e.g. 6 months' },
  { key: 'validityOffers', label: 'Validity Offers:', placeholder: 'e.g. 30 days' },
  { key: 'transportationCosts', label: 'Transportation costs:', placeholder: 'Included, 500rb, or Rp 500.000' },
];

/**
 * Formatted IDR currency cell input: displays formatted numbers (preserving decimals),
 * "NQ", or flags unreadable raw text without silently wiping it to 0.
 */
interface CurrencyCellInputProps {
  value: string;
  allowNq?: boolean;
  ariaLabel: string;
  placeholder?: string;
  gridRow?: number;
  gridCol?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onChange: (raw: string) => void;
  className?: string;
}

const CurrencyCellInput: React.FC<CurrencyCellInputProps> = ({
  value,
  allowNq = false,
  ariaLabel,
  placeholder = '-',
  gridRow,
  gridCol,
  onKeyDown,
  onChange,
  className = '',
}) => {
  const [focused, setFocused] = useState(false);

  const parsed = parseQuoteUnitPrice(value);
  const isInvalid = parsed.kind === 'invalid' || (!allowNq && parsed.kind === 'nq');
  const displayValue = focused
    ? value
    : parsed.kind === 'nq' && allowNq
      ? 'NQ'
      : parsed.kind === 'number'
        ? formatUnitPrice(parsed.value, true)
        : isInvalid
          ? value
          : '';

  return (
    <input
      type="text"
      inputMode="text"
      aria-label={ariaLabel}
      aria-invalid={isInvalid || undefined}
      title={isInvalid ? `Unreadable price value: "${value}". Enter a valid number${allowNq ? ' or NQ' : ''}.` : undefined}
      data-grid-row={gridRow}
      data-grid-col={gridCol}
      onFocus={(e) => {
        setFocused(true);
        requestAnimationFrame(() => e.target.select());
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={onKeyDown}
      value={displayValue}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );
};

/**
 * OE Unit Price cell input that preserves raw text during typing and parses locale-aware numbers
 * (e.g. "125000,50" -> 125000.5) without silently turning unreadable text into 0.
 */
interface OeCurrencyCellInputProps {
  numericValue: number;
  ariaLabel: string;
  gridRow?: number;
  gridCol?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onCommitNumber: (val: number) => void;
  className?: string;
}

const OeCurrencyCellInput: React.FC<OeCurrencyCellInputProps> = ({
  numericValue,
  ariaLabel,
  gridRow,
  gridCol,
  onKeyDown,
  onCommitNumber,
  className = '',
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(numericValue === 0 ? '' : String(numericValue));
  const [invalidDraft, setInvalidDraft] = useState(false);

  useEffect(() => {
    if (!focused && !invalidDraft) {
      setDraft(numericValue === 0 ? '' : String(numericValue));
    }
  }, [numericValue, focused, invalidDraft]);

  const handleChange = (raw: string) => {
    setDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '-') {
      setInvalidDraft(false);
      onCommitNumber(0);
      return;
    }
    const parsed = parseNumericCurrency(trimmed);
    if (parsed !== null) {
      setInvalidDraft(false);
      onCommitNumber(parsed);
    } else {
      setInvalidDraft(true);
    }
  };

  const displayValue = focused
    ? draft
    : invalidDraft
      ? draft
      : numericValue === 0
        ? ''
        : formatUnitPrice(numericValue, true);

  return (
    <input
      type="text"
      inputMode="text"
      aria-label={ariaLabel}
      aria-invalid={invalidDraft || undefined}
      title={invalidDraft ? `Unreadable OE price: "${draft}". Enter a valid number.` : undefined}
      data-grid-row={gridRow}
      data-grid-col={gridCol}
      onFocus={(e) => {
        setFocused(true);
        requestAnimationFrame(() => e.target.select());
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={onKeyDown}
      value={displayValue}
      onChange={(e) => handleChange(e.target.value)}
      placeholder="-"
      className={`${className} ${invalidDraft ? 'text-rose-700 font-semibold' : ''}`}
    />
  );
};

/**
 * Auto-growing multi-line textarea for wrapped cells (Vendor Names & Commercial Terms)
 * so text never clips on screen or print.
 */
interface AutoWrapCellProps {
  value: string;
  ariaLabel: string;
  placeholder?: string;
  gridRow?: number;
  gridCol?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onChange: (val: string) => void;
  className?: string;
}

const AutoWrapCell: React.FC<AutoWrapCellProps> = ({
  value,
  ariaLabel,
  placeholder,
  gridRow,
  gridCol,
  onKeyDown,
  onChange,
  className = '',
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={ariaLabel}
      data-grid-row={gridRow}
      data-grid-col={gridCol}
      onKeyDown={onKeyDown}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`bid-sheet-cell-input resize-none overflow-hidden leading-tight block ${className}`}
    />
  );
};

interface IndeterminateCheckboxProps {
  checked: boolean;
  indeterminate: boolean;
  disabled?: boolean;
  ariaLabel: string;
  title?: string;
  onChange: () => void;
  className?: string;
}

const IndeterminateCheckbox: React.FC<IndeterminateCheckboxProps> = ({
  checked,
  indeterminate,
  disabled = false,
  ariaLabel,
  title,
  onChange,
  className = '',
}) => {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
      onChange={onChange}
      className={className}
    />
  );
};

export const BidSheet: React.FC<BidSheetProps> = ({
  bidCase,
  evaluation,
  settings,
  showVariance,
  vendorDirectory,
  onAddDirectoryVendor,
  onUpdateCase,
  onAutoFillJustifications,
}) => {
  const tableRef = useRef<HTMLTableElement>(null);
  const [pendingVendorWarning, setPendingVendorWarning] = useState<{
    vendorId: string;
    vendorName: string;
    reasons: string[];
  } | null>(null);
  const rowNumbers = getDisplayRowNumbers(bidCase.items);

  // Single winner highlights full column; multiple winners highlight their awarded item cells
  const singleWinnerId =
    evaluation.awardEntries.length === 1 ? evaluation.awardEntries[0].vendorId : null;
  const awardEntryByVendor = new Map(evaluation.awardEntries.map((e) => [e.vendorId, e]));

  const getEffectiveAwardedVendorId = (item: LineItem, bc: BidCase): string => {
    if (item.awardedVendorId !== undefined) return item.awardedVendorId;
    return bc.awardMode === 'overall' ? bc.selectedWinnerId : '';
  };

  const computeNextAwardMeta = (items: LineItem[]) => {
    const distinctWinners = Array.from(
      new Set(items.map((it) => it.awardedVendorId || '').filter(Boolean))
    );
    if (distinctWinners.length === 1) {
      return { awardMode: 'overall' as const, selectedWinnerId: distinctWinners[0] };
    }
    return {
      awardMode: 'split' as const,
      selectedWinnerId: distinctWinners[0] || '',
    };
  };

  const toggleItemVendorAward = (itemId: string, vendorId: string) => {
    onUpdateCase((prev) => {
      const nextItems = prev.items.map((it) => {
        const currentWinner = getEffectiveAwardedVendorId(it, prev);
        if (it.id !== itemId) {
          return { ...it, awardedVendorId: currentWinner };
        }
        return {
          ...it,
          awardedVendorId: currentWinner === vendorId ? '' : vendorId,
        };
      });
      const meta = computeNextAwardMeta(nextItems);
      return {
        ...prev,
        ...meta,
        items: nextItems,
      };
    });
  };

  const applyVendorAllItemsToggle = (vendorId: string) => {
    onUpdateCase((prev) => {
      const quotableIds = new Set(
        prev.items
          .filter((it) => {
            const parsed = parseQuoteUnitPrice(it.quotes[vendorId]?.unitPrice);
            return parsed.kind === 'number' && parsed.value > 0;
          })
          .map((it) => it.id)
      );
      if (quotableIds.size === 0) return prev;

      const allSelected = prev.items
        .filter((it) => quotableIds.has(it.id))
        .every((it) => getEffectiveAwardedVendorId(it, prev) === vendorId);

      const nextItems = prev.items.map((it) => {
        const currentWinner = getEffectiveAwardedVendorId(it, prev);
        if (!quotableIds.has(it.id)) {
          return { ...it, awardedVendorId: currentWinner === vendorId ? '' : currentWinner };
        }
        if (allSelected) {
          return { ...it, awardedVendorId: currentWinner === vendorId ? '' : currentWinner };
        }
        return { ...it, awardedVendorId: vendorId };
      });

      const meta = computeNextAwardMeta(nextItems);
      return {
        ...prev,
        ...meta,
        items: nextItems,
      };
    });
  };

  const toggleVendorAllItems = (vendorId: string) => {
    const quotableItems = bidCase.items.filter((it) => {
      const parsed = parseQuoteUnitPrice(it.quotes[vendorId]?.unitPrice);
      return parsed.kind === 'number' && parsed.value > 0;
    });
    if (quotableItems.length === 0) return;

    const allSelected = quotableItems.every(
      (it) => getEffectiveAwardedVendorId(it, bidCase) === vendorId
    );

    // Only warn when selecting an incomplete/unclear vendor, not when unselecting
    if (!allSelected) {
      const warn = getVendorSelectionWarnings(bidCase, evaluation, vendorId);
      if (warn.needsWarning) {
        const vendor = bidCase.vendors.find((v) => v.id === vendorId);
        setPendingVendorWarning({
          vendorId,
          vendorName: vendor?.name || 'Selected vendor',
          reasons: warn.reasons,
        });
        return;
      }
    }

    applyVendorAllItemsToggle(vendorId);
  };

  // Smooth spreadsheet keyboard navigation (Enter, ArrowUp, ArrowDown, ArrowLeft, ArrowRight)
  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const target = e.currentTarget;
      const row = Number(target.dataset.gridRow);
      const col = Number(target.dataset.gridCol);
      if (!Number.isFinite(row) || !Number.isFinite(col) || !tableRef.current) return;

      let nextRow = row;
      let nextCol = col;

      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'ArrowDown') {
        nextRow = row + 1;
      } else if (e.key === 'ArrowUp') {
        nextRow = row - 1;
      } else if (
        e.key === 'ArrowRight' &&
        target.selectionStart === target.value.length &&
        target.selectionEnd === target.value.length
      ) {
        nextCol = col + 1;
      } else if (
        e.key === 'ArrowLeft' &&
        target.selectionStart === 0 &&
        target.selectionEnd === 0
      ) {
        nextCol = col - 1;
      } else {
        return;
      }

      const selector = `[data-grid-row="${nextRow}"][data-grid-col="${nextCol}"]`;
      const nextEl = tableRef.current.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        selector
      );
      if (nextEl) {
        e.preventDefault();
        nextEl.focus();
        nextEl.select();
      }
    },
    []
  );

  const updateMeta = (field: keyof BidCase, value: string | number) => {
    onUpdateCase((prev) => ({ ...prev, [field]: value }));
  };

  const updateItemField = (
    itemId: string,
    field: keyof LineItem,
    value: string | number | boolean
  ) => {
    onUpdateCase((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === itemId ? { ...it, [field]: value } : it)),
    }));
  };

  const updateQuotePrice = (itemId: string, vendorId: string, rawValue: string) => {
    onUpdateCase((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== itemId) return it;
        const existing = it.quotes[vendorId] || { unitPrice: '' };
        const hasDistinctInitial =
          existing.initialUnitPrice !== undefined &&
          existing.initialUnitPrice !== '' &&
          existing.initialUnitPrice !== existing.unitPrice;
        const keepInitial =
          showVariance || hasDistinctInitial
            ? existing.initialUnitPrice !== undefined && existing.initialUnitPrice !== ''
              ? existing.initialUnitPrice
              : existing.unitPrice
            : rawValue;
        const nextParsed = parseQuoteUnitPrice(rawValue);
        const currentWinner = getEffectiveAwardedVendorId(it, prev);
        const canRemainAwarded = nextParsed.kind === 'number' && nextParsed.value > 0;
        return {
          ...it,
          awardedVendorId:
            !canRemainAwarded && currentWinner === vendorId ? '' : it.awardedVendorId,
          quotes: {
            ...it.quotes,
            [vendorId]: {
              ...existing,
              unitPrice: rawValue,
              initialUnitPrice: keepInitial,
            },
          },
        };
      }),
    }));
  };

  const addItemRow = (isSubItem: boolean) => {
    const newId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onUpdateCase((prev) => {
      const quotes: LineItem['quotes'] = {};
      prev.vendors.forEach((v) => {
        quotes[v.id] = { unitPrice: '' };
      });
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            id: newId,
            isSubItem,
            description: '',
            qtyOrder: 1,
            unit: 'pcs',
            oeUnitPrice: 0,
            quotes,
            awardedVendorId: prev.selectedWinnerId || prev.vendors[0]?.id,
          },
        ],
      };
    });
  };

  const deleteItemRow = (itemId: string) => {
    onUpdateCase((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((it) => it.id !== itemId),
      };
    });
  };

  const addVendorColumn = () => {
    onUpdateCase((prev) => {
      const letter = String.fromCharCode(65 + prev.vendors.length);
      const newVendorId = `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const newVendor = {
        id: newVendorId,
        name: `PT ${letter}`,
        email: '',
        contactPerson: '',
        terms: {
          note: '',
          deliveryDate: 'max 2 weeks after PO',
          termOfPayment: '30 working days after receive goods and invoice',
          discount: '',
          warranty: '',
          validityOffers: '30 days',
          transportationCosts: 'Included',
        },
        negotiationHistory: [],
      };
      return {
        ...prev,
        vendors: [...prev.vendors, newVendor],
        items: prev.items.map((it) => ({
          ...it,
          quotes: {
            ...it.quotes,
            [newVendorId]: { unitPrice: '' },
          },
        })),
      };
    });
  };

  const removeVendorColumn = (vendorId: string) => {
    onUpdateCase((prev) => {
      if (prev.vendors.length <= 1) return prev;
      const nextVendors = prev.vendors.filter((v) => v.id !== vendorId);
      const nextSelected =
        prev.selectedWinnerId === vendorId ? nextVendors[0]?.id || '' : prev.selectedWinnerId;
      return {
        ...prev,
        vendors: nextVendors,
        selectedWinnerId: nextSelected,
        items: prev.items.map((it) => {
          const nextQuotes = { ...it.quotes };
          delete nextQuotes[vendorId];
          return {
            ...it,
            quotes: nextQuotes,
            awardedVendorId:
              it.awardedVendorId === vendorId ? nextSelected : it.awardedVendorId,
          };
        }),
      };
    });
  };

  const updateVendorName = (vendorId: string, name: string) => {
    onUpdateCase((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) => (v.id === vendorId ? { ...v, name } : v)),
    }));
  };

  const updateVendorTerm = (
    vendorId: string,
    key: keyof VendorCommercialTerms,
    value: string
  ) => {
    onUpdateCase((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) =>
        v.id === vendorId ? { ...v, terms: { ...v.terms, [key]: value } } : v
      ),
    }));
  };

  const updateVendorFixedDiscountRule = (vendorId: string, rule: FixedDiscountRule) => {
    onUpdateCase((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) =>
        v.id === vendorId ? { ...v, fixedDiscountRule: rule } : v
      ),
    }));
  };

  const updateJustification = (index: number, value: string) => {
    onUpdateCase((prev) => {
      const next = [...prev.justifications];
      next[index] = value;
      return { ...prev, justifications: next };
    });
  };

  const addJustificationPoint = () => {
    onUpdateCase((prev) => ({
      ...prev,
      justifications: [...prev.justifications, ''],
    }));
  };

  const removeJustificationPoint = (index: number) => {
    onUpdateCase((prev) => ({
      ...prev,
      justifications: prev.justifications.filter((_, i) => i !== index),
    }));
  };

  const updateApprovalSlot = (
    slotId: string,
    field: 'name' | 'dateLabel',
    value: string
  ) => {
    onUpdateCase((prev) => ({
      ...prev,
      approvals: prev.approvals.map((s) => (s.id === slotId ? { ...s, [field]: value } : s)),
    }));
  };

  const visibleApprovals =
    settings.signatureMode === 'hidden'
      ? []
      : settings.signatureMode === 'compact-3'
        ? [
            { ...bidCase.approvals[0], conditionLabel: 'Prepared by', roleTitle: 'Buyer' },
            { ...bidCase.approvals[1], conditionLabel: 'Checked by', roleTitle: 'Group SCM Manager' },
            {
              ...(bidCase.approvals[3] || bidCase.approvals[2]),
              conditionLabel: 'Approved by',
              roleTitle: 'Chief Supply Chain Management Officer',
            },
          ].filter(Boolean)
        : bidCase.approvals;

  return (
    <div className="print-sheet-wrapper bg-white border border-slate-300 shadow-xs rounded-sm p-5 sm:p-6 font-sheet text-slate-900">
      {/* Top Title & Document Control Header */}
      <div className="grid grid-cols-12 items-start gap-2 mb-3">
        <div className="col-span-3 hidden sm:block" />
        <div className="col-span-12 sm:col-span-6 text-center">
          <h1 className="text-base sm:text-lg font-bold tracking-wide text-slate-950 uppercase">
            PURCHASE ORDER BID ANALYSIS
          </h1>
        </div>
        <div className="col-span-12 sm:col-span-3 text-right leading-tight">
          <div className="text-lg font-extrabold tracking-wider text-sky-700">
            {settings.documentControl.companyName}
          </div>
          {settings.documentControl.companySubtitle && (
            <div className="text-[9px] text-sky-700/90 -mt-0.5 mb-0.5">
              {settings.documentControl.companySubtitle}
            </div>
          )}
          <div className="text-[11px] font-semibold text-slate-900">
            {settings.documentControl.formCode}
          </div>
          <div className="text-[10px] text-slate-700">
            {settings.documentControl.effectiveDate}
          </div>
        </div>
      </div>

      {/* Left & Right Metadata Blocks */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-y-1 gap-x-4 text-xs mb-3">
        {/* Left Metadata */}
        <div className="md:col-span-5 space-y-1">
          <div className="grid grid-cols-12 items-center">
            <label
              htmlFor="meta-subject"
              className="col-span-4 font-bold text-slate-900 uppercase text-[11px]"
            >
              SUBJECT
            </label>
            <div className="col-span-8 flex items-center gap-1.5 border-b border-slate-400">
              <span className="font-bold">:</span>
              <input
                id="meta-subject"
                type="text"
                value={bidCase.subject}
                onChange={(e) => updateMeta('subject', e.target.value)}
                placeholder="e.g. APD Lab"
                className="bid-sheet-cell-input py-0.5 text-xs font-medium text-slate-900"
              />
            </div>
          </div>
          <div className="grid grid-cols-12 items-center">
            <label
              htmlFor="meta-pr"
              className="col-span-4 font-bold text-slate-900 uppercase text-[11px]"
            >
              PR. NUMBER
            </label>
            <div className="col-span-8 flex items-center gap-1.5 border-b border-slate-400">
              <span className="font-bold">:</span>
              <input
                id="meta-pr"
                type="text"
                value={bidCase.prNumber}
                onChange={(e) => updateMeta('prNumber', e.target.value)}
                placeholder="e.g. ASB/2026/11/K00/441"
                className="bid-sheet-cell-input py-0.5 text-xs font-num font-medium text-slate-900"
              />
            </div>
          </div>
        </div>

        {/* Center-Right Metadata */}
        <div className="md:col-span-5 space-y-1">
          <div className="grid grid-cols-12 items-center">
            <label
              htmlFor="meta-opening"
              className="col-span-5 font-bold text-slate-900 uppercase text-[11px]"
            >
              OPENING DATE
            </label>
            <div className="col-span-7 flex items-center gap-1.5 border-b border-slate-400">
              <span className="font-bold">:</span>
              <DateFieldWithCalendar
                id="meta-opening"
                label="Opening Date"
                value={bidCase.openingDate}
                onChange={(val) => updateMeta('openingDate', val)}
                placeholder="December 7, 2026"
              />
            </div>
          </div>
          <div className="grid grid-cols-12 items-center">
            <label
              htmlFor="meta-closing"
              className="col-span-5 font-bold text-slate-900 uppercase text-[11px]"
            >
              BID CLOSING DATE
            </label>
            <div className="col-span-7 flex items-center gap-1.5 border-b border-slate-400">
              <span className="font-bold">:</span>
              <DateFieldWithCalendar
                id="meta-closing"
                label="Bid Closing Date"
                value={bidCase.bidClosingDate}
                onChange={(val) => updateMeta('bidClosingDate', val)}
                placeholder="October 1, 2026"
              />
            </div>
          </div>
          <div className="grid grid-cols-12 items-center">
            <span className="col-span-5 font-bold text-slate-900 uppercase text-[11px]">
              TOTAL VENDOR
            </span>
            <div className="col-span-7 flex items-center gap-1.5 border-b border-slate-400">
              <span className="font-bold">:</span>
              <span
                className="py-0.5 text-xs font-num font-bold text-slate-900"
                data-testid="total-vendor-count"
              >
                {bidCase.vendors.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Comparison Grid */}
      <div className="overflow-x-auto">
        <table ref={tableRef} className="bid-sheet-table text-[11px]">
          <thead>
            {/* Row 1 */}
            <tr className="bg-slate-100 text-slate-900 font-bold text-center">
              <th rowSpan={3} className="w-9 min-w-[36px] px-1 py-1.5">
                No.
              </th>
              <th rowSpan={3} className="min-w-[190px] px-2 py-1.5">
                ITEM PURCHASE DESCRIPTION
              </th>
              <th rowSpan={3} className="w-14 min-w-[52px] px-1 py-1.5 leading-tight">
                Qty
                <br />
                Order
              </th>
              <th rowSpan={3} className="w-12 min-w-[46px] px-1 py-1.5">
                Unit
              </th>
              <th colSpan={2} rowSpan={2} className="px-2 py-1.5">
                Owner Estimated (OE)
              </th>
              <th colSpan={Math.max(2, bidCase.vendors.length * 2)} className="px-2 py-1 relative">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span>Bid Amount for List of Bidder Invited</span>
                  {vendorDirectory.length > 0 && (
                    <select
                      aria-label="Insert saved vendor from directory"
                      defaultValue=""
                      onChange={(e) => {
                        const chosen = vendorDirectory.find((v) => v.id === e.target.value);
                        if (chosen) {
                          onAddDirectoryVendor(chosen);
                        }
                        e.target.value = '';
                      }}
                      className="no-print max-w-[165px] truncate px-2 py-0.5 text-[10px] font-medium bg-white text-slate-700 border border-slate-300 rounded-sm hover:border-blue-400 focus:outline-none focus:border-blue-600"
                    >
                      <option value="">+ Pick Saved Vendor...</option>
                      {vendorDirectory.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.vendorName}
                          {entry.pic ? ` (${entry.pic})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={addVendorColumn}
                    title="Add Blank Vendor Column"
                    aria-label="Add Vendor Column"
                    className="no-print inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-white hover:bg-blue-50 text-blue-700 border border-blue-300 rounded-sm transition-colors"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>Add Vendor</span>
                  </button>
                </div>
              </th>
            </tr>

            {/* Row 2: Vendor Names + Column-level Award Checkbox */}
            <tr className="bg-slate-50 text-slate-900 font-bold text-center">
              {bidCase.vendors.map((vendor) => {
                const isFullWinnerCol = singleWinnerId === vendor.id;
                const awardEntry = awardEntryByVendor.get(vendor.id);
                const hasAnyAward = Boolean(awardEntry && awardEntry.itemIds.length > 0);
                const quotableItems = bidCase.items.filter((it) => {
                  const parsed = parseQuoteUnitPrice(it.quotes[vendor.id]?.unitPrice);
                  return parsed.kind === 'number' && parsed.value > 0;
                });
                const selectedCount = quotableItems.filter(
                  (it) => getEffectiveAwardedVendorId(it, bidCase) === vendor.id
                ).length;
                const allChecked =
                  quotableItems.length > 0 && selectedCount === quotableItems.length;
                const isIndeterminate =
                  selectedCount > 0 && selectedCount < quotableItems.length;

                const vt = evaluation.vendorTotals[vendor.id];
                const isLowestComplete = evaluation.lowestCompleteVendorId === vendor.id;
                return (
                  <th
                    key={vendor.id}
                    colSpan={2}
                    className={`px-1.5 py-1.5 align-middle transition-colors ${
                      isFullWinnerCol
                        ? 'bg-[#FEF08A] winner-col-cell'
                        : hasAnyAward
                          ? 'bg-amber-50'
                          : 'bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <IndeterminateCheckbox
                        checked={allChecked}
                        indeterminate={isIndeterminate}
                        disabled={quotableItems.length === 0}
                        ariaLabel={`Select all items for ${vendor.name}`}
                        title={`Award all quoted items to ${vendor.name}`}
                        onChange={() => toggleVendorAllItems(vendor.id)}
                        className="no-print mt-1 w-3.5 h-3.5 accent-blue-700 cursor-pointer shrink-0"
                      />
                      <AutoWrapCell
                        ariaLabel={`Vendor name for ${vendor.name}`}
                        value={vendor.name}
                        onChange={(val) => updateVendorName(vendor.id, val)}
                        className="text-center font-bold text-[11px] px-0.5 py-0.5"
                      />
                      {bidCase.vendors.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeVendorColumn(vendor.id)}
                          title={`Remove vendor ${vendor.name}`}
                          aria-label={`Remove vendor ${vendor.name}`}
                          className="no-print p-0.5 text-slate-400 hover:text-rose-600 rounded-sm shrink-0 mt-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <div className="no-print flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 mt-0.5 text-[10px] font-normal">
                      {selectedCount > 0 && (
                        <span className="text-blue-800 font-semibold font-num">
                          {selectedCount}/{bidCase.items.length} awarded
                        </span>
                      )}
                      {isLowestComplete && (
                        <span className="text-emerald-800 font-semibold">Lowest Complete</span>
                      )}
                      {vt && !vt.isComplete && (
                        <span className="inline-flex items-center gap-0.5 text-amber-800 font-semibold">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          {vt.invalidPriceCount > 0
                            ? `${vt.invalidPriceCount} Invalid`
                            : vt.nqCount > 0
                              ? `${vt.nqCount} NQ`
                              : 'Incomplete'}
                        </span>
                      )}
                      {vt && vt.hasUnclearTerms && (
                        <span className="inline-flex items-center gap-0.5 text-amber-900 font-semibold">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          Unclear term
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>

            {/* Row 3: Unit Price / Total Price sub-headers */}
            <tr className="bg-slate-100 text-slate-800 font-bold text-center text-[10px]">
              <th className="w-24 min-w-[84px] px-1 py-1 leading-tight">
                Unit Price
                <br />
                IDR
              </th>
              <th className="w-24 min-w-[84px] px-1 py-1 leading-tight">
                Total Price
                <br />
                IDR
              </th>
              {bidCase.vendors.map((vendor) => {
                const isWinnerCol = singleWinnerId === vendor.id;
                return (
                  <React.Fragment key={`${vendor.id}-sub`}>
                    <th
                      className={`w-24 min-w-[84px] px-1 py-1 leading-tight ${
                        isWinnerCol ? 'bg-[#FEF08A] winner-col-cell' : ''
                      }`}
                    >
                      Unit Price
                      <br />
                      IDR
                    </th>
                    <th
                      className={`w-24 min-w-[92px] px-1 py-1 leading-tight ${
                        isWinnerCol ? 'bg-[#FEF08A] winner-col-cell' : ''
                      }`}
                    >
                      Total Price
                      <br />
                      IDR
                    </th>
                  </React.Fragment>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {/* Dynamic Line Item Rows */}
            {bidCase.items.map((item, rowIdx) => {
              const oeTotal = Math.round((item.qtyOrder || 0) * (item.oeUnitPrice || 0));
              const lowestUnit = evaluation.lowestUnitPriceByItem[item.id];
              return (
                <tr key={item.id} className="group">
                  {/* No. (auto-numbered, read-only) */}
                  <td className="text-center px-1 py-1 align-middle font-num bg-slate-200 readonly-cell">
                    <div className="flex items-center justify-center gap-0.5">
                      <span>{rowNumbers[rowIdx]}</span>
                      <button
                        type="button"
                        onClick={() => updateItemField(item.id, 'isSubItem', !item.isSubItem)}
                        title={
                          item.isSubItem
                            ? 'Convert to numbered item'
                            : 'Convert to unnumbered sub-item'
                        }
                        aria-label={`Toggle sub-item for row ${rowIdx + 1}`}
                        className="no-print opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-500 hover:text-blue-700 p-0.5"
                      >
                        <CornerDownRight className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </td>

                  {/* Description (editable) */}
                  <td className="px-1.5 py-1 align-middle bg-white">
                    <div className="flex items-center gap-1">
                      <AutoWrapCell
                        ariaLabel={`Item description row ${rowIdx + 1}`}
                        gridRow={rowIdx}
                        gridCol={0}
                        onKeyDown={handleCellKeyDown}
                        value={item.description}
                        onChange={(val) => updateItemField(item.id, 'description', val)}
                        placeholder={item.isSubItem ? 'Sub-item specification' : 'Item description'}
                        className={`text-[11px] py-0.5 ${
                          item.isSubItem ? 'pl-3 text-slate-700' : 'text-slate-900'
                        }`}
                      />
                      {bidCase.items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteItemRow(item.id)}
                          aria-label={`Delete item row ${rowIdx + 1}`}
                          title="Delete item row"
                          className="no-print opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-rose-600 p-0.5 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Qty Order (editable) */}
                  <td className="px-1 py-1 align-middle bg-white">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      aria-label={`Quantity row ${rowIdx + 1}`}
                      data-grid-row={rowIdx}
                      data-grid-col={1}
                      onKeyDown={handleCellKeyDown}
                      value={item.qtyOrder === 0 ? '' : item.qtyOrder}
                      onChange={(e) =>
                        updateItemField(
                          item.id,
                          'qtyOrder',
                          e.target.value === '' ? 0 : Number(e.target.value)
                        )
                      }
                      className="bid-sheet-cell-input text-center font-num text-[11px] py-0.5"
                    />
                  </td>

                  {/* Unit (editable) */}
                  <td className="px-1 py-1 align-middle bg-white">
                    <input
                      type="text"
                      aria-label={`Unit row ${rowIdx + 1}`}
                      data-grid-row={rowIdx}
                      data-grid-col={2}
                      onKeyDown={handleCellKeyDown}
                      value={item.unit}
                      onChange={(e) => updateItemField(item.id, 'unit', e.target.value)}
                      className="bid-sheet-cell-input text-center text-[11px] py-0.5"
                    />
                  </td>

                  {/* OE Unit Price (editable, locale-aware) */}
                  <td className="px-1.5 py-1 align-middle bg-white">
                    <OeCurrencyCellInput
                      ariaLabel={`OE unit price row ${rowIdx + 1}`}
                      gridRow={rowIdx}
                      gridCol={3}
                      onKeyDown={handleCellKeyDown}
                      numericValue={item.oeUnitPrice}
                      onCommitNumber={(val) => updateItemField(item.id, 'oeUnitPrice', val)}
                      className="bid-sheet-cell-input text-right font-num text-[11px] py-0.5"
                    />
                  </td>

                  {/* OE Total Price (auto-calculated, read-only) */}
                  <td className="px-1.5 py-1 align-middle text-right font-num bg-slate-200 text-slate-900 readonly-cell whitespace-nowrap">
                    {formatIdr(oeTotal)}
                  </td>

                  {/* Dynamic Vendor Quote Columns + Item-level Award Checkboxes */}
                  {bidCase.vendors.map((vendor, vIdx) => {
                    const cell = item.quotes[vendor.id] || { unitPrice: '' };
                    const parsed = parseQuoteUnitPrice(cell.unitPrice);
                    const lineTotal = computeVendorLineTotal(item, vendor.id, false);
                    const effectiveWinner = getEffectiveAwardedVendorId(item, bidCase);
                    const isItemAwardedHere = effectiveWinner === vendor.id;
                    const isWinnerCell = isItemAwardedHere || singleWinnerId === vendor.id;
                    const isLowestPrice =
                      parsed.kind === 'number' &&
                      lowestUnit !== null &&
                      parsed.value === lowestUnit;
                    const isNq = parsed.kind === 'nq';
                    const isInvalid = parsed.kind === 'invalid';
                    const canAwardItem = parsed.kind === 'number' && parsed.value > 0;

                    const initParsed = parseQuoteUnitPrice(cell.initialUnitPrice);
                    let initDiffPct: number | null = null;
                    if (
                      showVariance &&
                      parsed.kind === 'number' &&
                      initParsed.kind === 'number' &&
                      initParsed.value > 0 &&
                      initParsed.value !== parsed.value
                    ) {
                      initDiffPct = ((parsed.value - initParsed.value) / initParsed.value) * 100;
                    }

                    return (
                      <React.Fragment key={`${item.id}-${vendor.id}`}>
                        <td
                          className={`px-1.5 py-1 align-middle ${
                            isInvalid
                              ? 'bg-rose-50 ring-1 ring-inset ring-rose-400'
                              : isWinnerCell
                                ? 'bg-[#FEF08A] winner-col-cell'
                                : isNq
                                  ? 'bg-amber-50/80'
                                  : 'bg-white'
                          }`}
                        >
                          <CurrencyCellInput
                            allowNq
                            ariaLabel={`${vendor.name} unit price row ${rowIdx + 1}`}
                            gridRow={rowIdx}
                            gridCol={4 + vIdx}
                            onKeyDown={handleCellKeyDown}
                            value={cell.unitPrice}
                            onChange={(raw) => updateQuotePrice(item.id, vendor.id, raw)}
                            placeholder="0 or NQ"
                            className={`bid-sheet-cell-input font-num text-[11px] py-0.5 ${
                              isInvalid
                                ? 'text-center font-semibold text-rose-700'
                                : isNq
                                  ? 'text-center font-bold text-amber-800'
                                  : 'text-right text-slate-900'
                            }`}
                          />
                          {isInvalid && (
                            <div className="no-print text-[9px] font-sans font-semibold text-rose-700 text-center leading-tight">
                              Invalid price
                            </div>
                          )}
                          {showVariance && initDiffPct !== null && initParsed.kind === 'number' && (
                            <div className="no-print text-[9px] font-num text-right leading-tight text-slate-600 whitespace-nowrap">
                              <span className="line-through mr-1">
                                {formatUnitPrice(initParsed.value)}
                              </span>
                              <span
                                className={
                                  initDiffPct < 0
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-rose-700 font-semibold'
                                }
                              >
                                {formatPercent(initDiffPct)}
                              </span>
                            </div>
                          )}
                        </td>
                        <td
                          className={`px-1.5 py-1 align-middle font-num whitespace-nowrap ${
                            isInvalid
                              ? 'bg-rose-100/70 readonly-cell'
                              : isWinnerCell
                                ? 'bg-[#FEF08A] winner-col-cell'
                                : isNq
                                  ? 'bg-amber-100/80 readonly-cell'
                                  : 'bg-slate-200 text-slate-900 readonly-cell'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <input
                              type="checkbox"
                              checked={isItemAwardedHere}
                              disabled={!canAwardItem}
                              aria-label={`Award row ${rowIdx + 1} (${item.description || 'item'}) to ${vendor.name}`}
                              title={
                                isInvalid
                                  ? `${vendor.name} has an unreadable price for this item`
                                  : isNq
                                    ? `${vendor.name} quoted NQ for this item`
                                    : !canAwardItem
                                      ? `${vendor.name} has no valid price for this item`
                                      : isItemAwardedHere
                                        ? `Unselect ${vendor.name} for row ${rowIdx + 1}`
                                        : `Select ${vendor.name} as winner for row ${rowIdx + 1}`
                              }
                              onChange={() => toggleItemVendorAward(item.id, vendor.id)}
                              className={`no-print w-3.5 h-3.5 accent-blue-700 shrink-0 ${
                                !canAwardItem ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'
                              }`}
                            />
                            <div
                              className={`flex-1 ${
                                lineTotal === 'INVALID'
                                  ? 'text-center font-bold text-rose-700'
                                  : lineTotal === 'NQ'
                                    ? 'text-center font-bold text-amber-800'
                                    : 'text-right'
                              }`}
                            >
                              <div>
                                {lineTotal === 'INVALID'
                                  ? 'Invalid'
                                  : lineTotal === 'NQ'
                                    ? 'NQ'
                                    : lineTotal === null
                                      ? '-'
                                      : formatIdr(lineTotal)}
                              </div>
                              {isLowestPrice && (
                                <div className="no-print text-[9px] font-sans font-semibold text-emerald-700 leading-none">
                                  Lowest
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </React.Fragment>
                    );
                  })}
                </tr>
              );
            })}

            {/* Row controls (hidden on print) */}
            <tr className="no-print bg-slate-50/70">
              <td colSpan={6 + bidCase.vendors.length * 2} className="px-2 py-1">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => addItemRow(false)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item Row</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addItemRow(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                  >
                    <CornerDownRight className="w-3 h-3" />
                    <span>Add Sub-Item (No Increment)</span>
                  </button>
                </div>
              </td>
            </tr>

            {/* Commercial Terms Rows (auto-wrapping textareas + unclear warnings + fixed-discount conditions) */}
            {COMMERCIAL_TERM_ROWS.map((term, tIdx) => {
              const gridRow = bidCase.items.length + tIdx;
              return (
                <tr key={term.key}>
                  <td className="px-1 py-1 bg-slate-300/80 readonly-cell" />
                  <td className="px-2 py-1 font-bold text-slate-900 align-middle bg-slate-200 readonly-cell">
                    {term.label}
                  </td>
                  <td className="px-1 py-1 bg-slate-300/80 readonly-cell" />
                  <td className="px-1 py-1 bg-slate-300/80 readonly-cell" />
                  <td className="px-1 py-1 bg-slate-300/80 readonly-cell" />
                  <td className="px-1 py-1 bg-slate-300/80 readonly-cell" />
                  {bidCase.vendors.map((vendor, vIdx) => {
                    const isWinnerCol = singleWinnerId === vendor.id;
                    const vt = evaluation.vendorTotals[vendor.id];
                    const isUnclearCell =
                      (term.key === 'discount' && vt?.discountParseStatus === 'unclear') ||
                      (term.key === 'transportationCosts' && vt?.transportParseStatus === 'unclear');
                    const isFixedDiscount = term.key === 'discount' && vt?.discountKind === 'fixed';
                    const currentRule: FixedDiscountRule = vendor.fixedDiscountRule || {
                      condition: 'always',
                    };

                    return (
                      <td
                        key={`${term.key}-${vendor.id}`}
                        colSpan={2}
                        className={`px-1.5 py-1 text-center align-middle ${
                          isUnclearCell
                            ? 'bg-amber-50 ring-1 ring-inset ring-amber-400'
                            : isWinnerCol
                              ? 'bg-[#FEF08A] winner-col-cell'
                              : 'bg-white'
                        }`}
                      >
                        <AutoWrapCell
                          ariaLabel={`${term.label} for ${vendor.name}`}
                          gridRow={gridRow}
                          gridCol={4 + vIdx}
                          onKeyDown={handleCellKeyDown}
                          value={vendor.terms[term.key]}
                          onChange={(val) => updateVendorTerm(vendor.id, term.key, val)}
                          placeholder={term.placeholder}
                          className="text-center text-[11px] py-0.5"
                        />
                        {isUnclearCell && (
                          <div className="no-print mt-0.5 inline-flex items-center justify-center gap-1 text-[9px] font-semibold text-amber-800">
                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            <span>Unclear — enter IDR or Free/Included</span>
                          </div>
                        )}
                        {isFixedDiscount && (
                          <div className="no-print mt-1 pt-1 border-t border-slate-200/80 flex flex-wrap items-center justify-center gap-1 text-[9px] text-slate-700">
                            <select
                              aria-label={`Fixed discount condition for ${vendor.name}`}
                              value={currentRule.condition}
                              onChange={(e) => {
                                const condition = e.target.value as FixedDiscountCondition;
                                updateVendorFixedDiscountRule(vendor.id, {
                                  condition,
                                  minSubtotalIdr:
                                    condition === 'min_subtotal'
                                      ? currentRule.minSubtotalIdr ?? 0
                                      : undefined,
                                });
                              }}
                              className="px-1 py-0.5 text-[9px] bg-white border border-slate-300 rounded-sm text-slate-800"
                            >
                              <option value="always">Rule: Always apply</option>
                              <option value="full_award_only">Rule: Full award only</option>
                              <option value="min_subtotal">Rule: Min. subtotal</option>
                              <option value="prorated">Rule: Pro-rated</option>
                            </select>
                            {currentRule.condition === 'min_subtotal' && (
                              <input
                                type="number"
                                min={0}
                                step="10000"
                                aria-label={`Minimum subtotal IDR for ${vendor.name} fixed discount`}
                                value={currentRule.minSubtotalIdr ?? ''}
                                onChange={(e) =>
                                  updateVendorFixedDiscountRule(vendor.id, {
                                    condition: 'min_subtotal',
                                    minSubtotalIdr:
                                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                                  })
                                }
                                placeholder="Min IDR"
                                className="w-20 px-1 py-0.5 text-[9px] font-num text-right bg-white border border-slate-300 rounded-sm"
                              />
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            {/* Financial Summary & FOREX Block — Row 1 (NET) */}
            <tr>
              <td
                colSpan={2}
                className="px-2 py-1 font-bold text-slate-900 align-bottom bg-slate-200 readonly-cell"
              >
                FOREX :
              </td>
              <td colSpan={3} className="px-2 py-1 font-bold text-slate-900 bg-slate-200 readonly-cell">
                Grand Total Cost in Rp
              </td>
              <td
                className="px-1.5 py-1 text-right font-num font-bold text-slate-900 bg-slate-200 readonly-cell whitespace-nowrap"
                data-testid="oe-grand-total-rp"
              >
                {formatIdr(evaluation.oeGrandTotalRp)}
              </td>
              {bidCase.vendors.map((vendor) => {
                const isWinnerCol = singleWinnerId === vendor.id;
                const vt = evaluation.vendorTotals[vendor.id];
                return (
                  <React.Fragment key={`net-${vendor.id}`}>
                    <td
                      className={`px-1.5 py-1 text-center font-bold ${
                        isWinnerCol ? 'bg-[#FEF08A] winner-col-cell' : 'bg-slate-200 readonly-cell'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>NET</span>
                        <span className="font-normal text-[10px]">IDR</span>
                      </div>
                    </td>
                    <td
                      className={`px-1.5 py-1 text-right font-num font-medium whitespace-nowrap ${
                        isWinnerCol ? 'bg-[#FEF08A] winner-col-cell' : 'bg-slate-200 readonly-cell'
                      }`}
                      data-testid={`vendor-net-${vendor.id}`}
                    >
                      {formatIdr(vt?.net ?? 0)}
                    </td>
                  </React.Fragment>
                );
              })}
            </tr>

            {/* Financial Summary & FOREX Block — Row 2 (PPN & USD) */}
            <tr>
              <td colSpan={2} className="px-2 py-1 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold whitespace-nowrap">1 USD =</span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-semibold">IDR</span>
                    <CurrencyCellInput
                      ariaLabel="1 USD ="
                      value={bidCase.forexUsd ? String(bidCase.forexUsd) : ''}
                      onChange={(raw) => {
                        const trimmed = raw.trim();
                        if (!trimmed) {
                          updateMeta('forexUsd', 0);
                          return;
                        }
                        const parsed = parseNumericCurrency(trimmed);
                        if (parsed !== null && parsed >= 0) {
                          updateMeta('forexUsd', parsed);
                        }
                      }}
                      placeholder="-"
                      className="bid-sheet-cell-input w-20 text-right font-num text-[11px]"
                    />
                  </div>
                </div>
              </td>
              <td colSpan={3} className="px-2 py-1 font-bold text-slate-900 bg-slate-200 readonly-cell">
                Grand Total Cost in US$
              </td>
              <td
                className="px-1.5 py-1 text-right font-num bg-slate-200 readonly-cell whitespace-nowrap"
                data-testid="oe-grand-total-usd"
              >
                {formatUsd(evaluation.oeGrandTotalUsd)}
              </td>
              {bidCase.vendors.map((vendor) => {
                const isWinnerCol = singleWinnerId === vendor.id;
                const vt = evaluation.vendorTotals[vendor.id];
                return (
                  <React.Fragment key={`ppn-${vendor.id}`}>
                    <td
                      className={`px-1.5 py-1 text-center ${
                        isWinnerCol ? 'bg-[#FEF08A] winner-col-cell' : 'bg-slate-200 readonly-cell'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="whitespace-nowrap">PPN {bidCase.taxRatePercent}%</span>
                        <span className="text-[10px]">IDR</span>
                      </div>
                    </td>
                    <td
                      className={`px-1.5 py-1 text-right font-num whitespace-nowrap ${
                        isWinnerCol ? 'bg-[#FEF08A] winner-col-cell' : 'bg-slate-200 readonly-cell'
                      }`}
                      data-testid={`vendor-ppn-${vendor.id}`}
                    >
                      {formatIdr(vt?.ppn ?? 0)}
                    </td>
                  </React.Fragment>
                );
              })}
            </tr>

            {/* Financial Summary & FOREX Block — Row 3 (TOTAL & EUR/FOB) */}
            <tr className="font-bold">
              <td colSpan={2} className="px-2 py-1 font-normal bg-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold whitespace-nowrap">1 EUR =</span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-semibold">IDR</span>
                    <CurrencyCellInput
                      ariaLabel="1 EUR ="
                      value={bidCase.forexEur ? String(bidCase.forexEur) : ''}
                      onChange={(raw) => {
                        const trimmed = raw.trim();
                        if (!trimmed) {
                          updateMeta('forexEur', 0);
                          return;
                        }
                        const parsed = parseNumericCurrency(trimmed);
                        if (parsed !== null && parsed >= 0) {
                          updateMeta('forexEur', parsed);
                        }
                      }}
                      placeholder="-"
                      className="bid-sheet-cell-input w-20 text-right font-num text-[11px]"
                    />
                  </div>
                </div>
              </td>
              <td
                colSpan={2}
                className="px-2 py-1 font-bold tracking-wider whitespace-nowrap bg-slate-200 readonly-cell"
              >
                F O B
              </td>
              <td colSpan={2} className="px-1.5 py-1 font-normal bg-white">
                <input
                  type="text"
                  aria-label="FOB terms"
                  value={bidCase.fob}
                  onChange={(e) => updateMeta('fob', e.target.value)}
                  placeholder="Franco Site"
                  className="bid-sheet-cell-input text-[11px]"
                />
              </td>
              {bidCase.vendors.map((vendor) => {
                const isWinnerCol = singleWinnerId === vendor.id;
                const vt = evaluation.vendorTotals[vendor.id];
                return (
                  <React.Fragment key={`tot-${vendor.id}`}>
                    <td
                      className={`px-1.5 py-1 text-center font-bold ${
                        isWinnerCol
                          ? 'bg-[#FEF08A] winner-col-cell'
                          : 'bg-slate-300/75 readonly-cell'
                      }`}
                    >
                      TOTAL
                    </td>
                    <td
                      className={`px-1.5 py-1 text-right font-num font-bold whitespace-nowrap ${
                        isWinnerCol
                          ? 'bg-[#FEF08A] winner-col-cell'
                          : 'bg-slate-300/75 readonly-cell'
                      }`}
                      data-testid={`vendor-total-${vendor.id}`}
                    >
                      {formatIdr(vt?.total ?? 0)}
                    </td>
                  </React.Fragment>
                );
              })}
            </tr>

            {/* Optional Screen-Only Variance Comparison Row */}
            {showVariance && (
              <tr className="no-print bg-blue-50/50 text-[10px]">
                <td colSpan={6} className="px-2 py-1.5 font-semibold text-blue-900">
                  Negotiation Variance Analysis (Screen Only — Hidden on Print)
                </td>
                {bidCase.vendors.map((vendor) => {
                  const vt = evaluation.vendorTotals[vendor.id];
                  const vsOe = vt?.savingsVsOePct;
                  const vsInit = vt?.savingsVsInitialPct;
                  return (
                    <td key={`var-${vendor.id}`} colSpan={2} className="px-2 py-1.5 text-center font-num">
                      <div className="flex flex-col gap-0.5">
                        <span>
                          vs OE:{' '}
                          <strong
                            className={
                              vsOe !== null && vsOe >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }
                          >
                            {vsOe !== null
                              ? `${vsOe >= 0 ? 'Save ' : 'Over '}${Math.abs(vsOe).toFixed(1)}%`
                              : '-'}
                          </strong>
                        </span>
                        <span>
                          vs Initial:{' '}
                          <strong
                            className={
                              vsInit !== null && vsInit > 0 ? 'text-emerald-700' : 'text-slate-600'
                            }
                          >
                            {vsInit !== null
                              ? `${vsInit >= 0 ? '-' : '+'}${Math.abs(vsInit).toFixed(1)}%`
                              : '-'}
                          </strong>
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Decision & Justification Block */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mt-4 items-start">
        {/* Left: Vendor yang ditunjuk */}
        <div className="lg:col-span-5">
          <div className="text-[11px] font-bold text-slate-900 mb-1">
            Vendor yang ditunjuk:
          </div>
          <table className="bid-sheet-table text-[11px]">
            <thead>
              <tr className="bg-slate-100 font-bold text-center">
                <th className="py-1 px-2 w-1/2">VENDOR</th>
                <th className="py-1 px-2 w-1/2">VALUE</th>
              </tr>
            </thead>
            <tbody>
              {evaluation.awardEntries.length > 0 ? (
                evaluation.awardEntries.map((entry) => (
                  <tr key={entry.vendorId} className="bg-slate-200 readonly-cell">
                    <td className="py-1 px-2 font-medium text-center">{entry.vendorName}</td>
                    <td className="py-1 px-2 font-num whitespace-nowrap">
                      <div className="flex items-center justify-between gap-2">
                        <span>IDR</span>
                        <span data-testid={`award-value-${entry.vendorId}`}>
                          {formatIdr(entry.total)}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr className="bg-slate-200 readonly-cell">
                  <td className="py-1 px-2 text-center text-slate-600">-</td>
                  <td className="py-1 px-2 font-num">
                    <div className="flex items-center justify-between">
                      <span>IDR</span>
                      <span>-</span>
                    </div>
                  </td>
                </tr>
              )}
              <tr className="font-bold bg-slate-300/75 readonly-cell">
                <td className="py-1 px-2 text-center">TOTAL (Include PPN)</td>
                <td className="py-1 px-2 font-num whitespace-nowrap">
                  <div className="flex items-center justify-between gap-2">
                    <span>IDR</span>
                    <span data-testid="award-grand-total">
                      {formatIdr(evaluation.awardedGrandTotalInclPpn)}
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Right: Reason & Justification */}
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-bold text-slate-900">
              Reason &amp; Justification :
            </span>
            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={onAutoFillJustifications}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Sync Default</span>
              </button>
              <button
                type="button"
                onClick={addJustificationPoint}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
              >
                <Plus className="w-3 h-3" />
                <span>Add Point</span>
              </button>
            </div>
          </div>
          <ol className="space-y-1 text-[11px]">
            {bidCase.justifications.length === 0 ? (
              <li className="no-print text-[11px] italic text-slate-400 py-1">
                No justification points yet. Click &ldquo;Add Point&rdquo; or &ldquo;Sync Default&rdquo;.
              </li>
            ) : (
              bidCase.justifications.map((pt, idx) => (
                <li key={idx} className="flex items-start gap-1.5 group">
                  <span className="font-bold font-num mt-0.5 shrink-0">{idx + 1}.</span>
                  <AutoWrapCell
                    ariaLabel={`Justification point ${idx + 1}`}
                    value={pt}
                    onChange={(val) => updateJustification(idx, val)}
                    className="py-0.5 text-[11px] border-b border-transparent hover:border-slate-200 focus:border-blue-400"
                  />
                  <button
                    type="button"
                    onClick={() => removeJustificationPoint(idx)}
                    aria-label={`Remove justification point ${idx + 1}`}
                    title="Delete row"
                    className="no-print text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded p-1 shrink-0 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))
            )}
          </ol>
        </div>
      </div>

      {/* Toggleable Official Approval Signature Block */}
      {visibleApprovals.length > 0 && (
        <div className="mt-5 overflow-x-auto">
          <table className="bid-sheet-table text-[10px]">
            <tbody>
              <tr>
                {visibleApprovals.map((slot) => (
                  <td
                    key={slot.id}
                    className="align-top p-2 h-28"
                    style={{ width: `${100 / visibleApprovals.length}%` }}
                  >
                    <div className="flex flex-col justify-between h-full min-h-[92px]">
                      <div className="leading-snug">
                        <div className="italic text-slate-800">{slot.conditionLabel}</div>
                        <div className="font-semibold text-slate-900">{slot.roleTitle}</div>
                      </div>
                      <div className="pt-6 space-y-0.5">
                        <input
                          type="text"
                          aria-label={`Approver name for ${slot.roleTitle}`}
                          value={slot.name}
                          onChange={(e) => updateApprovalSlot(slot.id, 'name', e.target.value)}
                          className="bid-sheet-cell-input text-[10px] font-medium text-slate-900"
                        />
                        <input
                          type="text"
                          aria-label={`Approval date for ${slot.roleTitle}`}
                          value={slot.dateLabel}
                          onChange={(e) => updateApprovalSlot(slot.id, 'dateLabel', e.target.value)}
                          className="bid-sheet-cell-input text-[10px] text-slate-600"
                        />
                      </div>
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Incomplete / Unclear Vendor Confirmation Modal */}
      {pendingVendorWarning && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="incomplete-vendor-warning-title"
          data-testid="incomplete-vendor-warning-modal"
        >
          <div className="bg-white border border-slate-200 rounded-md shadow-xl max-w-md w-full p-5 text-slate-900">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="incomplete-vendor-warning-title"
                  className="text-sm font-bold text-slate-900"
                >
                  Select incomplete vendor?
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  <strong>{pendingVendorWarning.vendorName}</strong> has unresolved bid issues:
                </p>
                <ul className="mt-2 space-y-1 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2 list-disc list-inside">
                  {pendingVendorWarning.reasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-slate-500 mt-2">
                  Only items with valid numeric quotes will be awarded to this vendor; unquoted items will remain unawarded or stay with their current vendor.
                </p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingVendorWarning(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingVendorWarning.vendorId;
                  setPendingVendorWarning(null);
                  applyVendorAllItemsToggle(targetId);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded"
              >
                Select Anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
