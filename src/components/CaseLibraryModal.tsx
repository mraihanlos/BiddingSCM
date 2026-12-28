import React, { useMemo, useState } from 'react';
import { Copy, Database, FolderOpen, Plus, Search, Trash2, X } from 'lucide-react';
import type { BidCase } from '../types/bid';
import { computeEvaluation, formatIdr } from '../utils/calculations';

interface CaseLibraryModalProps {
  open: boolean;
  cases: BidCase[];
  activeCaseId: string;
  onClose: () => void;
  onSelectCase: (bidCase: BidCase) => void;
  onCreateBlank: () => void;
  onLoadSample: () => void;
  onDuplicateCase: (bidCase: BidCase) => void;
  onDeleteCase: (caseId: string) => void;
}

export const CaseLibraryModal: React.FC<CaseLibraryModalProps> = ({
  open,
  cases,
  activeCaseId,
  onClose,
  onSelectCase,
  onCreateBlank,
  onLoadSample,
  onDuplicateCase,
  onDeleteCase,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cases;
    return cases.filter(
      (c) =>
        c.prNumber.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.vendors.some((v) => v.name.toLowerCase().includes(q))
    );
  }, [cases, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-library-title"
      className="no-print fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl max-h-[82vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="case-library-title" className="text-base font-bold text-slate-900">
              Saved Bidding Cases (Local Storage)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Stored offline in your browser&rsquo;s IndexedDB &amp; localStorage. Search by PR Number or Subject.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cases modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Create Actions */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search bidding cases by PR number or subject"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search PR Number, Subject, or Vendor..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onLoadSample();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 text-slate-500" />
              <span>Load Sample</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateBlank();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Bid Case</span>
            </button>
          </div>
        </div>

        {/* Case List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No matching bidding cases found. Create a new bid case or load the sample data.
            </div>
          ) : (
            filtered.map((c) => {
              const evalSummary = computeEvaluation(c);
              const isCurrent = c.id === activeCaseId;
              return (
                <div
                  key={c.id}
                  className={`px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors ${
                    isCurrent ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {c.subject || '(Untitled Subject)'}
                      </span>
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-blue-700">· Active</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5 font-num">
                      <span>PR: {c.prNumber || '-'}</span>
                      <span>·</span>
                      <span>{c.vendors.length} vendors</span>
                      <span>·</span>
                      <span>{c.items.length} items</span>
                      <span>·</span>
                      <span className="text-slate-700 font-medium">
                        Award: IDR {formatIdr(evalSummary.awardedGrandTotalInclPpn)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCase(c);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateCase(c)}
                      title={`Duplicate ${c.prNumber || c.subject}`}
                      aria-label={`Duplicate ${c.prNumber || c.subject}`}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-md"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCase(c.id)}
                      title={`Delete ${c.prNumber || c.subject}`}
                      aria-label={`Delete ${c.prNumber || c.subject}`}
                      className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
