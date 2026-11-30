import { localDate } from "../model.ts";
import type {
  FieldDefinition,
  FieldIssue,
  OperationRecord,
  OperationsWorkspace,
  RegistryContext,
  ResourceDefinition,
  ValidationRule,
  Values,
} from "./types.ts";
import {
  blank,
  fieldVisible,
  matchesPredicate,
  normalizeValues,
  optionsFor,
  recordValues,
  safeExternalUrl,
} from "./values.ts";
export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function validateField(
  field: FieldDefinition,
  values: Values,
  context: RegistryContext,
): FieldIssue[] {
  if (!fieldVisible(field, values, context)) return [];
  const value = values[field.name];
  const issue = (message: string) => [{ field: field.name, message }];
  if (blank(value)) return field.required ? issue(`${field.label} is required.`) : [];
  if (field.kind === "number" || field.kind === "money") {
    if (typeof value !== "number" || !Number.isFinite(value))
      return issue(`${field.label} must be a finite number.`);
    if (field.minimum !== undefined && value < field.minimum)
      return issue(`${field.label} must be at least ${field.minimum}.`);
    if (field.maximum !== undefined && value > field.maximum)
      return issue(`${field.label} must be no more than ${field.maximum}.`);
    if (field.step === 1 && !Number.isInteger(value))
      return issue(`${field.label} must be a whole number.`);
    return [];
  }
  if (field.kind === "toggle")
    return typeof value !== "boolean" ? issue(`${field.label} must be yes or no.`) : [];
  if (field.kind === "tags") {
    if (
      !Array.isArray(value) ||
      value.length > 30 ||
      value.some((tag) => typeof tag !== "string" || tag.length > 80)
    )
      return issue(`${field.label} must contain up to 30 tags of at most 80 characters.`);
    return [];
  }
  if (typeof value !== "string") return issue(`${field.label} must be text.`);
  if (value.length > (field.maxLength ?? (field.kind === "memo" ? 8000 : 200)))
    return issue(`${field.label} is too long.`);
  if (field.kind === "date" && !validDate(value))
    return issue(`${field.label} must be a valid calendar date.`);
  if (field.kind === "url" && !safeExternalUrl(value))
    return issue(`${field.label} must be an HTTP or HTTPS URL without embedded credentials.`);
  if (
    ["choice", "object", "member", "location"].includes(field.kind) &&
    !optionsFor(field, context).some((option) => option.value === value)
  ) {
    if (field.kind === "member" && context.workspace.members.some((member) => member.id === value))
      return [];
    return issue(`Choose an existing value for ${field.label}.`);
  }
  return [];
}
function ruleIssues(rule: ValidationRule, values: Values, context: RegistryContext): FieldIssue[] {
  if (rule.when && !matchesPredicate(values, rule.when, context)) return [];
  const [first, second] = rule.fields;
  const a = values[first];
  const b = values[second];
  const failure = () => [{ field: first, message: rule.message }];
  switch (rule.kind) {
    case "date-order":
      return !blank(a) && !blank(b) && String(a) > String(b) ? failure() : [];
    case "number-order":
      return typeof a === "number" && typeof b === "number" && a > b ? failure() : [];
    case "required-when":
      return rule.fields.some((field) => blank(values[field])) ? failure() : [];
    case "sum-limit": {
      const sum = rule.fields.reduce(
        (total, field) =>
          total + (typeof values[field] === "number" ? (values[field] as number) : 0),
        0,
      );
      return sum > (rule.limit ?? Infinity) ? failure() : [];
    }
    case "distinct":
      return !blank(a) && !blank(b) && a === b ? failure() : [];
    case "positive-when":
      return typeof a !== "number" || a <= 0 ? failure() : [];
    case "not-future":
      return !blank(a) && String(a) > localDate() ? failure() : [];
    case "reference-state": {
      const object = context.workspace.objects.find((object) => object.id === a);
      return object?.status === "With customer" ? failure() : [];
    }
  }
}
export function validateRecord(
  resource: ResourceDefinition,
  values: Values,
  context: RegistryContext,
  records: OperationRecord[] = [],
  recordId?: string,
): FieldIssue[] {
  const normalized = normalizeValues(values, resource.fields);
  const issues = resource.fields.flatMap((field) => validateField(field, normalized, context));
  const existing = records.find((record) => record.id === recordId);
  for (const field of resource.fields.filter((field) => field.kind === "member")) {
    const assigned = normalized[field.name];
    const member = context.workspace.members.find((member) => member.id === assigned);
    if (member && !member.active && existing?.values[field.name] !== assigned) {
      issues.push({
        field: field.name,
        message: `Choose an active team member for ${field.label}.`,
      });
    }
  }
  for (const field of resource.fields.filter((field) => field.unique)) {
    const value = normalized[field.name];
    if (
      !blank(value) &&
      records.some(
        (record) =>
          record.id !== recordId &&
          record.resourceId === resource.id &&
          !record.archived &&
          String(record.values[field.name]).toLowerCase() === String(value).toLowerCase(),
      )
    )
      issues.push({
        field: field.name,
        message: `${field.label} must be unique among active records.`,
      });
  }
  for (const rule of resource.rules) issues.push(...ruleIssues(rule, normalized, context));
  return issues;
}
export function transitionIssues(
  resource: ResourceDefinition,
  record: OperationRecord,
  transitionId: string,
  context: RegistryContext,
  reason: string,
): FieldIssue[] {
  const transition = resource.transitions.find((transition) => transition.id === transitionId);
  if (!transition || !transition.from.includes(record.state))
    return [
      {
        field: "_state",
        message: "This transition is unavailable from the current state.",
      },
    ];
  if (record.archived)
    return [
      {
        field: "_state",
        message: "Restore this record before changing its workflow state.",
      },
    ];
  const issues: FieldIssue[] = [];
  if (transition.reasonRequired && !reason.trim())
    issues.push({
      field: "_reason",
      message: "A reason is required for this workflow action.",
    });
  for (const name of transition.requiredFields) {
    if (blank(record.values[name]))
      issues.push({
        field: name,
        message: `${resource.fields.find((field) => field.name === name)?.label ?? name} must be recorded before ${transition.label.toLowerCase()}.`,
      });
  }
  for (const predicate of transition.predicates)
    if (!matchesPredicate(recordValues(record), predicate, context))
      issues.push({
        field: predicate.field,
        message: `The ${resource.fields.find((field) => field.name === predicate.field)?.label ?? predicate.field} requirement for ${transition.label.toLowerCase()} is not satisfied.`,
      });
  return issues;
}
export class OperationsError extends Error {
  issues: FieldIssue[];
  constructor(issues: FieldIssue[]) {
    super(issues.map((issue) => issue.message).join(" "));
    this.name = "OperationsError";
    this.issues = issues;
  }
}
export function assertOperations(
  value: unknown,
  context: RegistryContext,
): asserts value is OperationsWorkspace {
  const fail = (message: string): never => {
    throw new OperationsError([{ field: "_workspace", message }]);
  };
  if (!value || typeof value !== "object") fail("Operations workspace is required.");
  const db = value as OperationsWorkspace;
  if (db.version !== 1) fail("Unsupported operations backup version.");
  if (!Array.isArray(db.records) || db.records.length > 20000)
    fail("Operations record limit exceeded or invalid list.");
  if (!Array.isArray(db.events) || db.events.length > 2000) fail("Invalid operations event list.");
  if (!Array.isArray(db.views) || db.views.length > 200) fail("Invalid saved view list.");
  if (
    !Array.isArray(db.favorites) ||
    db.favorites.some(
      (id) => typeof id !== "string" || !context.resources.some((resource) => resource.id === id),
    )
  )
    fail("Invalid favorite resources.");
  const ids = new Set<string>();
  const references = new Set<string>();
  for (const record of db.records) {
    if (!record || typeof record.id !== "string" || ids.has(record.id))
      fail("Duplicate or invalid operations record ID.");
    ids.add(record.id);
    const resource = context.resources.find((resource) => resource.id === record.resourceId);
    if (!resource) fail("Unknown operations resource.");
    if (
      typeof record.reference !== "string" ||
      !record.reference ||
      references.has(record.reference)
    )
      fail("Duplicate or invalid operations reference.");
    references.add(record.reference);
    if (
      typeof record.archived !== "boolean" ||
      !Number.isInteger(record.revision) ||
      record.revision < 1
    )
      fail("Invalid record revision or archive flag.");
    if (
      typeof record.created !== "string" ||
      typeof record.updated !== "string" ||
      !Number.isFinite(Date.parse(record.created)) ||
      !Number.isFinite(Date.parse(record.updated))
    )
      fail("Invalid record timestamps.");
    if (!resource!.states.some((state) => state.id === record.state))
      fail("Unknown record workflow state.");
    if (!record.values || typeof record.values !== "object" || Array.isArray(record.values))
      fail("Invalid record values.");
    if (
      Object.keys(record.values).some(
        (name) => !resource!.fields.some((field) => field.name === name),
      )
    )
      fail("Record contains values outside its defined schema.");
    const issues = validateRecord(resource!, record.values, context, db.records, record.id);
    if (issues.length) throw new OperationsError(issues);
    if (!Array.isArray(record.revisions) || record.revisions.length > 30)
      fail("Invalid revision history.");
    for (const revision of record.revisions) {
      if (
        !revision ||
        !Number.isInteger(revision.number) ||
        typeof revision.reason !== "string" ||
        !Number.isFinite(Date.parse(revision.at)) ||
        !resource!.states.some((state) => state.id === revision.state) ||
        !revision.values ||
        typeof revision.values !== "object"
      )
        fail("Invalid revision snapshot.");
      if (
        revision.number < 1 ||
        revision.number >= record.revision ||
        revision.reason.length > 2000 ||
        Array.isArray(revision.values)
      )
        fail("Invalid revision sequence or reason.");
      if (
        Object.keys(revision.values).some(
          (name) => !resource!.fields.some((field) => field.name === name),
        )
      )
        fail("Revision contains values outside its defined schema.");
      const historicalIssues = resource!.fields.flatMap((field) =>
        validateField(field, revision.values, context),
      );
      if (historicalIssues.length) throw new OperationsError(historicalIssues);
    }
    if (
      new Set(record.revisions.map((revision) => revision.number)).size !== record.revisions.length
    )
      fail("Revision numbers must be unique within a record.");
  }
  for (const event of db.events) {
    if (
      !event ||
      typeof event.id !== "string" ||
      typeof event.recordId !== "string" ||
      typeof event.resourceId !== "string" ||
      typeof event.action !== "string" ||
      typeof event.reason !== "string" ||
      !Number.isFinite(Date.parse(event.at)) ||
      !Array.isArray(event.changes)
    )
      fail("Invalid operations audit event.");
    if (event.reason.length > 2000 || event.changes.length > 100)
      fail("Audit event text or change limit exceeded.");
    for (const change of event.changes) {
      if (!change || typeof change.field !== "string") fail("Invalid audit field change.");
      for (const value of [change.previous, change.next]) {
        const acceptable =
          value === null ||
          typeof value === "boolean" ||
          (typeof value === "number" && Number.isFinite(value)) ||
          (typeof value === "string" && value.length <= 10000) ||
          (Array.isArray(value) &&
            value.length <= 30 &&
            value.every((item) => typeof item === "string" && item.length <= 80));
        if (!acceptable) fail("Invalid audit change value.");
      }
    }
  }
  for (const view of db.views) {
    if (
      !view ||
      typeof view.id !== "string" ||
      typeof view.name !== "string" ||
      view.name.length > 80 ||
      !context.resources.some((resource) => resource.id === view.resourceId) ||
      typeof view.query !== "string" ||
      typeof view.state !== "string" ||
      typeof view.sortField !== "string" ||
      !["asc", "desc"].includes(view.direction) ||
      typeof view.showArchived !== "boolean"
    )
      fail("Invalid saved view.");
  }
}
