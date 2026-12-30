import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  History,
  Mail,
  Plus,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type {
  AppSettings,
  BidCase,
  EvaluationSummary,
  SignatureMode,
  WorkflowStage,
} from '../types/bid';
import {
  computeOptimalLandedSplitAward,
  formatIdr,
  getVendorSelectionWarnings,
  parseQuoteUnitPrice,
} from '../utils/calculations';
import type { CopilotTab } from './AiCopilotDrawer';

interface StageBannerProps {
  stage: WorkflowStage;
  bidCase: BidCase;
  evaluation: EvaluationSummary;
  settings: AppSettings;
  showVariance: boolean;
  onToggleVariance: () => void;
  onSnapshotInitialPrices: () => void;
  onUpdateCase: (updater: (prev: BidCase) => BidCase) => void;
  onUpdateSignatureMode: (mode: SignatureMode) => void;
  onOpenCopilotTab: (tab: CopilotTab, vendorId?: string) => void;
}

export const StageBanner: React.FC<StageBannerProps> = ({
  stage,
  bidCase,
  evaluation,
  settings,
  showVariance,
  onToggleVariance,
  onSnapshotInitialPrices,
  onUpdateCase,
  onUpdateSignatureMode,
  onOpenCopilotTab,
}) => {
  const [showNegotiationPanel, setShowNegotiationPanel] = useState(false);
  const [selectedNegVendorId, setSelectedNegVendorId] = useState<string>(
    bidCase.vendors[0]?.id || ''
  );
  const [roundLabel, setRoundLabel] = useState('Round 1');
  const [roundNote, setRoundNote] = useState('');
  const [pendingVendorWarning, setPendingVendorWarning] = useState<{
    vendorId: string;
    vendorName: string;
    reasons: string[];
  } | null>(null);

  const activeNegVendor =
    bidCase.vendors.find((v) => v.id === selectedNegVendorId) || bidCase.vendors[0];

  const totalRoundsCount = bidCase.vendors.reduce(
    (sum, v) => sum + v.negotiationHistory.length,
    0
  );

  const handleLogNegotiationRound = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNegVendor) return;
    const vt = evaluation.vendorTotals[activeNegVendor.id];
    const snapshot: Record<string, string> = {};
    bidCase.items.forEach((it) => {
      snapshot[it.id] = it.quotes[activeNegVendor.id]?.unitPrice || '';
    });
    const timestamp = new Date().toLocaleString('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    onUpdateCase((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) =>
        v.id === activeNegVendor.id
          ? {
              ...v,
              negotiationHistory: [
                ...v.negotiationHistory,
                {
                  id: `neg-${Date.now()}`,
                  roundLabel: roundLabel.trim() || `Round ${v.negotiationHistory.length + 1}`,
                  timestamp,
                  quotedNet: vt?.net ?? 0,
                  notes: roundNote.trim() || 'Price snapshot recorded.',
                  itemUnitPrices: snapshot,
                },
              ],
            }
          : v
      ),
    }));
    setRoundNote('');
    setRoundLabel(
      activeNegVendor.negotiationHistory.length >= 1 ? 'Final Negotiated' : 'Round 1'
    );
  };

  const applyOverallVendorSelection = (targetId: string) => {
    onUpdateCase((prev) => ({
      ...prev,
      awardMode: 'overall',
      selectedWinnerId: targetId,
      items: prev.items.map((it) => {
        const parsed = parseQuoteUnitPrice(it.quotes[targetId]?.unitPrice);
        return {
          ...it,
          awardedVendorId: parsed.kind === 'number' && parsed.value > 0 ? targetId : '',
        };
      }),
    }));
  };

  const handleSelectLowestComplete = () => {
    const targetId = evaluation.lowestCompleteVendorId || evaluation.lowestOverallVendorId;
    if (!targetId) return;
    const warn = getVendorSelectionWarnings(bidCase, evaluation, targetId);
    if (warn.needsWarning) {
      const targetVendor = bidCase.vendors.find((v) => v.id === targetId);
      setPendingVendorWarning({
        vendorId: targetId,
        vendorName: targetVendor?.name || 'Selected vendor',
        reasons: warn.reasons,
      });
      return;
    }
    applyOverallVendorSelection(targetId);
  };

  const handleAutoPickLowestPerItem = () => {
    onUpdateCase((prev) => {
      const { assignments } = computeOptimalLandedSplitAward(prev);
      const nextItems = prev.items.map((it) => ({
        ...it,
        awardedVendorId: assignments[it.id] ?? '',
      }));
      const distinctWinners = new Set(nextItems.map((i) => i.awardedVendorId).filter(Boolean));
      const onlyWinner = distinctWinners.size === 1 ? [...distinctWinners][0] || '' : '';
      return {
        ...prev,
        awardMode: distinctWinners.size > 1 ? 'split' : 'overall',
        selectedWinnerId: onlyWinner || prev.selectedWinnerId,
        items: nextItems,
      };
    });
  };

  if (stage === 1) {
    const lowestTargetId = evaluation.lowestCompleteVendorId || evaluation.lowestOverallVendorId;
    const hasCompleteLowest = Boolean(evaluation.lowestCompleteVendorId);

    return (
      <section
        aria-label="Quotation Input & Bidding Controls"
        className="no-print bg-white border border-slate-200 rounded-md p-3.5 mb-4 space-y-3"
      >
        {/* Row 1: Primary Tools & Inline Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-900">Quotation Input</span>
            <span aria-hidden="true" className="text-slate-300 text-xs">
              ·
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <span>PPN %</span>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={bidCase.taxRatePercent}
                onChange={(e) =>
                  onUpdateCase((prev) => ({
                    ...prev,
                    taxRatePercent: e.target.value === '' ? 0 : Number(e.target.value),
                  }))
                }
                className="w-14 px-2 py-1 text-xs font-num border border-slate-300 rounded-sm bg-white text-right"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <span>Signatures</span>
              <select
                aria-label="Approval signature block mode"
                value={settings.signatureMode}
                onChange={(e) => onUpdateSignatureMode(e.target.value as SignatureMode)}
                className="px-2 py-1 text-xs border border-slate-300 rounded-sm bg-white text-slate-800"
              >
                <option value="full-8">8-Tier Matrix</option>
                <option value="compact-3">3-Box Compact</option>
                <option value="hidden">Hidden</option>
              </select>
            </label>
            <button
              type="button"
              onClick={onToggleVariance}
              aria-pressed={showVariance}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                showVariance
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {showVariance ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>Variance</span>
            </button>
            <button
              type="button"
              onClick={() => setShowNegotiationPanel((v) => !v)}
              aria-expanded={showNegotiationPanel}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                showNegotiationPanel
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Negotiation Log ({totalRoundsCount})</span>
              {showNegotiationPanel ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenCopilotTab('parse')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              <span>AI Parse</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCopilotTab('negotiate', activeNegVendor?.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 text-blue-700" />
              <span>AI Negotiate</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCopilotTab('justify')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 text-blue-700" />
              <span>AI Justify</span>
            </button>
          </div>
        </div>

        {/* Row 2: Live Automated Decision Evaluation & Multi-Vendor Award Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {evaluation.awardedItemIds.length === 0 ? (
              <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>No items awarded yet</span>
              </span>
            ) : evaluation.exceedsOeBudget ? (
              <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Over Awarded OE by IDR {formatIdr(Math.abs(evaluation.oeVarianceRp))}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Within OE (Saving IDR {formatIdr(evaluation.oeVarianceRp)}
                  {evaluation.oeVariancePct !== null
                    ? ` / ${evaluation.oeVariancePct.toFixed(1)}%`
                    : ''}
                  )
                </span>
              </span>
            )}

            {evaluation.unawardedItemIds.length > 0 && evaluation.awardedItemIds.length > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>
                  {evaluation.unawardedItemIds.length} of {bidCase.items.length} item
                  {bidCase.items.length === 1 ? '' : 's'} unawarded (OE compares awarded items only)
                </span>
              </span>
            )}

            <span className="text-slate-600">
              Selected Winner(s):{' '}
              <strong className="text-slate-900">
                {evaluation.awardEntries.length > 0
                  ? evaluation.awardEntries.map((e) => e.vendorName).join(' + ')
                  : 'None (check boxes in grid)'}
              </strong>
            </span>

            {evaluation.incompleteVendorIds.length > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-800">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>
                  NQ/Incomplete:{' '}
                  {bidCase.vendors
                    .filter((v) => evaluation.incompleteVendorIds.includes(v.id))
                    .map((v) => v.name)
                    .join(', ')}
                </span>
              </span>
            )}

            {evaluation.unclearTermsVendorIds.length > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-900 font-medium">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>
                  Unclear shipping/discount:{' '}
                  {bidCase.vendors
                    .filter((v) => evaluation.unclearTermsVendorIds.includes(v.id))
                    .map((v) => v.name)
                    .join(', ')}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {lowestTargetId && (
              <button
                type="button"
                onClick={handleSelectLowestComplete}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
              >
                <Trophy className="w-3 h-3" />
                <span>{hasCompleteLowest ? 'Select Lowest Complete' : 'Select Lowest (Incomplete)'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleAutoPickLowestPerItem}
              title="Optimizes item awards minimizing total landed cost (including discounts and shipping)"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md whitespace-nowrap"
            >
              <span>Best Landed Cost</span>
            </button>
            {showVariance && (
              <button
                type="button"
                onClick={onSnapshotInitialPrices}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md whitespace-nowrap"
              >
                Lock Initial Baseline
              </button>
            )}
          </div>
        </div>

        {/* Inline Confirmation Warning before selecting an incomplete / unclear vendor */}
        {pendingVendorWarning && (
          <div
            role="alertdialog"
            aria-label="Incomplete vendor warning"
            className="p-3 bg-amber-50 border border-amber-300 rounded-md flex flex-wrap items-start justify-between gap-3 text-xs text-amber-950"
          >
            <div className="space-y-1 min-w-0">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Warning: {pendingVendorWarning.vendorName} is incomplete or has unclear terms
                </span>
              </div>
              <ul className="list-disc list-inside text-[11px] text-amber-900 space-y-0.5">
                {pendingVendorWarning.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingVendorWarning(null)}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = pendingVendorWarning.vendorId;
                  setPendingVendorWarning(null);
                  applyOverallVendorSelection(id);
                }}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md"
              >
                Select Anyway
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Negotiation Tracking Drawer (inside Quotation Input) */}
        {showNegotiationPanel && activeNegVendor && (
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label htmlFor="neg-vendor-select" className="text-xs font-semibold text-slate-700">
                  Negotiation Log Vendor:
                </label>
                <select
                  id="neg-vendor-select"
                  value={activeNegVendor.id}
                  onChange={(e) => setSelectedNegVendorId(e.target.value)}
                  className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-sm bg-white"
                >
                  {bidCase.vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.negotiationHistory.length} rounds)
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => onOpenCopilotTab('negotiate', activeNegVendor.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3" />
                <span>Draft Negotiation Email for {activeNegVendor.name}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      PIC
                    </label>
                    <input
                      type="text"
                      value={activeNegVendor.contactPerson}
                      onChange={(e) =>
                        onUpdateCase((prev) => ({
                          ...prev,
                          vendors: prev.vendors.map((v) =>
                            v.id === activeNegVendor.id
                              ? { ...v, contactPerson: e.target.value }
                              : v
                          ),
                        }))
                      }
                      placeholder="PIC Name"
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Vendor Mail
                    </label>
                    <input
                      type="email"
                      value={activeNegVendor.email}
                      onChange={(e) =>
                        onUpdateCase((prev) => ({
                          ...prev,
                          vendors: prev.vendors.map((v) =>
                            v.id === activeNegVendor.id ? { ...v, email: e.target.value } : v
                          ),
                        }))
                      }
                      placeholder="sales@vendor.co.id"
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded-sm"
                    />
                  </div>
                </div>

                <form onSubmit={handleLogNegotiationRound} className="flex flex-wrap items-end gap-2">
                  <div className="w-32">
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Round
                    </label>
                    <input
                      type="text"
                      value={roundLabel}
                      onChange={(e) => setRoundLabel(e.target.value)}
                      placeholder="Round 1"
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded-sm"
                    />
                  </div>
                  <div className="flex-1 min-w-[140px]">
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Note
                    </label>
                    <input
                      type="text"
                      value={roundNote}
                      onChange={(e) => setRoundNote(e.target.value)}
                      placeholder="e.g. Agreed 5% discount"
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-sm whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Log Round</span>
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7">
                {activeNegVendor.negotiationHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    No negotiation rounds logged yet for {activeNegVendor.name}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-sm max-h-28 overflow-y-auto">
                    {activeNegVendor.negotiationHistory.map((r) => (
                      <div
                        key={r.id}
                        className="px-3 py-1.5 flex items-baseline justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900">{r.roundLabel}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-slate-600">{r.notes}</span>
                        </div>
                        <div className="shrink-0 text-right font-num text-[11px] text-slate-700">
                          <span className="font-semibold">
                            NET IDR {formatIdr(r.quotedNet ?? 0)}
                          </span>
                          <span className="ml-2 text-slate-400">{r.timestamp}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Stage 2: Award & PO Email
  return (
    <section
      aria-label="Award & PO Notification Controls"
      className="no-print bg-white border border-slate-200 rounded-md px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="space-y-0.5">
        <div className="text-xs font-bold text-slate-900">
          Award &amp; PO Notification ({evaluation.awardEntries.length}{' '}
          {evaluation.awardEntries.length === 1 ? 'Winning Vendor' : 'Winning Vendors'})
        </div>
        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {evaluation.awardEntries.length > 0 ? (
            evaluation.awardEntries.map((e) => (
              <span key={e.vendorId}>
                <strong className="text-slate-900">{e.vendorName}</strong> ({e.itemIds.length}{' '}
                {e.itemIds.length === 1 ? 'item' : 'items'} ·{' '}
                <span className="font-num font-semibold">IDR {formatIdr(e.total)}</span>)
              </span>
            ))
          ) : (
            <span className="text-amber-700 font-medium">
              No items awarded yet. Check vendor/item checkboxes in the sheet below.
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onOpenCopilotTab('award')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Compose Award &amp; Regret Emails</span>
        </button>
      </div>
    </section>
  );
};
