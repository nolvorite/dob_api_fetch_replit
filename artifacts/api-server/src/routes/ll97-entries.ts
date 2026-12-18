import { db, ll97Entries } from "@workspace/db";
import {
  ImportLl97EntriesResponse,
  ListLl97EntriesResponse,
  SaveLl97PaymentObjectBody,
  SaveLl97PaymentObjectParams,
  SaveLl97PaymentObjectResponse,
} from "@workspace/api-zod";
import { asc, eq, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { Router, type IRouter, type RequestHandler } from "express";
import multer from "multer";
import path from "node:path";
import type { NewLl97Entry, Ll97Entry } from "@workspace/db";

const router: IRouter = Router();
const maxFileSize = 10 * 1024 * 1024;

const uploadSpreadsheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFileSize, files: 1 },
}).single("file");

const handleSpreadsheetUpload: RequestHandler = (req, res, next) => {
  uploadSpreadsheet(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(422).json({ error: "The spreadsheet must be 10 MB or smaller." });
      return;
    }

    res.status(422).json({ error: "Upload one spreadsheet using the file field." });
  });
};

const importColumns = [
  "address",
  "filer_role",
  "bbl",
  "bins",
  "owner_type",
  "owner_email",
  "article",
  "calendar_year",
  "is_compliance_report_fee",
  "compliance_report_type",
  "article_320_selections",
] as const;

const defaultValues: Partial<Record<(typeof importColumns)[number], string>> = {
  filer_role: "Owner's Representative (also provide Owner Information)",
  article: "Article 320",
  is_compliance_report_fee: "Yes",
  compliance_report_type:
    "Annual building emissions report (28-320.3.7; RCNY 103-14(b)",
  article_320_selections: "None",
};

type SheetRow = { rowNumber: number; cells: string[] };

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if ("richText" in value && Array.isArray(value.richText)) {
    return value.richText.map((part) => part.text).join("");
  }
  if ("text" in value && typeof value.text === "string") return value.text;
  if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
  return "";
}

async function readFirstSheet(buffer: Uint8Array): Promise<SheetRow[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as never);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The spreadsheet does not contain a worksheet.");

  const rows: SheetRow[] = [];
  for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const cells = Array.from({ length: row.cellCount }, (_, index) =>
      cellText(row.getCell(index + 1).value),
    );
    if (cells.some((cell) => cell !== "")) rows.push({ rowNumber, cells });
  }
  return rows;
}

function recordsFromRows(rows: SheetRow[]): {
  records: NewLl97Entry[];
  errors: string[];
} {
  const dataRows = rows.slice(1, -1);
  if (dataRows.length === 0) {
    return { records: [], errors: ["The spreadsheet has no data rows."] };
  }

  const records: NewLl97Entry[] = [];
  const errors: string[] = [];

  for (const row of dataRows) {
    const values = Object.fromEntries(
      importColumns.map((column, index) => [column, (row.cells[index] ?? "").trim()]),
    ) as Record<(typeof importColumns)[number], string>;

    for (const [column, defaultValue] of Object.entries(defaultValues)) {
      if (values[column as keyof typeof values] === "") {
        values[column as keyof typeof values] = defaultValue;
      }
    }

    const rowErrors: string[] = [];
    const checkLength = (field: string, value: string, max = 255): void => {
      if (value.length > max) rowErrors.push(`${field} must be ${max} characters or fewer.`);
    };

    checkLength("address", values.address);
    checkLength("filer_role", values.filer_role);
    checkLength("bbl", values.bbl, 10);
    checkLength("bins", values.bins);
    checkLength("owner_type", values.owner_type);
    checkLength("owner_email", values.owner_email);
    checkLength("article", values.article);
    checkLength("is_compliance_report_fee", values.is_compliance_report_fee);
    checkLength("compliance_report_type", values.compliance_report_type);
    checkLength("article_320_selections", values.article_320_selections);

    if (!/^\d{10}$/.test(values.bbl)) rowErrors.push("bbl must contain exactly 10 digits.");
    if (!/^\d{7}(\s*,\s*\d{7})*$/.test(values.bins)) {
      rowErrors.push("bins must be 7-digit numbers separated by commas.");
    }
    if (values.owner_type === "") rowErrors.push("owner_type is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.owner_email)) {
      rowErrors.push("owner_email must be a valid email address.");
    }
    if (!/^\d+$/.test(values.calendar_year)) {
      rowErrors.push("calendar_year must be an integer.");
    } else {
      const year = Number(values.calendar_year);
      if (year < 2000 || year > 2100) {
        rowErrors.push("calendar_year must be between 2000 and 2100.");
      }
    }

    if (rowErrors.length > 0) {
      errors.push(`Row ${row.rowNumber}: ${rowErrors.join(" ")}`);
      continue;
    }

    records.push({
      address: values.address === "" ? null : values.address,
      filerRole: values.filer_role,
      bbl: values.bbl,
      bins: values.bins,
      ownerType: values.owner_type,
      ownerEmail: values.owner_email,
      article: values.article,
      calendarYear: Number(values.calendar_year),
      isComplianceReportFee: values.is_compliance_report_fee,
      complianceReportType: values.compliance_report_type,
      article320Selections: values.article_320_selections,
    });
  }

  return { records, errors };
}

