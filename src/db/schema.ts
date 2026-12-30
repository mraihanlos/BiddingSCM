import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { AppSettings, BidCase } from '../types/bid.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bidCases = pgTable(
  'bid_cases',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    caseKey: text('case_key').notNull(),
    subject: text('subject').notNull().default(''),
    prNumber: text('pr_number').notNull().default(''),
    openingDate: text('opening_date').notNull().default(''),
    bidClosingDate: text('bid_closing_date').notNull().default(''),
    awardMode: text('award_mode').notNull().default('overall'),
    selectedWinnerId: text('selected_winner_id').notNull().default(''),
    payload: jsonb('payload').$type<BidCase>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('bid_cases_user_case_key_idx').on(table.userId, table.caseKey)],
);

export const vendorDirectory = pgTable(
  'vendor_directory',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    vendorKey: text('vendor_key').notNull(),
    vendorName: text('vendor_name').notNull(),
    pic: text('pic').notNull().default(''),
    vendorMail: text('vendor_mail').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('vendor_directory_user_vendor_key_idx').on(table.userId, table.vendorKey)],
);

export const userSettings = pgTable('user_settings', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  settings: jsonb('settings').$type<AppSettings>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  bidCases: many(bidCases),
  vendors: many(vendorDirectory),
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.userId],
  }),
}));

export const bidCasesRelations = relations(bidCases, ({ one }) => ({
  owner: one(users, {
    fields: [bidCases.userId],
    references: [users.id],
  }),
}));

export const vendorDirectoryRelations = relations(vendorDirectory, ({ one }) => ({
  owner: one(users, {
    fields: [vendorDirectory.userId],
    references: [users.id],
  }),
}));

export const userSettingsRelations = relations(userSettings, ({ one }) => ({
  owner: one(users, {
    fields: [userSettings.userId],
    references: [users.id],
  }),
}));
