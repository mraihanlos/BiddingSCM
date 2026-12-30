import React from 'react';
import {
  Building2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  LogIn,
  LogOut,
  Printer,
  Settings,
  Sparkles,
  Database,
} from 'lucide-react';
import type { AppView, WorkflowStage } from '../types/bid';

export interface TopBarAuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
}

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  activeStage: WorkflowStage;
  onSelectStage: (stage: WorkflowStage) => void;
  onOpenLibrary: () => void;
  onLoadSample: () => void;
  onExportExcel: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
  onOpenSettings: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  vendorDirectoryCount: number;
  authUser: TopBarAuthUser | null;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const STAGES: Array<{ id: WorkflowStage; short: string; label: string }> = [
  { id: 1, short: '1', label: 'Quotation Input' },
  { id: 2, short: '2', label: 'Award & PO Email' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  activeStage,
  onSelectStage,
  onOpenLibrary,
  onLoadSample,
  onExportExcel,
  onExportPdf,
  onPrint,
  onOpenSettings,
  copilotOpen,
  onToggleCopilot,
  vendorDirectoryCount,
  authUser,
  authBusy,
  onSignIn,
  onSignOut,
}) => {
  const userLabel = authUser?.displayName || authUser?.email || '';
  const userInitial = (userLabel.trim()[0] || 'U').toUpperCase();

  return (
    <div className="no-print sticky top-0 z-30 bg-white border-b border-slate-200">
      {/* Top 3-zone bar */}
      <header className="flex items-center justify-between gap-4 px-5 h-14 border-b border-slate-200">
        {/* Zone 1: Single-element Brand Title */}
        <button
          type="button"
          onClick={() => onSelectView('workspace')}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-800 transition-colors"
        >
          PO Bid Analysis Suite
        </button>

        {/* Zone 2: Utility Links */}
        <nav
          aria-label="Workspace actions"
          className="flex items-center gap-1 sm:gap-2 overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => onSelectView(activeView === 'vendors' ? 'workspace' : 'vendors')}
            aria-current={activeView === 'vendors' ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeView === 'vendors'
                ? 'bg-blue-50 text-blue-800 font-semibold'
                : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-blue-700" />
            <span>Vendors ({vendorDirectoryCount})</span>
          </button>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
            <span>Cases</span>
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5 text-slate-500" />
            <span>Load Sample Data</span>
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Export .xlsx</span>
          </button>
          <button
            type="button"
            onClick={onExportPdf}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5 text-rose-700" />
            <span>Export .pdf</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            <span>Settings</span>
          </button>
        </nav>

        {/* Zone 3: Primary Actions & Account */}
        <div className="flex items-center gap-2 shrink-0">
          {activeView === 'workspace' && (
            <>
              <button
                type="button"
                onClick={onToggleCopilot}
                aria-expanded={copilotOpen}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  copilotOpen
                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Copilot</span>
              </button>
              <button
                type="button"
                onClick={onPrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print A4</span>
              </button>
            </>
          )}

          <div className="h-5 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

          {authUser ? (
            <div className="inline-flex items-center gap-1.5 pl-1 pr-1 py-1 rounded-md border border-slate-200 bg-slate-50 shrink-0">
              {authUser.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-700 text-white text-[10px] font-bold shrink-0">
                  {userInitial}
                </span>
              )}
              <span
                title={authUser.email || authUser.displayName}
                className="text-xs font-medium text-slate-700 max-w-[120px] truncate hidden xl:inline"
              >
                {userLabel}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex items-center justify-center p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <LogIn className="w-3.5 h-3.5 text-blue-700" />
              <span>{authBusy ? 'Signing in...' : 'Sign in'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Streamlined 2-Stage Workflow Stepper (visible in Workspace view) */}
      {activeView === 'workspace' && (
        <div className="bg-slate-50 px-5 py-2 overflow-x-auto">
          <ol
            className="flex items-center gap-2 min-w-max"
            role="tablist"
            aria-label="Bidding workflow stages"
          >
            {STAGES.map((stage, idx) => {
              const isActive = activeStage === stage.id;
              const isCompleted = activeStage > stage.id;
              return (
                <li key={stage.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onSelectStage(stage.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-700 text-white shadow-xs'
                        : isCompleted
                          ? 'bg-white text-slate-800 border border-slate-200 hover:border-blue-300'
                          : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-300 hover:text-slate-900'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-4 h-4 rounded-sm text-[11px] font-semibold font-num ${
                        isActive
                          ? 'bg-blue-800 text-white'
                          : isCompleted
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {stage.short}
                    </span>
                    <span>{stage.label}</span>
                  </button>
                  {idx < STAGES.length - 1 && (
                    <span aria-hidden="true" className="text-slate-300 text-xs select-none">
                      /
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
};
