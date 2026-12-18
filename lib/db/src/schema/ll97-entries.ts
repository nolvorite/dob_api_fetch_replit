import {
  jsonb,
  pgTable,
  serial,
  smallint,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const ll97Entries = pgTable("ll97_entries", {
  id: serial("id").primaryKey(),
  address: varchar("address", { length: 255 }),
  filerRole: varchar("filer_role", { length: 255 }).notNull(),
  bbl: varchar("bbl", { length: 10 }).notNull(),
  bins: varchar("bins", { length: 255 }).notNull(),
  ownerType: varchar("owner_type", { length: 255 }).notNull(),
  ownerEmail: varchar("owner_email", { length: 255 }).notNull(),
  article: varchar("article", { length: 255 }).notNull(),
  calendarYear: smallint("calendar_year").notNull(),
  isComplianceReportFee: varchar("is_compliance_report_fee", { length: 255 }).notNull(),
  complianceReportType: varchar("compliance_report_type", { length: 255 }).notNull(),
  article320Selections: varchar("article_320_selections", { length: 255 }).notNull(),
  ll97PaymentObjectData: jsonb("ll97_payment_object_data").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export type Ll97Entry = typeof ll97Entries.$inferSelect;
export type NewLl97Entry = typeof ll97Entries.$inferInsert;
