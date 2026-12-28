import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  AppView,
  BidCase,
  SignatureMode,
  VendorDirectoryEntry,
  WorkflowStage,
} from './types/bid';
import { buildDefaultJustifications, computeEvaluation } from './utils/calculations';
import {
  createBlankBidCase,
  createSampleBidCase,
  DEFAULT_VENDOR_DIRECTORY,
} from './utils/sampleData';
import {
  deleteCaseFromStorage,
  deleteVendorDirectoryEntry,
  getActiveCaseId,
  loadAllCases,
  loadSettings,
  loadVendorDirectory,
  saveCaseToStorage,
  saveSettings,
  saveVendorDirectoryEntry,
  setActiveCaseId,
} from './utils/storage';
import { exportBidCaseToExcel } from './utils/exportExcel';
import { exportBidCaseToPdf } from './utils/exportPdf';
import { TopBar } from './components/TopBar';
import { StageBanner } from './components/StageBanner';
import { BidSheet } from './components/BidSheet';
import { VendorDirectoryPage } from './components/VendorDirectoryPage';
import { AiCopilotDrawer, type CopilotTab } from './components/AiCopilotDrawer';
import { CaseLibraryModal } from './components/CaseLibraryModal';
import { SettingsModal } from './components/SettingsModal';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [cases, setCases] = useState<BidCase[]>([]);
  const [activeCase, setActiveCase] = useState<BidCase>(() => createSampleBidCase());
  const [vendorDirectory, setVendorDirectory] = useState<VendorDirectoryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('workspace');
  const [activeStage, setActiveStage] = useState<WorkflowStage>(1);
  const [showVariance, setShowVariance] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotTab, setCopilotTab] = useState<CopilotTab>('parse');
  const [focusedVendorId, setFocusedVendorId] = useState<string | undefined>(undefined);

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedIndicator, setSavedIndicator] = useState('Local-first');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Hydrate saved cases & vendor directory from IndexedDB / localStorage on mount
  useEffect(() => {
    let mounted = true;
    Promise.all([loadAllCases(), loadVendorDirectory()]).then(async ([loadedCases, loadedVendors]) => {
      if (!mounted) return;
      if (loadedCases.length === 0) {
        const sample = createSampleBidCase();
        await saveCaseToStorage(sample);
        setActiveCaseId(sample.id);
        setCases([sample]);
        setActiveCase(sample);
      } else {
        const lastId = getActiveCaseId();
        const found = loadedCases.find((c) => c.id === lastId) || loadedCases[0];
        setCases(loadedCases);
        setActiveCase(found);
        setActiveCaseId(found.id);
      }

      if (loadedVendors.length === 0) {
        for (const entry of DEFAULT_VENDOR_DIRECTORY) {
          await saveVendorDirectoryEntry(entry);
        }
        setVendorDirectory(DEFAULT_VENDOR_DIRECTORY);
      } else {
        setVendorDirectory(loadedVendors);
      }

      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Auto-save active case changes to IndexedDB / localStorage
  const persistCase = useCallback((updated: BidCase) => {
    setSavedIndicator('Saving...');
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(async () => {
      const stamped = { ...updated, updatedAt: new Date().toISOString() };
      await saveCaseToStorage(stamped);
      setCases((prev) => {
        const idx = prev.findIndex((c) => c.id === stamped.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = stamped;
          return copy.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        }
        return [stamped, ...prev];
      });
      setSavedIndicator('Saved locally');
    }, 250);
  }, []);

  const handleUpdateCase = useCallback(
    (updater: (prev: BidCase) => BidCase) => {
      setActiveCase((prev) => {
        const next = updater(prev);
        if (hydrated) {
          persistCase(next);
        }
        return next;
      });
    },
    [hydrated, persistCase]
  );

  const evaluation = useMemo(() => computeEvaluation(activeCase), [activeCase]);

  const handleSelectStage = (stage: WorkflowStage) => {
    setActiveView('workspace');
    setActiveStage(stage);
    if (stage === 2) {
      setCopilotTab('award');
      setCopilotOpen(true);
    }
  };

  const handleSaveVendorDirectoryEntry = async (entry: VendorDirectoryEntry) => {
    await saveVendorDirectoryEntry(entry);
    setVendorDirectory((prev) => {
      const idx = prev.findIndex((v) => v.id === entry.id);
      const next = idx >= 0 ? prev.map((v) => (v.id === entry.id ? entry : v)) : [entry, ...prev];
      return next.sort((a, b) => a.vendorName.localeCompare(b.vendorName));
    });
    showToast(`Saved vendor "${entry.vendorName}" to local directory.`);
  };

  const handleDeleteVendorDirectoryEntry = async (id: string) => {
    const target = vendorDirectory.find((v) => v.id === id);
    await deleteVendorDirectoryEntry(id);
    setVendorDirectory((prev) => prev.filter((v) => v.id !== id));
    showToast(`Removed vendor${target ? ` "${target.vendorName}"` : ''} from directory.`);
  };

  const handleAddDirectoryVendorToSheet = (
    entry: VendorDirectoryEntry,
    switchToWorkspace = false
  ) => {
    const newVendorId = `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    handleUpdateCase((prev) => ({
      ...prev,
      vendors: [
        ...prev.vendors,
        {
          id: newVendorId,
          name: entry.vendorName,
          contactPerson: entry.pic,
          email: entry.vendorMail,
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
        },
      ],
      items: prev.items.map((it) => ({
        ...it,
        quotes: {
          ...it.quotes,
          [newVendorId]: { unitPrice: '' },
        },
      })),
    }));
    if (switchToWorkspace) {
      setActiveView('workspace');
      setActiveStage(1);
    }
    showToast(`Added "${entry.vendorName}" to active Bid Sheet.`);
  };

  const handleOpenCopilotTab = (tab: CopilotTab, vendorId?: string) => {
    setCopilotTab(tab);
    if (vendorId) setFocusedVendorId(vendorId);
    setCopilotOpen(true);
  };

  const handleSnapshotInitialPrices = () => {
    handleUpdateCase((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        const nextQuotes = { ...it.quotes };
        prev.vendors.forEach((v) => {
          const cur = nextQuotes[v.id] || { unitPrice: '' };
          nextQuotes[v.id] = {
            ...cur,
            initialUnitPrice: cur.unitPrice,
          };
        });
        return { ...it, quotes: nextQuotes };
      }),
    }));
    showToast('Current unit prices locked as Initial Bid baseline.');
  };

  const handleAutoFillJustifications = () => {
    handleUpdateCase((prev) => ({
      ...prev,
      justifications: buildDefaultJustifications(prev, evaluation),
    }));
    showToast('Reason & Justification synced with selected winner.');
  };

  const handleLoadSample = async () => {
    const sample = createSampleBidCase();
    await saveCaseToStorage(sample);
    setActiveCase(sample);
    setActiveCaseId(sample.id);
    setCases((prev) => {
      const rest = prev.filter((c) => c.id !== sample.id);
      return [sample, ...rest];
    });
    setSavedIndicator('Saved locally');
    showToast('Loaded APD Lab sample procurement case (4 items, 3 vendors, NQ & PPN 11%).');
  };

  const handleCreateBlank = async () => {
    const blank = createBlankBidCase(settings.defaultTaxRate);
    await saveCaseToStorage(blank);
    setActiveCase(blank);
    setActiveCaseId(blank.id);
    setCases((prev) => [blank, ...prev]);
    setActiveStage(1);
    setSavedIndicator('Saved locally');
    showToast('Created new blank bidding case.');
  };

  const handleSelectCase = (bidCase: BidCase) => {
    setActiveCase(bidCase);
    setActiveCaseId(bidCase.id);
    setSavedIndicator('Saved locally');
  };

  const handleDuplicateCase = async (bidCase: BidCase) => {
    const now = new Date().toISOString();
    const copy: BidCase = {
      ...JSON.parse(JSON.stringify(bidCase)),
      id: `case-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      subject: `${bidCase.subject || 'Untitled'} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    await saveCaseToStorage(copy);
    setCases((prev) => [copy, ...prev]);
    setActiveCase(copy);
    setActiveCaseId(copy.id);
    showToast('Duplicated bidding case locally.');
  };

  const handleDeleteCase = async (caseId: string) => {
    await deleteCaseFromStorage(caseId);
    const remaining = cases.filter((c) => c.id !== caseId);
    if (remaining.length === 0) {
      const fresh = createBlankBidCase(settings.defaultTaxRate);
      await saveCaseToStorage(fresh);
      setCases([fresh]);
      setActiveCase(fresh);
      setActiveCaseId(fresh.id);
    } else {
      setCases(remaining);
      if (activeCase.id === caseId) {
        setActiveCase(remaining[0]);
        setActiveCaseId(remaining[0].id);
      }
    }
    showToast('Deleted bidding case from local storage.');
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    showToast('Settings saved locally.');
  };

  const handleUpdateSignatureMode = (mode: SignatureMode) => {
    const next = { ...settings, signatureMode: mode };
    setSettings(next);
    saveSettings(next);
  };

  const handleExportExcel = async () => {
    try {
      await exportBidCaseToExcel(activeCase, evaluation, settings);
      showToast('Exported Excel workbook (.xlsx) with formulas.');
    } catch (err) {
      showToast(err instanceof Error ? `Excel export error: ${err.message}` : 'Excel export failed.');
    }
  };

  const handleExportPdf = () => {
    try {
      exportBidCaseToPdf(activeCase, evaluation, settings);
      showToast('Exported A4 Landscape PDF.');
    } catch (err) {
      showToast(err instanceof Error ? `PDF export error: ${err.message}` : 'PDF export failed.');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        activeStage={activeStage}
        onSelectStage={handleSelectStage}
        onOpenLibrary={() => setLibraryOpen(true)}
        onLoadSample={handleLoadSample}
        onExportExcel={handleExportExcel}
        onExportPdf={handleExportPdf}
        onPrint={handlePrint}
        onOpenSettings={() => setSettingsOpen(true)}
        copilotOpen={copilotOpen}
        onToggleCopilot={() => setCopilotOpen((o) => !o)}
        savedIndicator={savedIndicator}
        vendorDirectoryCount={vendorDirectory.length}
      />

      {activeView === 'vendors' ? (
        <VendorDirectoryPage
          vendors={vendorDirectory}
          activeSheetVendorNames={activeCase.vendors.map((v) => v.name)}
          onSaveVendor={handleSaveVendorDirectoryEntry}
          onDeleteVendor={handleDeleteVendorDirectoryEntry}
          onAddVendorToSheet={(entry) => handleAddDirectoryVendorToSheet(entry, true)}
          onBackToSheet={() => setActiveView('workspace')}
        />
      ) : (
        /* Main Split Workspace: Official Bid Sheet + Collapsible AI Copilot Drawer */
        <div className="flex-1 flex flex-col lg:flex-row min-w-0">
          <main className="flex-1 min-w-0 p-4 sm:p-5 print:p-0">
            <div className="max-w-[1440px] mx-auto">
              <StageBanner
                stage={activeStage}
                bidCase={activeCase}
                evaluation={evaluation}
                settings={settings}
                showVariance={showVariance}
                onToggleVariance={() => setShowVariance((v) => !v)}
                onSnapshotInitialPrices={handleSnapshotInitialPrices}
                onUpdateCase={handleUpdateCase}
                onUpdateSignatureMode={handleUpdateSignatureMode}
                onOpenCopilotTab={handleOpenCopilotTab}
              />

              <BidSheet
                bidCase={activeCase}
                evaluation={evaluation}
                settings={settings}
                showVariance={showVariance}
                vendorDirectory={vendorDirectory}
                onAddDirectoryVendor={(entry) => handleAddDirectoryVendorToSheet(entry, false)}
                onUpdateCase={handleUpdateCase}
                onAutoFillJustifications={handleAutoFillJustifications}
              />
            </div>
          </main>

          <AiCopilotDrawer
            open={copilotOpen}
            activeTab={copilotTab}
            onChangeTab={setCopilotTab}
            onClose={() => setCopilotOpen(false)}
            onOpenSettings={() => setSettingsOpen(true)}
            bidCase={activeCase}
            evaluation={evaluation}
            settings={settings}
            focusedVendorId={focusedVendorId}
            onUpdateCase={handleUpdateCase}
          />
        </div>
      )}

      {/* Modals */}
      <CaseLibraryModal
        open={libraryOpen}
        cases={cases}
        activeCaseId={activeCase.id}
        onClose={() => setLibraryOpen(false)}
        onSelectCase={handleSelectCase}
        onCreateBlank={handleCreateBlank}
        onLoadSample={handleLoadSample}
        onDuplicateCase={handleDuplicateCase}
        onDeleteCase={handleDeleteCase}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
      />

      {/* Subtle Action Feedback Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2 rounded-md shadow-lg"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
