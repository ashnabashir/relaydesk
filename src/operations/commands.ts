import { id } from "../model.ts";
import type {
  OperationEvent,
  OperationRecord,
  OperationsWorkspace,
  RegistryContext,
  ResourceDefinition,
  SavedView,
  Values,
} from "./types.ts";
import { defaultValue, normalizeValues, resolveValue, valuesEqual } from "./values.ts";
import {
  assertOperations,
  OperationsError,
  transitionIssues,
  validateRecord,
} from "./validation.ts";
export function emptyOperations(): OperationsWorkspace {
  return { version: 1, records: [], events: [], views: [], favorites: [] };
}
export function newValues(resource: ResourceDefinition, context: RegistryContext): Values {
  return Object.fromEntries(
    resource.fields.map((field) => [field.name, defaultValue(field, context)]),
  );
}
function event(
  db: OperationsWorkspace,
  record: OperationRecord,
  action: string,
  reason: string,
  previous?: Values,
): void {
  const changes: OperationEvent["changes"] = [];
  const before = previous ?? {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(record.values)])) {
    if (!valuesEqual(before[key], record.values[key]))
      changes.push({
        field: key,
        previous: before[key] ?? null,
        next: record.values[key] ?? null,
      });
  }
  db.events.unshift({
    id: id("OP-EVT"),
    recordId: record.id,
    resourceId: record.resourceId,
    action,
    at: new Date().toISOString(),
    reason: reason.trim(),
    changes,
  });
  db.events = db.events.slice(0, 2000);
}
function snapshot(record: OperationRecord, reason: string): void {
  record.revisions.unshift({
    number: record.revision,
    at: record.updated,
    reason,
    state: record.state,
    values: structuredClone(record.values),
  });
  record.revisions = record.revisions.slice(0, 30);
  record.revision += 1;
  record.updated = new Date().toISOString();
}
function findRecord(db: OperationsWorkspace, recordId: string): OperationRecord {
  const record = db.records.find((record) => record.id === recordId);
  if (!record)
    throw new OperationsError([{ field: "_record", message: "This record no longer exists." }]);
  return record;
}
function findResource(context: RegistryContext, resourceId: string): ResourceDefinition {
  const resource = context.resources.find((resource) => resource.id === resourceId);
  if (!resource)
    throw new OperationsError([{ field: "_resource", message: "Unknown operations resource." }]);
  return resource;
}
export function commitOperations(
  db: OperationsWorkspace,
  context: RegistryContext,
  mutation: (draft: OperationsWorkspace) => void,
): OperationsWorkspace {
  const draft = structuredClone(db);
  mutation(draft);
  assertOperations(draft, context);
  return draft;
}
export function createRecord(
  db: OperationsWorkspace,
  resourceId: string,
  input: Values,
  context: RegistryContext,
): OperationRecord {
  const resource = findResource(context, resourceId);
  const values = normalizeValues(input, resource.fields);
  const issues = validateRecord(resource, values, context, db.records);
  if (issues.length) throw new OperationsError(issues);
  const number =
    db.records
      .filter((record) => record.resourceId === resourceId)
      .reduce((max, record) => Math.max(max, Number(record.reference.split("-").at(-1)) || 0), 0) +
    1;
  const now = new Date().toISOString();
  const record: OperationRecord = {
    id: id(resource.referencePrefix),
    resourceId,
    reference: `${resource.referencePrefix}-${String(number).padStart(5, "0")}`,
    state: resource.initialState,
    values,
    created: now,
    updated: now,
    revision: 1,
    archived: false,
    revisions: [],
  };
  db.records.push(record);
  event(db, record, "Record created", "Initial entry.");
  return record;
}
export function updateRecord(
  db: OperationsWorkspace,
  recordId: string,
  input: Values,
  expectedRevision: number,
  context: RegistryContext,
  reason: string,
): void {
  const record = findRecord(db, recordId);
  const resource = findResource(context, record.resourceId);
  if (record.revision !== expectedRevision)
    throw new OperationsError([
      {
        field: "_revision",
        message: "This record changed while the editor was open. Reopen the latest revision.",
      },
    ]);
  if (record.archived)
    throw new OperationsError([
      { field: "_archive", message: "Restore this record before editing." },
    ]);
  if (!resource.states.find((state) => state.id === record.state)?.editable)
    throw new OperationsError([
      {
        field: "_state",
        message:
          "This workflow state is locked. Reopen the record through its workflow before editing.",
      },
    ]);
  if (!reason.trim())
    throw new OperationsError([{ field: "_reason", message: "A change reason is required." }]);
  const values = normalizeValues(input, resource.fields);
  for (const field of resource.fields.filter((field) => field.readonly))
    values[field.name] = record.values[field.name];
  const issues = validateRecord(resource, values, context, db.records, record.id);
  if (issues.length) throw new OperationsError(issues);
  const before = structuredClone(record.values);
  snapshot(record, reason);
  record.values = values;
  event(db, record, "Record updated", reason, before);
}
export function transitionRecord(
  db: OperationsWorkspace,
  recordId: string,
  transitionId: string,
  context: RegistryContext,
  reason: string,
): void {
  const record = findRecord(db, recordId);
  const resource = findResource(context, record.resourceId);
  const issues = transitionIssues(resource, record, transitionId, context, reason);
  if (issues.length) throw new OperationsError(issues);
  const transition = resource.transitions.find((transition) => transition.id === transitionId)!;
  const previousState = record.state;
  const before = structuredClone(record.values);
  snapshot(record, reason || transition.label);
  record.state = transition.to;
  for (const [field, value] of Object.entries(transition.setValues ?? {}))
    record.values[field] = resolveValue(value, context) ?? "";
  const validation = validateRecord(resource, record.values, context, db.records, record.id);
  if (validation.length) throw new OperationsError(validation);
  event(db, record, `${previousState} → ${record.state}`, reason || transition.description, before);
}
export function archiveRecord(
  db: OperationsWorkspace,
  recordId: string,
  archived: boolean,
  reason: string,
): void {
  const record = findRecord(db, recordId);
  if (!reason.trim())
    throw new OperationsError([
      {
        field: "_reason",
        message: "Explain why this record is being archived or restored.",
      },
    ]);
  if (record.archived === archived) return;
  snapshot(record, reason);
  record.archived = archived;
  event(db, record, archived ? "Record archived" : "Record restored", reason);
}
export function duplicateRecord(
  db: OperationsWorkspace,
  recordId: string,
  context: RegistryContext,
): OperationRecord {
  const source = findRecord(db, recordId);
  const resource = findResource(context, source.resourceId);
  const values = structuredClone(source.values);
  values[resource.titleField] =
    `${String(values[resource.titleField] ?? resource.singular)} (copy)`;
  for (const field of resource.fields.filter((field) => field.unique)) {
    if (field.kind === "text") {
      const suffix = `-copy-${id("REF").slice(-8)}`;
      values[field.name] =
        `${String(values[field.name] ?? "").slice(0, Math.max(0, (field.maxLength ?? 200) - suffix.length))}${suffix}`;
    } else {
      values[field.name] = defaultValue(field, context);
    }
  }
  const result = createRecord(db, source.resourceId, values, context);
  event(
    db,
    result,
    "Record duplicated",
    `Copied from ${source.reference}. Workflow starts at ${resource.initialState}.`,
  );
  return result;
}
export function restoreRevision(
  db: OperationsWorkspace,
  recordId: string,
  revisionNumber: number,
  context: RegistryContext,
  reason: string,
): void {
  const record = findRecord(db, recordId);
  const revision = record.revisions.find((revision) => revision.number === revisionNumber);
  if (!revision)
    throw new OperationsError([
      { field: "_revision", message: "This revision is no longer retained." },
    ]);
  // Revert the fields through the same update validation without bypassing the current workflow.
  updateRecord(db, recordId, revision.values, record.revision, context, reason);
}
export function bulkTransition(
  db: OperationsWorkspace,
  recordIds: string[],
  transitionId: string,
  context: RegistryContext,
  reason: string,
): void {
  if (!recordIds.length)
    throw new OperationsError([{ field: "_selection", message: "Select at least one record." }]);
  if (recordIds.length > 200)
    throw new OperationsError([
      {
        field: "_selection",
        message: "Select at most 200 records per bulk action.",
      },
    ]);
  for (const recordId of new Set(recordIds))
    transitionRecord(db, recordId, transitionId, context, reason);
}
export function saveView(db: OperationsWorkspace, view: SavedView, context: RegistryContext): void {
  findResource(context, view.resourceId);
  if (!view.name.trim() || view.name.length > 80)
    throw new OperationsError([
      { field: "_view", message: "Give this view a name of 1–80 characters." },
    ]);
  if (
    db.views.some(
      (existing) =>
        existing.id !== view.id &&
        existing.resourceId === view.resourceId &&
        existing.name.toLowerCase() === view.name.toLowerCase(),
    )
  )
    throw new OperationsError([
      {
        field: "_view",
        message: "A saved view with this name already exists.",
      },
    ]);
  const existing = db.views.find((existing) => existing.id === view.id);
  if (existing) Object.assign(existing, view);
  else {
    if (db.views.length >= 200)
      throw new OperationsError([{ field: "_view", message: "Saved view limit reached." }]);
    db.views.push({ ...view, name: view.name.trim() });
  }
}
export function deleteView(db: OperationsWorkspace, viewId: string): void {
  db.views = db.views.filter((view) => view.id !== viewId);
}
export function toggleFavorite(
  db: OperationsWorkspace,
  resourceId: string,
  context: RegistryContext,
): void {
  findResource(context, resourceId);
  db.favorites = db.favorites.includes(resourceId)
    ? db.favorites.filter((value) => value !== resourceId)
    : [...db.favorites, resourceId];
}
