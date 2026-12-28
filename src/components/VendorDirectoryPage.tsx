import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  UserPlus,
  Check,
} from 'lucide-react';
import type { VendorDirectoryEntry } from '../types/bid';

interface VendorDirectoryPageProps {
  vendors: VendorDirectoryEntry[];
  activeSheetVendorNames: string[];
  onSaveVendor: (entry: VendorDirectoryEntry) => Promise<void>;
  onDeleteVendor: (id: string) => Promise<void>;
  onAddVendorToSheet: (entry: VendorDirectoryEntry) => void;
  onBackToSheet: () => void;
}

export const VendorDirectoryPage: React.FC<VendorDirectoryPageProps> = ({
  vendors,
  activeSheetVendorNames,
  onSaveVendor,
  onDeleteVendor,
  onAddVendorToSheet,
  onBackToSheet,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [vendorName, setVendorName] = useState('');
  const [pic, setPic] = useState('');
  const [vendorMail, setVendorMail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const activeNamesLower = useMemo(
    () => new Set(activeSheetVendorNames.map((n) => n.trim().toLowerCase())),
    [activeSheetVendorNames]
  );

  const filteredVendors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(
      (v) =>
        v.vendorName.toLowerCase().includes(q) ||
        v.pic.toLowerCase().includes(q) ||
        v.vendorMail.toLowerCase().includes(q)
    );
  }, [vendors, searchQuery]);

  const resetForm = () => {
    setEditingId(null);
    setVendorName('');
    setPic('');
    setVendorMail('');
    setFormError(null);
  };

  const handleEdit = (entry: VendorDirectoryEntry) => {
    setEditingId(entry.id);
    setVendorName(entry.vendorName);
    setPic(entry.pic);
    setVendorMail(entry.vendorMail);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = vendorName.trim();
    const trimmedPic = pic.trim();
    const trimmedMail = vendorMail.trim();

    if (!trimmedName) {
      setFormError('Vendor Name is required.');
      return;
    }
    if (trimmedMail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedMail)) {
      setFormError('Please enter a valid Vendor Mail address.');
      return;
    }

    const entry: VendorDirectoryEntry = {
      id: editingId || `dir-v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      vendorName: trimmedName,
      pic: trimmedPic,
      vendorMail: trimmedMail,
      updatedAt: new Date().toISOString(),
    };

    await onSaveVendor(entry);
    resetForm();
  };

  return (
    <main className="flex-1 p-5 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Vendor Directory
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Save and manage supplier contact records locally (Vendor Name, PIC, and Vendor Mail) for fast one-click insertion into Bid Analysis sheets and Award/Negotiation emails.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToSheet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Bid Sheet</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Vendor Input Form */}
          <section
            aria-label="Add or edit vendor form"
            className="lg:col-span-4 bg-white border border-slate-200 rounded-md p-5"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-900">
                {editingId ? 'Edit Vendor Data' : 'Input New Vendor'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label
                  htmlFor="vendor-dir-name"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  Vendor Name :
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="vendor-dir-name"
                    type="text"
                    required
                    value={vendorName}
                    onChange={(e) => {
                      setVendorName(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="e.g. PT Laboratorium Solusi Indonesia"
                    className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="vendor-dir-pic"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  PIC :
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="vendor-dir-pic"
                    type="text"
                    value={pic}
                    onChange={(e) => setPic(e.target.value)}
                    placeholder="e.g. Hendra Wijaya"
                    className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="vendor-dir-mail"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  Vendor Mail :
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="vendor-dir-mail"
                    type="email"
                    value={vendorMail}
                    onChange={(e) => {
                      setVendorMail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="e.g. quotation@labsolusi.co.id"
                    className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-md text-xs font-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-rose-700">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{editingId ? 'Update Vendor' : 'Save Vendor'}</span>
              </button>
            </form>
          </section>

          {/* Right: Saved Vendor Directory Table */}
          <section
            aria-label="Saved vendors list"
            className="lg:col-span-8 bg-white border border-slate-200 rounded-md overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-bold text-slate-900">
                Saved Vendors ({vendors.length})
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Search saved vendors"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, PIC, or email..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {filteredVendors.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {vendors.length === 0
                  ? 'No vendors saved yet. Use the form on the left to add your first vendor.'
                  : 'No vendors match your search filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Vendor Name</th>
                      <th className="py-2.5 px-4">PIC</th>
                      <th className="py-2.5 px-4">Vendor Mail</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredVendors.map((entry) => {
                      const alreadyInSheet = activeNamesLower.has(
                        entry.vendorName.trim().toLowerCase()
                      );
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {entry.vendorName}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700">
                            {entry.pic || <span className="text-slate-400">-</span>}
                          </td>
                          <td className="py-2.5 px-4 font-num text-[11px] text-slate-700">
                            {entry.vendorMail || <span className="text-slate-400">-</span>}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onAddVendorToSheet(entry)}
                                title={`Add ${entry.vendorName} to current Bid Sheet`}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                                  alreadyInSheet
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                                }`}
                              >
                                {alreadyInSheet ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <UserPlus className="w-3 h-3" />
                                )}
                                <span>{alreadyInSheet ? 'In Sheet (+)' : 'Add to Sheet'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEdit(entry)}
                                aria-label={`Edit ${entry.vendorName}`}
                                title="Edit vendor"
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-md"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteVendor(entry.id)}
                                aria-label={`Delete ${entry.vendorName}`}
                                title="Delete vendor"
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
};
