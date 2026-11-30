import { localDate } from "../model.ts";
import type {
  CalendarDay,
  Facet,
  MetricResult,
  OperationRecord,
  OperationsSummary,
  OperationsWorkspace,
  QueryOptions,
  QueryResult,
  RegistryContext,
  ResourceDefinition,
} from "./types.ts";
import { displayValue, matchesPredicate, recordValues } from "./values.ts";
import { validDate } from "./validation.ts";
export function parseQuery(input: string): QueryResult {
  const tokens: QueryResult["tokens"] = [];
  const errors: string[] = [];
  const raw: string[] = [];
  let current = "";
  let quote = false;
  let escape = false;
  for (const character of input.slice(0, 2000)) {
    if (escape) {
      current += character;
      escape = false;
      continue;
    }
    if (character === "\\") {
      escape = true;
      continue;
    }
    if (character === '"') {
      quote = !quote;
      continue;
    }
    if (/\s/.test(character) && !quote) {
      if (current) {
        raw.push(current);
        current = "";
      }
    } else current += character;
  }
  if (quote) errors.push("Close the quoted search phrase.");
  if (escape) current += "\\";
  if (current) raw.push(current);
  for (let value of raw) {
    const exclude = value.startsWith("-") && value.length > 1;
    if (exclude) value = value.slice(1);
    const separator = value.indexOf(":");
    if (separator === -1) {
      tokens.push({ kind: "text", value, exclude });
      continue;
    }
    const field = value.slice(0, separator);
    const content = value.slice(separator + 1);
    if (!content) {
      errors.push(`Add a value after ${field}:`);
      continue;
    }
    if (field === "state") tokens.push({ kind: "state", value: content, exclude });
    else if (field === "before" || field === "after") {
      if (!validDate(content)) errors.push(`${field}: expects a YYYY-MM-DD date.`);
      else tokens.push({ kind: field, value: content, exclude });
    } else if (field === "has") tokens.push({ kind: "has", value: content, exclude });
    else tokens.push({ kind: "field", field, value: content, exclude });
  }
  return { tokens, errors };
}
export function queryRecords(
  records: OperationRecord[],
  resource: ResourceDefinition,
  context: RegistryContext,
  options: QueryOptions,
): { records: OperationRecord[]; errors: string[] } {
  const parsed = parseQuery(options.query);
  const output = records.filter((record) => {
    if (record.resourceId !== resource.id || (!options.showArchived && record.archived))
      return false;
    if (options.state && options.state !== "All" && record.state !== options.state) return false;
    const values = recordValues(record);
    if (options.predicates?.some((predicate) => !matchesPredicate(values, predicate, context)))
      return false;
    return parsed.tokens.every((token) => {
      let matches = false;
      if (token.kind === "state")
        matches = record.state.toLowerCase().includes(token.value.toLowerCase());
      if (token.kind === "has")
        matches =
          values[token.value] !== undefined &&
          values[token.value] !== "" &&
          values[token.value] !== false;
      if (token.kind === "before")
        matches =
          String(record.values[resource.dateField] ?? "") < token.value &&
          Boolean(record.values[resource.dateField]);
      if (token.kind === "after")
        matches = String(record.values[resource.dateField] ?? "") > token.value;
      if (token.kind === "field") {
        const field = resource.fields.find((field) => field.name === token.field);
        matches =
          Boolean(field) &&
          displayValue(values[token.field!], field, context)
            .toLowerCase()
            .includes(token.value.toLowerCase());
      }
      if (token.kind === "text") {
        const haystack = [
          record.reference,
          record.state,
          ...resource.searchFields.map((name) =>
            displayValue(
              record.values[name],
              resource.fields.find((field) => field.name === name),
              context,
            ),
          ),
        ]
          .join(" ")
          .toLowerCase();
        matches = haystack.includes(token.value.toLowerCase());
      }
      return token.exclude ? !matches : matches;
    });
  });
  const direction = options.direction === "asc" ? 1 : -1;
  output.sort((a, b) => {
    const av = recordValues(a)[options.sortField];
    const bv = recordValues(b)[options.sortField];
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * direction;
    const field = resource.fields.find((field) => field.name === options.sortField);
    const compared = displayValue(av, field, context).localeCompare(
      displayValue(bv, field, context),
      "en",
      { numeric: true, sensitivity: "base" },
    );
    if (field?.kind === "date" || options.sortField.startsWith("_"))
      return (
        String(av ?? "").localeCompare(String(bv ?? "")) * direction ||
        a.reference.localeCompare(b.reference)
      );
    return compared * direction || a.reference.localeCompare(b.reference);
  });
  return { records: output, errors: parsed.errors };
}
export function computeMetrics(
  records: OperationRecord[],
  resource: ResourceDefinition,
  context: RegistryContext,
): MetricResult[] {
  const active = records.filter((record) => record.resourceId === resource.id && !record.archived);
  return resource.metrics.map((metric) => {
    const selected = active.filter(
      (record) => !metric.where || matchesPredicate(recordValues(record), metric.where, context),
    );
    const values = selected
      .map((record) => record.values[metric.field ?? ""])
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    let value = selected.length;
    if (metric.operation === "sum") value = values.reduce((sum, value) => sum + value, 0);
    if (metric.operation === "average")
      value = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    if (metric.operation === "minimum") value = values.length ? Math.min(...values) : 0;
    if (metric.operation === "maximum") value = values.length ? Math.max(...values) : 0;
    return {
      id: metric.id,
      label: metric.label,
      value,
      format: metric.format,
      count: selected.length,
    };
  });
}
export function computeFacets(
  records: OperationRecord[],
  resource: ResourceDefinition,
  context: RegistryContext,
): Facet[] {
  return resource.fields
    .filter((field) => ["choice", "object", "member", "location", "toggle"].includes(field.kind))
    .map((field) => {
      const counts = new Map<string, { label: string; count: number }>();
      for (const record of records.filter(
        (record) => record.resourceId === resource.id && !record.archived,
      )) {
        const raw = String(record.values[field.name] ?? "");
        if (!raw) continue;
        const existing = counts.get(raw);
        counts.set(raw, {
          label: displayValue(record.values[field.name], field, context),
          count: (existing?.count ?? 0) + 1,
        });
      }
      return {
        field: field.name,
        values: [...counts.entries()]
          .map(([value, info]) => ({ value, ...info }))
          .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
      };
    });
}
export function calendarMonth(
  records: OperationRecord[],
  resource: ResourceDefinition,
  year: number,
  month: number,
  monday: boolean,
): CalendarDay[] {
  const start = new Date(year, month, 1, 12);
  const offset = (start.getDay() + (monday ? 6 : 0)) % 7;
  start.setDate(start.getDate() - offset);
  const days: CalendarDay[] = [];
  for (let index = 0; index < 42; index++) {
    const day = new Date(start);
    day.setDate(day.getDate() + index);
    const date = localDate(day);
    days.push({
      date,
      inMonth: day.getMonth() === month,
      isToday: date === localDate(),
      records: records.filter(
        (record) => !record.archived && record.values[resource.dateField] === date,
      ),
    });
  }
  return days;
}
export function operationsSummary(
  db: OperationsWorkspace,
  resources: ResourceDefinition[],
): OperationsSummary {
  const active = db.records.filter((record) => !record.archived);
  const complete = (record: OperationRecord) =>
    resources
      .find((resource) => resource.id === record.resourceId)
      ?.states.find((state) => state.id === record.state)?.terminal ?? false;
  const byResource = resources.map((resource) => ({
    resourceId: resource.id,
    label: resource.label,
    count: active.filter((record) => record.resourceId === resource.id).length,
    active: active.filter((record) => record.resourceId === resource.id && !complete(record))
      .length,
  }));
  const categories = [...new Set(resources.map((resource) => resource.category))];
  return {
    total: db.records.length,
    active: active.filter((record) => !complete(record)).length,
    archived: db.records.length - active.length,
    completed: active.filter(complete).length,
    overdue: active.filter((record) => {
      const resource = resources.find((resource) => resource.id === record.resourceId);
      return (
        resource &&
        !complete(record) &&
        typeof record.values[resource.dateField] === "string" &&
        String(record.values[resource.dateField]) < localDate()
      );
    }).length,
    byCategory: categories.map((category) => ({
      category,
      count: active.filter(
        (record) =>
          resources.find((resource) => resource.id === record.resourceId)?.category === category,
      ).length,
    })),
    byResource,
  };
}
