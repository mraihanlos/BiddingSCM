import { authFetch } from '../lib/firebase';
import type { AppSettings, BidCase, VendorDirectoryEntry } from '../types/bid';

export interface CloudBootstrapPayload {
  cases: BidCase[];
  vendors: VendorDirectoryEntry[];
  settings: AppSettings | null;
}

async function parseJsonOrThrow<T>(res: Response, fallbackMsg: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : fallbackMsg;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function fetchCloudBootstrap(): Promise<CloudBootstrapPayload> {
  const res = await authFetch('/api/db/bootstrap', { method: 'GET' });
  return parseJsonOrThrow<CloudBootstrapPayload>(res, 'Failed to load saved data.');
}

export async function importLocalToCloud(payload: {
  cases: BidCase[];
  vendors: VendorDirectoryEntry[];
  settings?: AppSettings;
}): Promise<CloudBootstrapPayload> {
  const res = await authFetch('/api/db/import', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<CloudBootstrapPayload>(res, 'Failed to sync local data.');
}

export async function saveBidCaseToCloud(bidCase: BidCase): Promise<BidCase> {
  const res = await authFetch(`/api/db/cases/${encodeURIComponent(bidCase.id)}`, {
    method: 'PUT',
    body: JSON.stringify({ bidCase }),
  });
  const data = await parseJsonOrThrow<{ bidCase: BidCase }>(res, 'Failed to save bid sheet.');
  return data.bidCase;
}

export async function deleteBidCaseFromCloud(caseId: string): Promise<void> {
  const res = await authFetch(`/api/db/cases/${encodeURIComponent(caseId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deleted: boolean }>(res, 'Failed to delete bid sheet.');
}

export async function saveVendorToCloud(
  entry: VendorDirectoryEntry,
): Promise<VendorDirectoryEntry> {
  const res = await authFetch(`/api/db/vendors/${encodeURIComponent(entry.id)}`, {
    method: 'PUT',
    body: JSON.stringify({ entry }),
  });
  const data = await parseJsonOrThrow<{ entry: VendorDirectoryEntry }>(
    res,
    'Failed to save vendor.',
  );
  return data.entry;
}

export async function deleteVendorFromCloud(vendorId: string): Promise<void> {
  const res = await authFetch(`/api/db/vendors/${encodeURIComponent(vendorId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deleted: boolean }>(res, 'Failed to delete vendor.');
}

export async function saveSettingsToCloud(settings: AppSettings): Promise<AppSettings> {
  const res = await authFetch('/api/db/settings', {
    method: 'PUT',
    body: JSON.stringify({ settings }),
  });
  const data = await parseJsonOrThrow<{ settings: AppSettings }>(res, 'Failed to save settings.');
  return data.settings;
}
