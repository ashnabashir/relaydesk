import type {
  ImportPreview,
  OperationRecord,
  OperationsWorkspace,
  RegistryContext,
  ResourceDefinition,
  Values,
} from "./types.ts";
import { createRecord } from "./commands.ts";
import { OperationsError, validateRecord } from "./validation.ts";
import { displayValue, normalizeValues } from "./values.ts";
export function parseCsv(input: string): string[][] {
  if (input.length > 5000000) throw new Error("CSV import is limited to 5 MB.");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let closedQuote = false;
  const text = input.replace(/^\uFEFF/, "");
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
        closedQuote = true;
      } else value += character;
      continue;
    }
    if (character === '"') {
      if (value || closedQuote) throw new Error("Unexpected quote in CSV field.");
      quoted = true;
    } else if (character === ",") {
      row.push(value);
      value = "";
      closedQuote = false;
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index++;
      row.push(value);
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      value = "";
      closedQuote = false;
    } else {
      if (closedQuote && !/\s/.test(character))
        throw new Error("Unexpected text after a quoted CSV field.");
      if (!closedQuote) value += character;
    }
    if (rows.length > 2000) throw new Error("Import at most 2,000 CSV records at a time.");
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  if (value || row.length) {
    row.push(value);
    if (row.some((cell) => cell !== "")) rows.push(row);
  }
  return rows;
}
export function encodeCsv(rows: (string | number | boolean)[][]): string {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((cell) => {
            let value = String(cell);
            if (/^[=+@\-\t\r]/.test(value)) value = `'${value}`;
            return `"${value.replaceAll('"', '""')}"`;
          })
          .join(","),
      )
      .join("\r\n")
  );
}
export function exportRecords(
  records: OperationRecord[],
  resource: ResourceDefinition,
  context: RegistryContext,
  raw = false,
): string {
  const headers = ["reference", "state", ...resource.fields.map((field) => field.name)];
  const rows = records
    .filter((record) => record.resourceId === resource.id)
    .map((record) => [
      record.reference,
      record.state,
      ...resource.fields.map((field) => {
        const value = record.values[field.name];
        if (!raw) return displayValue(value, field, context);
        if (Array.isArray(value)) return value.join(";");
        return value ?? "";
      }),
    ]);
  return encodeCsv([headers, ...rows]);
}
export function importTemplate(resource: ResourceDefinition): string {
  return encodeCsv([resource.fields.filter((field) => !field.readonly).map((field) => field.name)]);
}
export function previewImport(
  input: string,
  resource: ResourceDefinition,
  context: RegistryContext,
  existing: OperationRecord[],
): ImportPreview {
  const parsed = parseCsv(input);
  if (!parsed.length) throw new Error("The CSV file is empty.");
  const headers = parsed[0].map((header) => header.trim());
  if (new Set(headers).size !== headers.length) throw new Error("CSV headers must be unique.");
  const fields = new Map(resource.fields.map((field) => [field.name, field]));
  const ignoredColumns = headers.filter((header) => !fields.has(header));
  const rows: Values[] = [];
  const errors: ImportPreview["errors"] = [];
  const accepted: OperationRecord[] = [];
  parsed.slice(1).forEach((cells, index) => {
    const values: Values = {};
    const issues: ImportPreview["errors"][number]["issues"] = [];
    if (cells.length !== headers.length)
      issues.push({
        field: "_row",
        message: `Expected ${headers.length} cells, found ${cells.length}.`,
      });
    headers.forEach((header, cellIndex) => {
      const field = fields.get(header);
      if (!field || field.readonly) return;
      let text = cells[cellIndex] ?? "";
      if (/^'[=+@\-\t\r]/.test(text)) text = text.slice(1);
      if (field.kind === "number" || field.kind === "money")
        values[header] = text.trim() === "" ? "" : Number(text);
      else if (field.kind === "toggle") {
        if (!["true", "false", "yes", "no", "1", "0", ""].includes(text.toLowerCase()))
          issues.push({
            field: header,
            message: `${field.label} must be true or false.`,
          });
        values[header] = ["true", "yes", "1"].includes(text.toLowerCase());
      } else if (field.kind === "tags")
        values[header] = text
          .split(";")
          .map((tag) => tag.trim())
          .filter(Boolean);
      else values[header] = text;
    });
    const normalized = normalizeValues(values, resource.fields);
    issues.push(...validateRecord(resource, normalized, context, [...existing, ...accepted]));
    if (issues.length) errors.push({ row: index + 2, issues });
    rows.push(normalized);
    accepted.push({
      id: `preview-${index}`,
      resourceId: resource.id,
      reference: `preview-${index}`,
      state: resource.initialState,
      values: normalized,
      created: "",
      updated: "",
      revision: 1,
      archived: false,
      revisions: [],
    });
  });
  return { rows, errors, ignoredColumns, totalRows: rows.length };
}
export function importRecords(
  db: OperationsWorkspace,
  resource: ResourceDefinition,
  preview: ImportPreview,
  context: RegistryContext,
): number {
  if (preview.errors.length)
    throw new OperationsError([
      {
        field: "_import",
        message: "Resolve every preview error before importing. No rows were written.",
      },
    ]);
  if (!preview.rows.length)
    throw new OperationsError([{ field: "_import", message: "There are no rows to import." }]);
  if (db.records.length + preview.rows.length > 20000)
    throw new OperationsError([
      {
        field: "_import",
        message: "This import would exceed the workspace record limit.",
      },
    ]);
  for (const values of preview.rows) createRecord(db, resource.id, values, context);
  return preview.rows.length;
}
