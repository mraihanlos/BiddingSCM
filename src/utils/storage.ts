import type { AppSettings, BidCase, VendorDirectoryEntry } from '../types/bid';
import { DEFAULT_SETTINGS, DEFAULT_VENDOR_DIRECTORY } from './sampleData';

const DB_NAME = 'po_bid_analysis_suite_db';
const DB_VERSION = 2;
const CASES_STORE = 'bid_cases';
const VENDORS_STORE = 'vendor_directory';
const LS_CASES_KEY = 'po_bid_suite_cases_v1';
const LS_VENDORS_KEY = 'po_bid_suite_vendors_v1';
const LS_ACTIVE_ID_KEY = 'po_bid_suite_active_id_v1';
const LS_SETTINGS_KEY = 'po_bid_suite_settings_v1';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CASES_STORE)) {
          db.createObjectStore(CASES_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(VENDORS_STORE)) {
          db.createObjectStore(VENDORS_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalCases(): BidCase[] {
  try {
    const raw = localStorage.getItem(LS_CASES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCases(cases: BidCase[]): void {
  try {
    localStorage.setItem(LS_CASES_KEY, JSON.stringify(cases));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

function readLocalVendors(): VendorDirectoryEntry[] {
  try {
    const raw = localStorage.getItem(LS_VENDORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalVendors(vendors: VendorDirectoryEntry[]): void {
  try {
    localStorage.setItem(LS_VENDORS_KEY, JSON.stringify(vendors));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadAllCases(): Promise<BidCase[]> {
  const db = await openDb();
  if (!db) {
    return readLocalCases().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CASES_STORE, 'readonly');
      const store = tx.objectStore(CASES_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as BidCase[]) || [];
        if (rows.length > 0) {
          resolve(rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        } else {
          resolve(readLocalCases().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        }
      };
      req.onerror = () => {
        resolve(readLocalCases().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      };
    } catch {
      resolve(readLocalCases());
    }
  });
}

export async function saveCaseToStorage(bidCase: BidCase): Promise<void> {
  const stamped: BidCase = { ...bidCase, updatedAt: new Date().toISOString() };

  const local = readLocalCases();
  const idx = local.findIndex((c) => c.id === stamped.id);
  if (idx >= 0) {
    local[idx] = stamped;
  } else {
    local.unshift(stamped);
  }
  writeLocalCases(local);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CASES_STORE, 'readwrite');
      tx.objectStore(CASES_STORE).put(stamped);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteCaseFromStorage(caseId: string): Promise<void> {
  const local = readLocalCases().filter((c) => c.id !== caseId);
  writeLocalCases(local);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CASES_STORE, 'readwrite');
      tx.objectStore(CASES_STORE).delete(caseId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadVendorDirectory(): Promise<VendorDirectoryEntry[]> {
  const db = await openDb();
  let rows: VendorDirectoryEntry[] = [];

  if (!db) {
    rows = readLocalVendors();
  } else {
    rows = await new Promise<VendorDirectoryEntry[]>((resolve) => {
      try {
        const tx = db.transaction(VENDORS_STORE, 'readonly');
        const req = tx.objectStore(VENDORS_STORE).getAll();
        req.onsuccess = () => {
          const res = (req.result as VendorDirectoryEntry[]) || [];
          resolve(res.length > 0 ? res : readLocalVendors());
        };
        req.onerror = () => resolve(readLocalVendors());
      } catch {
        resolve(readLocalVendors());
      }
    });
  }

  if (rows.length === 0) {
    // Seed initial directory with sample vendors
    const seeded = DEFAULT_VENDOR_DIRECTORY.map((v) => ({ ...v }));
    writeLocalVendors(seeded);
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(VENDORS_STORE, 'readwrite');
          const store = tx.objectStore(VENDORS_STORE);
          seeded.forEach((entry) => store.put(entry));
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    return seeded;
  }

  return rows.sort((a, b) => a.vendorName.localeCompare(b.vendorName));
}

export async function saveVendorDirectoryEntry(entry: VendorDirectoryEntry): Promise<void> {
  const stamped: VendorDirectoryEntry = { ...entry, updatedAt: new Date().toISOString() };
  const local = readLocalVendors();
  const idx = local.findIndex((v) => v.id === stamped.id);
  if (idx >= 0) {
    local[idx] = stamped;
  } else {
    local.push(stamped);
  }
  writeLocalVendors(local);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(VENDORS_STORE, 'readwrite');
      tx.objectStore(VENDORS_STORE).put(stamped);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteVendorDirectoryEntry(id: string): Promise<void> {
  const local = readLocalVendors().filter((v) => v.id !== id);
  writeLocalVendors(local);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(VENDORS_STORE, 'readwrite');
      tx.objectStore(VENDORS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getActiveCaseId(): string | null {
  try {
    return localStorage.getItem(LS_ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function setActiveCaseId(id: string): void {
  try {
    localStorage.setItem(LS_ACTIVE_ID_KEY, id);
  } catch {
    // ignore
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      documentControl: {
        ...DEFAULT_SETTINGS.documentControl,
        ...(parsed.documentControl || {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
