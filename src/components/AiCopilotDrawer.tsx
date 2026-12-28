import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  FileUp,
  Loader2,
  Mail,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppSettings, BidCase, EvaluationSummary } from '../types/bid';
import {
  buildAwardEmailTemplate,
  buildDefaultJustifications,
  buildRegretEmailTemplate,
} from '../utils/calculations';
import {
  draftNegotiationEmailWithAi,
  generateJustificationWithAi,
  parseQuotationWithAi,
  polishAwardEmailWithAi,
  type ParsedQuotationResponse,
} from '../utils/aiClient';

export type CopilotTab = 'parse' | 'negotiate' | 'justify' | 'award';

interface AiCopilotDrawerProps {
  open: boolean;
  activeTab: CopilotTab;
  onChangeTab: (tab: CopilotTab) => void;
  onClose: () => void;
  onOpenSettings: () => void;
  bidCase: BidCase;
  evaluation: EvaluationSummary;
  settings: AppSettings;
  focusedVendorId?: string;
  onUpdateCase: (updater: (prev: BidCase) => BidCase) => void;
}

export const AiCopilotDrawer: React.FC<AiCopilotDrawerProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  onOpenSettings,
  bidCase,
  evaluation,
  settings,
  focusedVendorId,
  onUpdateCase,
}) => {
  // Tab 1: Parser state
  const [parseVendorId, setParseVendorId] = useState<string>(bidCase.vendors[0]?.id || '');
  const [parseText, setParseText] = useState('');
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);
  const [parseLoading, setParseLoading] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsePreview, setParsePreview] = useState<ParsedQuotationResponse | null>(null);
  const [parseAppliedMsg, setParseAppliedMsg] = useState<string | null>(null);

  // Tab 2: Negotiation state
  const [negVendorId, setNegVendorId] = useState<string>(
    focusedVendorId || bidCase.vendors[0]?.id || ''
  );
  const [negLang, setNegLang] = useState<'id' | 'en'>('id');
  const [negRoundLabel, setNegRoundLabel] = useState('Round 1');
  const [negGoalNote, setNegGoalNote] = useState('');
  const [negLoading, setNegLoading] = useState(false);
  const [negError, setNegError] = useState<string | null>(null);
  const [negSubject, setNegSubject] = useState('');
  const [negBody, setNegBody] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Tab 3: Justification state
  const [justLang, setJustLang] = useState<'id' | 'en'>('id');
  const [justLoading, setJustLoading] = useState(false);
  const [justError, setJustError] = useState<string | null>(null);
  const [justDraftPoints, setJustDraftPoints] = useState<string[]>([]);
  const [justApplied, setJustApplied] = useState(false);

  // Tab 4: Award / Regret email state
  const [emailKind, setEmailKind] = useState<'award' | 'regret'>('award');
  const [awardLang, setAwardLang] = useState<'id' | 'en'>('id');
  const [awardVendorId, setAwardVendorId] = useState<string>(
    bidCase.selectedWinnerId || bidCase.vendors[0]?.id || ''
  );
  const [awardSubject, setAwardSubject] = useState('');
  const [awardBody, setAwardBody] = useState('');
  const [awardPolishing, setAwardPolishing] = useState(false);
  const [awardError, setAwardError] = useState<string | null>(null);

  useEffect(() => {
    if (focusedVendorId) {
      setNegVendorId(focusedVendorId);
    }
  }, [focusedVendorId]);

  useEffect(() => {
    if (!bidCase.vendors.some((v) => v.id === parseVendorId) && bidCase.vendors[0]) {
      setParseVendorId(bidCase.vendors[0].id);
    }
    if (!bidCase.vendors.some((v) => v.id === negVendorId) && bidCase.vendors[0]) {
      setNegVendorId(bidCase.vendors[0].id);
    }
  }, [bidCase.vendors, parseVendorId, negVendorId]);

  const winnerVendorIds = useMemo(
    () => new Set(evaluation.awardEntries.map((e) => e.vendorId)),
    [evaluation.awardEntries]
  );

  const awardCandidateVendors = useMemo(() => {
    if (emailKind === 'award') {
      const winners = bidCase.vendors.filter((v) => winnerVendorIds.has(v.id));
      return winners.length > 0 ? winners : bidCase.vendors;
    }
    const nonWinners = bidCase.vendors.filter((v) => !winnerVendorIds.has(v.id));
    return nonWinners.length > 0 ? nonWinners : bidCase.vendors;
  }, [bidCase.vendors, emailKind, winnerVendorIds]);

  useEffect(() => {
    const target =
      awardCandidateVendors.find((v) => v.id === awardVendorId) || awardCandidateVendors[0];
    if (!target) return;
    if (target.id !== awardVendorId) {
      setAwardVendorId(target.id);
    }
    const draft =
      emailKind === 'award'
        ? buildAwardEmailTemplate(bidCase, evaluation, target, awardLang)
        : buildRegretEmailTemplate(bidCase, target, awardLang);
    setAwardSubject(draft.subject);
    setAwardBody(draft.body);
    setAwardError(null);
  }, [awardCandidateVendors, awardVendorId, emailKind, awardLang, bidCase, evaluation]);

  if (!open) return null;

  const copyToClipboard = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored if clipboard denied
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : '';
      setAttachedFile({
        name: file.name,
        mimeType: file.type || 'text/plain',
        base64,
      });
      // For plain text / CSV files, also populate the textarea preview so Ollama works seamlessly
      if (
        file.type.startsWith('text/') ||
        file.name.endsWith('.csv') ||
        file.name.endsWith('.txt')
      ) {
        try {
          const decoded = atob(base64);
          setParseText(decoded);
        } catch {
          // ignore
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunParser = async () => {
    setParseError(null);
    setParseAppliedMsg(null);
    setParseLoading(true);
    try {
      const result = await parseQuotationWithAi(settings, {
        text: parseText,
        fileBase64: attachedFile?.base64,
        fileMimeType: attachedFile?.mimeType,
        fileName: attachedFile?.name,
        items: bidCase.items.map((it) => ({
          id: it.id,
          description: it.description,
          qty: it.qtyOrder,
          unit: it.unit,
        })),
      });
      setParsePreview(result);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse quotation.');
    } finally {
      setParseLoading(false);
    }
  };

  const handleApplyParsedQuotation = () => {
    if (!parsePreview || !parseVendorId) return;
    const quoteMap = new Map(parsePreview.itemQuotes.map((q) => [q.itemId, q.unitPrice]));

    onUpdateCase((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) => {
        if (v.id !== parseVendorId) return v;
        return {
          ...v,
          name: parsePreview.vendorName?.trim() ? parsePreview.vendorName.trim() : v.name,
          terms: {
            note: parsePreview.terms.note || v.terms.note,
            deliveryDate: parsePreview.terms.deliveryDate || v.terms.deliveryDate,
            termOfPayment: parsePreview.terms.termOfPayment || v.terms.termOfPayment,
            discount: parsePreview.terms.discount || v.terms.discount,
            warranty: parsePreview.terms.warranty || v.terms.warranty,
            validityOffers: parsePreview.terms.validityOffers || v.terms.validityOffers,
            transportationCosts:
              parsePreview.terms.transportationCosts || v.terms.transportationCosts,
          },
        };
      }),
      items: prev.items.map((it) => {
        const extracted = quoteMap.get(it.id);
        if (extracted === undefined) return it;
        return {
          ...it,
          quotes: {
            ...it.quotes,
            [parseVendorId]: {
              unitPrice: extracted,
              initialUnitPrice: extracted,
            },
          },
        };
      }),
    }));

    setParseAppliedMsg('Extracted quotation prices and commercial terms applied to the sheet.');
  };

  const handleDraftNegotiation = async () => {
    const targetVendor = bidCase.vendors.find((v) => v.id === negVendorId);
    if (!targetVendor) return;
    setNegError(null);
    setNegLoading(true);
    try {
      const draft = await draftNegotiationEmailWithAi(settings, bidCase, evaluation, targetVendor, {
        language: negLang,
        roundLabel: negRoundLabel,
        targetDiscountNote: negGoalNote,
      });
      setNegSubject(draft.subject);
      setNegBody(draft.body);
    } catch (err) {
      setNegError(err instanceof Error ? err.message : 'Failed to draft negotiation email.');
    } finally {
      setNegLoading(false);
    }
  };

  const handleGenerateJustification = async () => {
    setJustError(null);
    setJustApplied(false);
    setJustLoading(true);
    try {
      const points = await generateJustificationWithAi(settings, bidCase, evaluation, justLang);
      if (points.length === 0) {
        throw new Error('AI returned no justification points. Please try again.');
      }
      setJustDraftPoints(points);
    } catch (err) {
      setJustError(err instanceof Error ? err.message : 'Failed to generate justifications.');
    } finally {
      setJustLoading(false);
    }
  };

  const handlePolishAwardEmail = async () => {
    setAwardError(null);
    setAwardPolishing(true);
    try {
      const refined = await polishAwardEmailWithAi(
        settings,
        emailKind,
        { subject: awardSubject, body: awardBody },
        awardLang
      );
      setAwardSubject(refined.subject);
      setAwardBody(refined.body);
    } catch (err) {
      setAwardError(err instanceof Error ? err.message : 'Failed to refine email with AI.');
    } finally {
      setAwardPolishing(false);
    }
  };

  const selectedAwardVendor = bidCase.vendors.find((v) => v.id === awardVendorId);
  const selectedNegVendor = bidCase.vendors.find((v) => v.id === negVendorId);

  const buildMailtoHref = (email: string, subject: string, body: string) =>
    `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <aside
      aria-label="AI Copilot Drawer"
      className="no-print w-full lg:w-[375px] shrink-0 bg-white border-l border-slate-200 flex flex-col h-[calc(100vh-105px)] sticky top-[105px]"
    >
      {/* Drawer Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Sparkles className="w-4 h-4 text-blue-700" />
            <span>SCM AI Copilot</span>
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {settings.aiProvider === 'gemini'
              ? `Google Gemini · ${settings.geminiModel}`
              : `Local Ollama · ${settings.ollamaModel}`}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Configure AI Provider"
            title="Configure AI Provider"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Copilot"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Tool Tabs */}
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50">
        <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-200/70 rounded-md" role="tablist">
          {(
            [
              ['parse', 'Parse'],
              ['negotiate', 'Negotiate'],
              ['justify', 'Justify'],
              ['award', 'Award'],
            ] as Array<[CopilotTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => onChangeTab(id)}
              className={`px-2 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'bg-white text-blue-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* TAB 1: QUOTATION PARSER */}
        {activeTab === 'parse' && (
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-slate-900 text-xs">AI Quotation Parser</h3>
              <p className="text-slate-600 mt-0.5 leading-relaxed">
                Paste a vendor email/table or upload a PDF, CSV, or screenshot to extract unit prices,{' '}
                <strong className="font-num">NQ</strong> items, and commercial terms directly into the selected vendor column.
              </p>
            </div>

            <div>
              <label htmlFor="parse-vendor-target" className="block font-semibold text-slate-700 mb-1">
                Target Vendor Column
              </label>
              <select
                id="parse-vendor-target"
                value={parseVendorId}
                onChange={(e) => setParseVendorId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
              >
                {bidCase.vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="parse-file-input" className="block font-semibold text-slate-700 mb-1">
                Upload Quotation File (PDF, Image, CSV, TXT)
              </label>
              <label
                htmlFor="parse-file-input"
                className="flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 hover:border-blue-400 rounded-md bg-slate-50 cursor-pointer text-slate-700 transition-colors"
              >
                <FileUp className="w-4 h-4 text-blue-700" />
                <span className="truncate">
                  {attachedFile ? attachedFile.name : 'Choose PDF, image, CSV, or TXT file'}
                </span>
                <input
                  id="parse-file-input"
                  type="file"
                  accept=".pdf,.txt,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              {attachedFile && (
                <button
                  type="button"
                  onClick={() => setAttachedFile(null)}
                  className="mt-1 text-[11px] text-rose-600 hover:underline"
                >
                  Remove attached file
                </button>
              )}
            </div>

            <div>
              <label htmlFor="parse-raw-text" className="block font-semibold text-slate-700 mb-1">
                Or Paste Vendor Quotation Email / Table
              </label>
              <textarea
                id="parse-raw-text"
                rows={6}
                value={parseText}
                onChange={(e) => setParseText(e.target.value)}
                placeholder="Paste quotation email text, item unit prices, delivery time, payment term, warranty, etc..."
                className="w-full p-2.5 border border-slate-300 rounded-md text-xs font-sans focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              />
            </div>

            <button
              type="button"
              onClick={handleRunParser}
              disabled={parseLoading || (!parseText.trim() && !attachedFile)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors"
            >
              {parseLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{parseLoading ? 'Extracting Quotation...' : 'Extract with AI'}</span>
            </button>

            {parseError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-md text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{parseError}</span>
              </div>
            )}

            {parsePreview && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
                <div className="font-semibold text-slate-900">
                  Extraction Preview {parsePreview.vendorName ? `— ${parsePreview.vendorName}` : ''}
                </div>
                {parsePreview.summary && (
                  <p className="text-[11px] text-slate-600">{parsePreview.summary}</p>
                )}
                <div className="space-y-1 max-h-36 overflow-y-auto border-t border-slate-200 pt-2">
                  {parsePreview.itemQuotes.map((q) => {
                    const matched = bidCase.items.find((i) => i.id === q.itemId);
                    return (
                      <div key={q.itemId} className="flex justify-between gap-2 text-[11px]">
                        <span className="truncate text-slate-700">
                          {matched?.description || q.itemId}
                        </span>
                        <span className="font-num font-semibold text-slate-900 shrink-0">
                          {q.unitPrice}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleApplyParsedQuotation}
                  className="w-full py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                >
                  Apply to Vendor Column
                </button>
                {parseAppliedMsg && (
                  <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>{parseAppliedMsg}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: NEGOTIATION EMAIL DRAFTER */}
        {activeTab === 'negotiate' && (
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-slate-900 text-xs">AI Negotiation Email Drafter</h3>
              <p className="text-slate-600 mt-0.5 leading-relaxed">
                Compares the vendor&rsquo;s quote against OE budget and market benchmark without disclosing rival vendor names.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="neg-draft-vendor" className="block font-semibold text-slate-700 mb-1">
                  Target Vendor
                </label>
                <select
                  id="neg-draft-vendor"
                  value={negVendorId}
                  onChange={(e) => setNegVendorId(e.target.value)}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                >
                  {bidCase.vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="neg-draft-lang" className="block font-semibold text-slate-700 mb-1">
                  Language
                </label>
                <select
                  id="neg-draft-lang"
                  value={negLang}
                  onChange={(e) => setNegLang(e.target.value as 'id' | 'en')}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                >
                  <option value="id">Bahasa Indonesia</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="neg-round-lbl" className="block font-semibold text-slate-700 mb-1">
                  Round
                </label>
                <input
                  id="neg-round-lbl"
                  type="text"
                  value={negRoundLabel}
                  onChange={(e) => setNegRoundLabel(e.target.value)}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs"
                />
              </div>
              <div>
                <label htmlFor="neg-goal" className="block font-semibold text-slate-700 mb-1">
                  Target / Focus (Optional)
                </label>
                <input
                  id="neg-goal"
                  type="text"
                  value={negGoalNote}
                  onChange={(e) => setNegGoalNote(e.target.value)}
                  placeholder="e.g. 8% reduction + 1 week delivery"
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleDraftNegotiation}
              disabled={negLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md"
            >
              {negLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{negLoading ? 'Drafting Email...' : 'Draft Negotiation Email'}</span>
            </button>

            {negError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-md text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{negError}</span>
              </div>
            )}

            {(negSubject || negBody) && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Subject</label>
                  <input
                    type="text"
                    value={negSubject}
                    onChange={(e) => setNegSubject(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Body</label>
                  <textarea
                    rows={10}
                    value={negBody}
                    onChange={(e) => setNegBody(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-md text-xs leading-relaxed"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard('neg', `Subject: ${negSubject}\n\n${negBody}`)
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md"
                  >
                    {copiedKey === 'neg' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'neg' ? 'Copied' : 'Copy Email'}</span>
                  </button>
                  <a
                    href={buildMailtoHref(selectedNegVendor?.email || '', negSubject, negBody)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Mail Client</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: JUSTIFICATION GENERATOR */}
        {activeTab === 'justify' && (
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-slate-900 text-xs">
                Reason &amp; Justification Generator
              </h3>
              <p className="text-slate-600 mt-0.5 leading-relaxed">
                Draft audit-ready numbered justification points for the official Bid Analysis bottom box.
              </p>
            </div>

            <div>
              <label htmlFor="just-lang" className="block font-semibold text-slate-700 mb-1">
                Language
              </label>
              <select
                id="just-lang"
                value={justLang}
                onChange={(e) => setJustLang(e.target.value as 'id' | 'en')}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
              >
                <option value="id">Bahasa Indonesia (Official Form Standard)</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleGenerateJustification}
                disabled={justLoading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md"
              >
                {justLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{justLoading ? 'Generating...' : 'Generate with AI'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setJustDraftPoints(buildDefaultJustifications(bidCase, evaluation));
                  setJustApplied(false);
                }}
                className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md"
              >
                Use Standard Template
              </button>
            </div>

            {justError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-md text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{justError}</span>
              </div>
            )}

            {justDraftPoints.length > 0 && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
                <div className="font-semibold text-slate-900">Drafted Justification Points</div>
                <ol className="space-y-1.5 list-decimal list-inside text-slate-700 leading-relaxed">
                  {justDraftPoints.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ol>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateCase((prev) => ({ ...prev, justifications: justDraftPoints }));
                    setJustApplied(true);
                  }}
                  className="w-full py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                >
                  Apply to Official Sheet
                </button>
                {justApplied && (
                  <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>Updated Reason &amp; Justification on the sheet.</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: AWARD & REGRET EMAIL COMPOSER */}
        {activeTab === 'award' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 text-xs">Award &amp; Regret Email Composer</h3>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setEmailKind('award')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-sm ${
                    emailKind === 'award'
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Award PO
                </button>
                <button
                  type="button"
                  onClick={() => setEmailKind('regret')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-sm ${
                    emailKind === 'regret'
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Regret Email
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="award-recipient" className="block font-semibold text-slate-700 mb-1">
                  Recipient Vendor
                </label>
                <select
                  id="award-recipient"
                  value={awardVendorId}
                  onChange={(e) => setAwardVendorId(e.target.value)}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                >
                  {awardCandidateVendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="award-lang" className="block font-semibold text-slate-700 mb-1">
                  Language
                </label>
                <select
                  id="award-lang"
                  value={awardLang}
                  onChange={(e) => setAwardLang(e.target.value as 'id' | 'en')}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                >
                  <option value="id">Bahasa Indonesia</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="award-email-subject" className="block font-semibold text-slate-700 mb-1">
                Email Subject
              </label>
              <input
                id="award-email-subject"
                type="text"
                value={awardSubject}
                onChange={(e) => setAwardSubject(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium"
              />
            </div>

            <div>
              <label htmlFor="award-email-body" className="block font-semibold text-slate-700 mb-1">
                Email Body
              </label>
              <textarea
                id="award-email-body"
                rows={13}
                value={awardBody}
                onChange={(e) => setAwardBody(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-md text-xs font-mono leading-relaxed"
              />
            </div>

            {awardError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-md text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{awardError}</span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard('award', `Subject: ${awardSubject}\n\n${awardBody}`)
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md"
                >
                  {copiedKey === 'award' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === 'award' ? 'Copied' : 'Copy Email'}</span>
                </button>
                <a
                  href={buildMailtoHref(selectedAwardVendor?.email || '', awardSubject, awardBody)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Open in Mail Client</span>
                </a>
              </div>
              <button
                type="button"
                onClick={handlePolishAwardEmail}
                disabled={awardPolishing}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md disabled:opacity-50"
              >
                {awardPolishing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{awardPolishing ? 'Polishing...' : 'Polish Tone with AI'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