function responseEntry(entry: Ll97Entry) {
  return {
    id: entry.id,
    address: entry.address,
    filer_role: entry.filerRole,
    bbl: entry.bbl,
    bins: entry.bins,
    owner_type: entry.ownerType,
    owner_email: entry.ownerEmail,
    article: entry.article,
    calendar_year: entry.calendarYear,
    is_compliance_report_fee: entry.isComplianceReportFee,
    compliance_report_type: entry.complianceReportType,
    article_320_selections: entry.article320Selections,
    ll97_payment_object_data: entry.ll97PaymentObjectData,
    created_at: entry.createdAt.toISOString(),
    updated_at: entry.updatedAt.toISOString(),
  };
}

async function allEntries(): Promise<Ll97Entry[]> {
  return db.select().from(ll97Entries).orderBy(asc(ll97Entries.id));
}

router.get("/ll97-entries", async (_req, res): Promise<void> => {
  const entries = await allEntries();
  res.json(
    ListLl97EntriesResponse.parse({
      count: entries.length,
      imported_at: entries[0]?.createdAt.toISOString() ?? null,
      data: entries.map(responseEntry),
    }),
  );
});

router.post(
  "/ll97-entries/import",
  handleSpreadsheetUpload,
  async (req, res): Promise<void> => {
    if (!req.file) {
      res.status(422).json({ error: "Upload an .xlsx spreadsheet in the file field." });
      return;
    }

    if (path.extname(req.file.originalname).toLowerCase() !== ".xlsx") {
      res.status(422).json({ error: "The file must be an .xlsx spreadsheet." });
      return;
    }

    let sheetRows: SheetRow[];
    try {
      sheetRows = await readFirstSheet(req.file.buffer);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The spreadsheet could not be read.";
      res.status(422).json({ error: message });
      return;
    }

    const { records, errors } = recordsFromRows(sheetRows);
    if (errors.length > 0) {
      res.status(422).json({ error: errors.join(" ") });
      return;
    }

    const importedAt = new Date();
    const rowsToInsert = records.map((record) => ({
      ...record,
      createdAt: importedAt,
      updatedAt: importedAt,
    }));

    await db.transaction(async (tx) => {
      await tx.execute(sql`TRUNCATE TABLE ll97_entries RESTART IDENTITY`);
      for (let offset = 0; offset < rowsToInsert.length; offset += 500) {
        await tx
          .insert(ll97Entries)
          .values(rowsToInsert.slice(offset, offset + 500));
      }
    });

    const entries = await allEntries();
    const message = `Imported ${entries.length} entr${entries.length === 1 ? "y" : "ies"}.`;
    res.status(201).json(
      ImportLl97EntriesResponse.parse({
        message,
        count: entries.length,
        imported_at: entries[0]?.createdAt.toISOString() ?? null,
        data: entries.map(responseEntry),
      }),
    );
  },
);

router.put(
  "/ll97-entries/:ll97Entry/payment-object",
  async (req, res): Promise<void> => {
    const parsedParams = SaveLl97PaymentObjectParams.safeParse(req.params);
    if (!parsedParams.success) {
      res.status(422).json({ error: "The LL97 entry ID must be a positive integer." });
      return;
    }

    const parsedBody = SaveLl97PaymentObjectBody.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(422).json({ error: "data.LocalLaw97PaymentId must be a valid UUID." });
      return;
    }

    const [entry] = await db
      .update(ll97Entries)
      .set({
        ll97PaymentObjectData: parsedBody.data.data,
        updatedAt: new Date(),
      })
      .where(eq(ll97Entries.id, parsedParams.data.ll97Entry))
      .returning();

    if (!entry) {
      res.status(404).json({ error: "LL97 entry not found." });
      return;
    }

    res.json(SaveLl97PaymentObjectResponse.parse({ data: responseEntry(entry) }));
  },
);

export default router;
