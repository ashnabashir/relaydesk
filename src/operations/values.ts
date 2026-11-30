import { localDate, shiftDate } from "../model.ts";
import type {
  Comparison,
  FieldDefinition,
  Predicate,
  RegistryContext,
  Value,
  Values,
  OperationRecord,
} from "./types.ts";
export function blank(value: Value | undefined | null): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}
export function resolveValue(
  value: Value | undefined,
  context?: RegistryContext,
): Value | undefined {
  if (value === "$today") return localDate();
  if (value === "$tomorrow") return shiftDate(localDate(), 1);
  if (value === "$next-week") return shiftDate(localDate(), 7);
  if (value === "$next-month") return shiftDate(localDate(), 30);
  if (value === "$first-item") return context?.workspace.objects[0]?.id ?? "";
  if (value === "$first-member")
    return context?.workspace.members.find((member) => member.active)?.id ?? "";
  if (value === "$first-location") return context?.workspace.locations[0]?.id ?? "";
  return value;
}
export function compare(left: Value | undefined, operator: Comparison, right?: Value): boolean {
  if (operator === "set") return !blank(left);
  if (operator === "unset") return blank(left);
  if (operator === "eq")
    return Array.isArray(left) || Array.isArray(right)
      ? JSON.stringify(left) === JSON.stringify(right)
      : left === right;
  if (operator === "ne") return !compare(left, "eq", right);
  if (operator === "contains")
    return Array.isArray(left)
      ? left.some((item) => item.toLowerCase().includes(String(right).toLowerCase()))
      : String(left ?? "")
          .toLowerCase()
          .includes(String(right ?? "").toLowerCase());
  if (blank(left) || blank(right)) return false;
  if (typeof left === "number" && typeof right === "number") {
    if (operator === "gt") return left > right;
    if (operator === "gte") return left >= right;
    if (operator === "lt") return left < right;
    return left <= right;
  }
  const a = String(left);
  const b = String(right);
  if (operator === "gt") return a > b;
  if (operator === "gte") return a >= b;
  if (operator === "lt") return a < b;
  return a <= b;
}
export function matchesPredicate(
  values: Values,
  predicate: Predicate,
  context?: RegistryContext,
): boolean {
  return compare(
    values[predicate.field],
    predicate.operator,
    resolveValue(predicate.value, context),
  );
}
export function recordValues(record: OperationRecord): Values {
  return {
    ...record.values,
    _state: record.state,
    _reference: record.reference,
    _created: record.created,
    _updated: record.updated,
    _archived: record.archived,
  };
}
export function fieldVisible(
  field: FieldDefinition,
  values: Values,
  context?: RegistryContext,
): boolean {
  return !field.showWhen || matchesPredicate(values, field.showWhen, context);
}
export function defaultValue(field: FieldDefinition, context: RegistryContext): Value {
  const defined = resolveValue(field.initial, context);
  if (defined !== undefined) return defined;
  if (field.kind === "toggle") return false;
  if (field.kind === "tags") return [];
  if (field.kind === "number" || field.kind === "money") return field.minimum ?? 0;
  return "";
}
export function optionsFor(
  field: FieldDefinition,
  context: RegistryContext,
): { value: string; label: string }[] {
  if (field.kind === "object")
    return context.workspace.objects.map((item) => ({
      value: item.id,
      label: `${item.accession} · ${item.title}`,
    }));
  if (field.kind === "member")
    return context.workspace.members
      .filter((member) => member.active)
      .map((member) => ({ value: member.id, label: member.name }));
  if (field.kind === "location")
    return context.workspace.locations.map((location) => ({
      value: location.id,
      label: location.name,
    }));
  return field.options ?? [];
}
export function displayValue(
  value: Value | undefined,
  field: FieldDefinition | undefined,
  context: RegistryContext,
): string {
  if (blank(value)) return "—";
  if (field?.kind === "toggle") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (field && ["object", "member", "location", "choice"].includes(field.kind)) {
    return (
      optionsFor(field, context).find((option) => option.value === value)?.label ?? String(value)
    );
  }
  if (field?.kind === "money" && typeof value === "number")
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: context.workspace.settings.currency,
    }).format(value);
  if (field?.kind === "number" && typeof value === "number")
    return new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format(value);
  if (field?.kind === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return new Date(`${value}T12:00:00`).toLocaleDateString("en", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  return String(value);
}
export function normalizeValues(values: Values, fields: FieldDefinition[]): Values {
  const output: Values = {};
  for (const field of fields) {
    const value = values[field.name];
    if (value === undefined) continue;
    if (typeof value === "string" && field.kind !== "memo") output[field.name] = value.trim();
    else if (Array.isArray(value))
      output[field.name] = [...new Set(value.map((tag) => tag.trim()).filter(Boolean))];
    else output[field.name] = value;
  }
  return output;
}
export function valuesEqual(a: Value | undefined, b: Value | undefined): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, index) => item === b[index]);
  return a === b;
}
export function safeFilename(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "relaydesk-export"
  );
}
export function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
