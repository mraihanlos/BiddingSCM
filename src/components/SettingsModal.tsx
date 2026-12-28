import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Server, ShieldCheck, X, AlertCircle } from 'lucide-react';
import type { AppSettings, SignatureMode } from '../types/bid';
import { checkGeminiStatus, testOllamaConnection } from '../utils/aiClient';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSaveSettings,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const [ollamaTesting, setOllamaTesting] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<{
    ok: boolean;
    message: string;
    models: string[];
  } | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setOllamaStatus(null);
      checkGeminiStatus().then(setGeminiReady);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleTestOllama = async () => {
    setOllamaTesting(true);
    const res = await testOllamaConnection(draft.ollamaEndpoint);
    setOllamaStatus(res);
    setOllamaTesting(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="no-print fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-xl max-h-[88vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="settings-modal-title" className="text-base font-bold text-slate-900">
              Application &amp; AI Provider Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure AI backend, official document control headers, and approval sign-off layout.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6 text-xs">
          {/* Section 1: AI Provider */}
          <div className="space-y-3">
            <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
              1. AI Provider Configuration
            </h3>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, aiProvider: 'gemini' }))}
                className={`p-3 text-left border rounded-md transition-colors ${
                  draft.aiProvider === 'gemini'
                    ? 'border-blue-600 bg-blue-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <Server className="w-3.5 h-3.5 text-blue-700" />
                  <span>Google Gemini</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Uses the app&rsquo;s managed server-side Gemini connection (supports PDF &amp; image parsing).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, aiProvider: 'ollama' }))}
                className={`p-3 text-left border rounded-md transition-colors ${
                  draft.aiProvider === 'ollama'
                    ? 'border-blue-600 bg-blue-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Local Ollama</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  100% on-premise endpoint for strictly confidential procurement pricing data.
                </p>
              </button>
            </div>

            {draft.aiProvider === 'gemini' ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
                <div className="flex items-center gap-2 text-xs">
                  {geminiReady === true ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-slate-800 font-medium">
                        Server-side Gemini connection is ready.
                      </span>
                    </>
                  ) : geminiReady === false ? (
                    <>
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="text-slate-700">
                        Configure <code className="font-num">GEMINI_API_KEY</code> in AI Studio Secrets or switch to Local Ollama.
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-500">Checking server connection...</span>
                  )}
                </div>

                <div>
                  <label htmlFor="gemini-model-select" className="block font-semibold text-slate-700 mb-1">
                    Gemini Model
                  </label>
                  <select
                    id="gemini-model-select"
                    value={draft.geminiModel}
                    onChange={(e) => setDraft((d) => ({ ...d, geminiModel: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                  >
                    <option value="gemini-4-hydrogen">Gemini 4 Flash (Recommended)</option>
                    <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Fastest)</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
                <div>
                  <label htmlFor="ollama-url" className="block font-semibold text-slate-700 mb-1">
                    Local Ollama Base URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="ollama-url"
                      type="url"
                      value={draft.ollamaEndpoint}
                      onChange={(e) => setDraft((d) => ({ ...d, ollamaEndpoint: e.target.value }))}
                      placeholder="http://localhost:11434"
                      className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-num text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleTestOllama}
                      disabled={ollamaTesting}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md whitespace-nowrap"
                    >
                      {ollamaTesting && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>Test Endpoint</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="ollama-model" className="block font-semibold text-slate-700 mb-1">
                    Ollama Model Name
                  </label>
                  <input
                    id="ollama-model"
                    type="text"
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft((d) => ({ ...d, ollamaModel: e.target.value }))}
                    placeholder="llama3.1 or qwen2.5:7b"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-num text-xs"
                  />
                </div>

                {ollamaStatus && (
                  <div
                    className={`p-2 rounded-sm text-[11px] ${
                      ollamaStatus.ok
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-900 border border-amber-200'
                    }`}
                  >
                    <div>{ollamaStatus.message}</div>
                    {ollamaStatus.models.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {ollamaStatus.models.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setDraft((d) => ({ ...d, ollamaModel: m }))}
                            className="px-2 py-0.5 bg-white border border-emerald-300 rounded-sm font-num text-[10px] hover:bg-emerald-100"
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Document Control Box */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
              2. Official Form Document Control
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="doc-company" className="block font-semibold text-slate-700 mb-1">
                  Company Wordmark
                </label>
                <input
                  id="doc-company"
                  type="text"
                  value={draft.documentControl.companyName}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      documentControl: { ...d.documentControl, companyName: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                />
              </div>
              <div>
                <label htmlFor="doc-subtitle" className="block font-semibold text-slate-700 mb-1">
                  Company Subtitle
                </label>
                <input
                  id="doc-subtitle"
                  type="text"
                  value={draft.documentControl.companySubtitle}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      documentControl: { ...d.documentControl, companySubtitle: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                />
              </div>
              <div>
                <label htmlFor="doc-formcode" className="block font-semibold text-slate-700 mb-1">
                  Form Code
                </label>
                <input
                  id="doc-formcode"
                  type="text"
                  value={draft.documentControl.formCode}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      documentControl: { ...d.documentControl, formCode: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-num text-xs"
                />
              </div>
              <div>
                <label htmlFor="doc-effdate" className="block font-semibold text-slate-700 mb-1">
                  Effective Date Label
                </label>
                <input
                  id="doc-effdate"
                  type="text"
                  value={draft.documentControl.effectiveDate}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      documentControl: { ...d.documentControl, effectiveDate: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Tax & Signatures */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
              3. Financial &amp; Sign-Off Defaults
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="default-tax" className="block font-semibold text-slate-700 mb-1">
                  Default PPN Tax Rate (%)
                </label>
                <input
                  id="default-tax"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={draft.defaultTaxRate}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, defaultTaxRate: Number(e.target.value) || 0 }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-num text-xs"
                />
              </div>
              <div>
                <label htmlFor="sig-mode-select" className="block font-semibold text-slate-700 mb-1">
                  Approval Signature Block
                </label>
                <select
                  id="sig-mode-select"
                  value={draft.signatureMode}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, signatureMode: e.target.value as SignatureMode }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                >
                  <option value="full-8">Official 8-Tier Approval Matrix</option>
                  <option value="compact-3">Compact 3-Box (Prepared / Checked / Approved)</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 rounded-md"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
          >
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};
