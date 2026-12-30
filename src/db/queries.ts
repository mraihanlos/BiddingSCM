import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { bidCases, userSettings, users, vendorDirectory } from './schema.ts';
import type { AppSettings, BidCase, VendorDirectoryEntry } from '../types/bid.ts';

const GENERIC_DB_ERROR = 'Database request failed. Please try again later.';

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const now = new Date();
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          updatedAt: now,
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function listBidCasesForUid(uid: string): Promise<BidCase[]> {
  try {
    const rows = await db
      .select({
        caseKey: bidCases.caseKey,
        payload: bidCases.payload,
        updatedAt: bidCases.updatedAt,
      })
      .from(bidCases)
      .innerJoin(users, eq(bidCases.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(bidCases.updatedAt));

    return rows.map((row) => ({
      ...row.payload,
      id: row.caseKey,
      updatedAt: row.payload.updatedAt || row.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list bid cases:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function upsertBidCaseForUid(
  uid: string,
  email: string,
  displayName: string,
  bidCase: BidCase,
): Promise<BidCase> {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const now = new Date();
    const stamped: BidCase = {
      ...bidCase,
      updatedAt: bidCase.updatedAt || now.toISOString(),
      createdAt: bidCase.createdAt || now.toISOString(),
    };

    await db
      .insert(bidCases)
      .values({
        userId: user.id,
        caseKey: stamped.id,
        subject: stamped.subject || '',
        prNumber: stamped.prNumber || '',
        openingDate: stamped.openingDate || '',
        bidClosingDate: stamped.bidClosingDate || '',
        awardMode: stamped.awardMode || 'overall',
        selectedWinnerId: stamped.selectedWinnerId || '',
        payload: stamped,
        createdAt: new Date(stamped.createdAt),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [bidCases.userId, bidCases.caseKey],
        set: {
          subject: stamped.subject || '',
          prNumber: stamped.prNumber || '',
          openingDate: stamped.openingDate || '',
          bidClosingDate: stamped.bidClosingDate || '',
          awardMode: stamped.awardMode || 'overall',
          selectedWinnerId: stamped.selectedWinnerId || '',
          payload: stamped,
          updatedAt: now,
        },
      });

    return stamped;
  } catch (error) {
    console.error('Failed to save bid case:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function deleteBidCaseForUid(uid: string, caseKey: string): Promise<void> {
  try {
    const existingUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existingUsers.length === 0) return;

    await db
      .delete(bidCases)
      .where(and(eq(bidCases.userId, existingUsers[0].id), eq(bidCases.caseKey, caseKey)));
  } catch (error) {
    console.error('Failed to delete bid case:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function listVendorDirectoryForUid(uid: string): Promise<VendorDirectoryEntry[]> {
  try {
    const rows = await db
      .select({
        vendorKey: vendorDirectory.vendorKey,
        vendorName: vendorDirectory.vendorName,
        pic: vendorDirectory.pic,
        vendorMail: vendorDirectory.vendorMail,
        updatedAt: vendorDirectory.updatedAt,
      })
      .from(vendorDirectory)
      .innerJoin(users, eq(vendorDirectory.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(asc(vendorDirectory.vendorName));

    return rows.map((row) => ({
      id: row.vendorKey,
      vendorName: row.vendorName,
      pic: row.pic,
      vendorMail: row.vendorMail,
      updatedAt: row.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list vendor directory:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function upsertVendorDirectoryForUid(
  uid: string,
  email: string,
  displayName: string,
  entry: VendorDirectoryEntry,
): Promise<VendorDirectoryEntry> {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const now = new Date();

    await db
      .insert(vendorDirectory)
      .values({
        userId: user.id,
        vendorKey: entry.id,
        vendorName: entry.vendorName.trim(),
        pic: entry.pic.trim(),
        vendorMail: entry.vendorMail.trim(),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [vendorDirectory.userId, vendorDirectory.vendorKey],
        set: {
          vendorName: entry.vendorName.trim(),
          pic: entry.pic.trim(),
          vendorMail: entry.vendorMail.trim(),
          updatedAt: now,
        },
      });

    return {
      ...entry,
      vendorName: entry.vendorName.trim(),
      pic: entry.pic.trim(),
      vendorMail: entry.vendorMail.trim(),
      updatedAt: now.toISOString(),
    };
  } catch (error) {
    console.error('Failed to save vendor directory entry:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function deleteVendorDirectoryForUid(uid: string, vendorKey: string): Promise<void> {
  try {
    const existingUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existingUsers.length === 0) return;

    await db
      .delete(vendorDirectory)
      .where(
        and(eq(vendorDirectory.userId, existingUsers[0].id), eq(vendorDirectory.vendorKey, vendorKey)),
      );
  } catch (error) {
    console.error('Failed to delete vendor directory entry:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function getUserSettingsForUid(uid: string): Promise<AppSettings | null> {
  try {
    const rows = await db
      .select({ settings: userSettings.settings })
      .from(userSettings)
      .innerJoin(users, eq(userSettings.userId, users.id))
      .where(eq(users.uid, uid))
      .limit(1);

    return rows.length > 0 ? rows[0].settings : null;
  } catch (error) {
    console.error('Failed to fetch user settings:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function upsertUserSettingsForUid(
  uid: string,
  email: string,
  displayName: string,
  settings: AppSettings,
): Promise<AppSettings> {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const now = new Date();

    await db
      .insert(userSettings)
      .values({
        userId: user.id,
        settings,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          settings,
          updatedAt: now,
        },
      });

    return settings;
  } catch (error) {
    console.error('Failed to save user settings:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}

export async function bulkImportForUid(
  uid: string,
  email: string,
  displayName: string,
  cases: BidCase[],
  vendors: VendorDirectoryEntry[],
  settings?: AppSettings,
): Promise<void> {
  try {
    await getOrCreateUser(uid, email, displayName);
    for (const bidCase of cases) {
      await upsertBidCaseForUid(uid, email, displayName, bidCase);
    }
    for (const vendor of vendors) {
      await upsertVendorDirectoryForUid(uid, email, displayName, vendor);
    }
    if (settings) {
      await upsertUserSettingsForUid(uid, email, displayName, settings);
    }
  } catch (error) {
    console.error('Failed to import local records to database:', error);
    throw new Error(GENERIC_DB_ERROR, { cause: error });
  }
}
