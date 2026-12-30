import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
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
  DEFAULT_SETTINGS,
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
import { auth, logOut, signInWithGoogle } from './lib/firebase';
import {
  deleteBidCaseFromCloud,
  deleteVendorFromCloud,
  fetchCloudBootstrap,
  importLocalToCloud,
  saveBidCaseToCloud,
  saveSettingsToCloud,
  saveVendorToCloud,
} from './utils/cloudApi';
import { exportBidCaseToExcel } from './utils/exportExcel';
import { exportBidCaseToPdf } from './utils/exportPdf';
import { TopBar, type TopBarAuthUser } from './components/TopBar';
import { StageBanner } from './components/StageBanner';
import { BidSheet } from './components/BidSheet';
import { VendorDirectoryPage } from './components/VendorDirectoryPage';
import { AiCopilotDrawer, type CopilotTab } from './components/AiCopilotDrawer';
import { CaseLibraryModal } from './components/CaseLibraryModal';
import { SettingsModal } from './components/SettingsModal';

function toTopBarUser(user: User | null): TopBarAuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || '',
    photoURL: user.photoURL,
  };
}

function mergeSettingsWithDefaults(incoming: AppSettings | null): AppSettings {
  if (!incoming) return loadSettings();
  return {
    ...DEFAULT_SETTINGS,
    ...incoming,
    documentControl: {
      ...DEFAULT_SETTINGS.documentControl,
      ...(incoming.documentControl || {}),
    },
  };
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [cases, setCases] = useState<BidCase[]>([]);
  const [activeCase, setActiveCase] = useState<BidCase>(() => createSampleBidCase());
  const [vendorDirectory, setVendorDirectory] = useState<VendorDirectoryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [authUser, setAuthUser] = useState<TopBarAuthUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>('workspace');
  const [activeStage, setActiveStage] = useState<WorkflowStage>(1);
  const [showVariance, setShowVariance] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotTab, setCopilotTab] = useState<CopilotTab>('parse');
  const [focusedVendorId, setFocusedVendorId] = useState<string | undefined>(undefined);

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const authUserRef = useRef<TopBarAuthUser | null>(null);

  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Hydrate saved cases & vendor directory from local storage on mount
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

  // Subscribe to Firebase Auth and sync workspace with Cloud SQL when signed in
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;
      const mapped = toTopBarUser(firebaseUser);
      setAuthUser(mapped);
      authUserRef.current = mapped;

      if (!firebaseUser) {
        setErrorBanner(null);
        return;
      }

      setAuthBusy(true);
      setErrorBanner(null);
      try {
        let cloud = await fetchCloudBootstrap();
        if (!active) return;

        // First-time sign-in with an empty account: migrate local records to Cloud SQL automatically
        if (cloud.cases.length === 0 && cloud.vendors.length === 0) {
          const [localCases, localVendors] = await Promise.all([
            loadAllCases(),
            loadVendorDirectory(),
          ]);
          const localSettings = loadSettings();
          const casesToSeed = localCases.length > 0 ? localCases : [createSampleBidCase()];
          const vendorsToSeed =
            localVendors.length > 0 ? localVendors : DEFAULT_VENDOR_DIRECTORY;
          cloud = await importLocalToCloud({
            cases: casesToSeed,
            vendors: vendorsToSeed,
            settings: localSettings,
          });
          if (!active) return;
        }

        if (cloud.cases.length > 0) {
          const lastId = getActiveCaseId();
          const chosen = cloud.cases.find((c) => c.id === lastId) || cloud.cases[0];
          setCases(cloud.cases);
          setActiveCase(chosen);
          setActiveCaseId(chosen.id);
          await Promise.all(cloud.cases.map((c) => saveCaseToStorage(c)));
        }

        if (cloud.vendors.length > 0) {
          setVendorDirectory(cloud.vendors);
          await Promise.all(cloud.vendors.map((v) => saveVendorDirectoryEntry(v)));
        }

        if (cloud.settings) {
          const merged = mergeSettingsWithDefaults(cloud.settings);
          setSettings(merged);
          saveSettings(merged);
        }
      } catch (err) {
        if (!active) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to load your saved workspace right now. Working with local data.';
        setErrorBanner(msg);
      } finally {
        if (active) setAuthBusy(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setErrorBanner(null);
    try {
      await signInWithGoogle();
      showToast('Signed in. Your bid sheets and vendor directory are now synced.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User dismissed popup intentionally
      } else if (code === 'auth/popup-blocked') {
        setErrorBanner('Sign-in popup was blocked by your browser. Please allow popups and try again.');
      } else {
        setErrorBanner('Sign-in failed. Please try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setErrorBanner(null);
    try {
      await logOut();
      showToast('Signed out.');
    } catch {
      setErrorBanner('Could not sign out cleanly. Please retry.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Auto-save active case changes locally and to Cloud SQL when signed in
  const persistCase = useCallback((updated: BidCase) => {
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

      if (authUserRef.current) {
        try {
          await saveBidCaseToCloud(stamped);
          setErrorBanner(null);
        } catch (err) {
          setErrorBanner(
            err instanceof Error
              ? err.message
              : 'Could not save changes right now. Saved locally as backup.',
          );
        }
      }
    }, 300);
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
    [hydrated, persistCase],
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
    const stamped = { ...entry, updatedAt: new Date().toISOString() };
    await saveVendorDirectoryEntry(stamped);
    setVendorDirectory((prev) => {
      const idx = prev.findIndex((v) => v.id === stamped.id);
      const next = idx >= 0 ? prev.map((v) => (v.id === stamped.id ? stamped : v)) : [stamped, ...prev];
      return next.sort((a, b) => a.vendorName.localeCompare(b.vendorName));
    });

    if (authUserRef.current) {
      try {
        await saveVendorToCloud(stamped);
        setErrorBanner(null);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Failed to save vendor to your account.',
        );
      }
    }
    showToast(`Saved vendor "${stamped.vendorName}".`);
  };

  const handleDeleteVendorDirectoryEntry = async (id: string) => {
    const target = vendorDirectory.find((v) => v.id === id);
    await deleteVendorDirectoryEntry(id);
    setVendorDirectory((prev) => prev.filter((v) => v.id !== id));

    if (authUserRef.current) {
      try {
        await deleteVendorFromCloud(id);
        setErrorBanner(null);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Failed to delete vendor from your account.',
        );
      }
    }
    showToast(`Removed vendor${target ? ` "${target.vendorName}"` : ''} from directory.`);
  };

  const handleAddDirectoryVendorToSheet = (
    entry: VendorDirectoryEntry,
    switchToWorkspace = false,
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
    if (authUserRef.current) {
      try {
        await saveBidCaseToCloud(sample);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to save sample case.');
      }
    }
    showToast('Loaded APD Lab sample procurement case (4 items, 3 vendors, NQ & PPN 11%).');
  };

  const handleCreateBlank = async () => {
    const blank = createBlankBidCase(settings.defaultTaxRate);
    await saveCaseToStorage(blank);
    setActiveCase(blank);
    setActiveCaseId(blank.id);
    setCases((prev) => [blank, ...prev]);
    setActiveStage(1);
    if (authUserRef.current) {
      try {
        await saveBidCaseToCloud(blank);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to save new case.');
      }
    }
    showToast('Created new blank bidding case.');
  };

  const handleSelectCase = (bidCase: BidCase) => {
    setActiveCase(bidCase);
    setActiveCaseId(bidCase.id);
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
    if (authUserRef.current) {
      try {
        await saveBidCaseToCloud(copy);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to save duplicated case.');
      }
    }
    showToast('Duplicated bidding case.');
  };

  const handleDeleteCase = async (caseId: string) => {
    await deleteCaseFromStorage(caseId);
    if (authUserRef.current) {
      try {
        await deleteBidCaseFromCloud(caseId);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to delete case.');
      }
    }
    const remaining = cases.filter((c) => c.id !== caseId);
    if (remaining.length === 0) {
      const fresh = createBlankBidCase(settings.defaultTaxRate);
      await saveCaseToStorage(fresh);
      if (authUserRef.current) {
        saveBidCaseToCloud(fresh).catch(() => {});
      }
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
    showToast('Deleted bidding case.');
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    if (authUserRef.current) {
      saveSettingsToCloud(next).catch((err) => {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to save settings.');
      });
    }
    showToast('Settings saved.');
  };

  const handleUpdateSignatureMode = (mode: SignatureMode) => {
    const next = { ...settings, signatureMode: mode };
    setSettings(next);
    saveSettings(next);
    if (authUserRef.current) {
      saveSettingsToCloud(next).catch(() => {});
    }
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
        vendorDirectoryCount={vendorDirectory.length}
        authUser={authUser}
        authBusy={authBusy}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      {errorBanner && (
        <div
          role="alert"
          className="no-print bg-rose-50 border-b border-rose-200 px-5 py-2 flex items-center justify-between gap-3 text-xs text-rose-800"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-700 hover:text-rose-900 font-semibold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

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
