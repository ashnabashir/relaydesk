import test from "node:test";
import assert from "node:assert/strict";
import { demoWorkspace } from "../fixtures.ts";
import { localDate } from "../model.ts";
import { validateWorkspace } from "../engine.ts";
import { resources } from "./resources/index.ts";
import { definitionIssues } from "./definitions.ts";
import {
  archiveRecord,
  bulkTransition,
  commitOperations,
  createRecord,
  duplicateRecord,
  emptyOperations,
  newValues,
  restoreRevision,
  saveView,
  transitionRecord,
  updateRecord,
} from "./commands.ts";
import { encodeCsv, exportRecords, importRecords, parseCsv, previewImport } from "./csv.ts";
import {
  calendarMonth,
  computeFacets,
  computeMetrics,
  operationsSummary,
  parseQuery,
  queryRecords,
} from "./query.ts";
import { assertOperations, transitionIssues, validateRecord } from "./validation.ts";
import { blank, compare, displayValue, safeExternalUrl, valuesEqual } from "./values.ts";
import type { OperationsWorkspace, RegistryContext, ResourceDefinition, Values } from "./types.ts";
const context = (): RegistryContext => ({
  workspace: demoWorkspace(),
  resources,
});
function populated(resource: ResourceDefinition, suffix = "one"): Values {
  const db = context();
  const values = newValues(resource, db);
  for (const field of resource.fields) {
    if (field.kind === "toggle") values[field.name] = true;
    else if (field.kind === "date") values[field.name] = localDate();
    else if (field.kind === "choice") values[field.name] = field.options?.[0]?.value ?? "";
    else if (field.kind === "object") values[field.name] = db.workspace.objects[0].id;
    else if (field.kind === "member") values[field.name] = db.workspace.members[0].id;
    else if (field.kind === "location") values[field.name] = db.workspace.locations[0].id;
    else if (field.kind === "number" || field.kind === "money")
      values[field.name] = Math.max(field.minimum ?? 0, 1);
    else if (field.kind === "url") values[field.name] = "https://example.invalid/study";
    else if (field.kind === "tags") values[field.name] = ["fictional", suffix];
    else values[field.name] = `Demo ${field.name} ${suffix}`;
  }
  return values;
}
const first = resources.find((resource) => resource.id === "acquisitions")!;
test("every resource definition has consistent fields, workflow, views, and metrics", () => {
  assert.equal(resources.length, 28);
  assert.deepEqual(definitionIssues(resources), []);
});
for (const resource of resources) {
  test(`${resource.id}: valid records can be created and included in a workspace backup`, () => {
    const ctx = context();
    const db = commitOperations(emptyOperations(), ctx, (draft) =>
      createRecord(draft, resource.id, populated(resource), ctx),
    );
    assert.equal(db.records.length, 1);
    assert.equal(db.records[0].state, resource.initialState);
    assert.equal(db.records[0].revision, 1);
    assert.equal(db.events[0].action, "Record created");
    assert.doesNotThrow(() => validateWorkspace({ ...ctx.workspace, operations: db }));
  });
  test(`${resource.id}: all forward workflow stages are reachable with complete review evidence`, () => {
    const ctx = context();
    let db = commitOperations(emptyOperations(), ctx, (draft) =>
      createRecord(draft, resource.id, populated(resource), ctx),
    );
    const visited = new Set<string>();
    for (let step = 0; step < resource.states.length + 2; step++) {
      const record = db.records[0];
      if (resource.states.find((state) => state.id === record.state)?.terminal) break;
      visited.add(record.state);
      const transition = resource.transitions.find(
        (transition) => transition.from.includes(record.state) && !visited.has(transition.to),
      );
      assert.ok(transition, `No forward transition from ${record.state}`);
      assert.deepEqual(
        transitionIssues(resource, record, transition.id, ctx, "Fictional review completed."),
        [],
      );
      db = commitOperations(db, ctx, (draft) =>
        transitionRecord(draft, record.id, transition.id, ctx, "Fictional review completed."),
      );
    }
    assert.ok(resource.states.find((state) => state.id === db.records[0].state)?.terminal);
    assert.doesNotThrow(() => assertOperations(db, ctx));
    assert.ok(db.records[0].revisions.length > 0);
  });
  test(`${resource.id}: missing mandatory title prevents any committed record`, () => {
    const ctx = context();
    const db = emptyOperations();
    const values = populated(resource);
    values[resource.titleField] = "";
    assert.throws(
      () => commitOperations(db, ctx, (draft) => createRecord(draft, resource.id, values, ctx)),
      /required/,
    );
    assert.equal(db.records.length, 0);
    assert.equal(db.events.length, 0);
  });
  test(`${resource.id}: record views, calendar, facets, and metrics handle populated data`, () => {
    const ctx = context();
    const db = emptyOperations();
    const record = createRecord(db, resource.id, populated(resource), ctx);
    const result = queryRecords(db.records, resource, ctx, {
      query: "",
      state: "All",
      showArchived: false,
      sortField: resource.dateField,
      direction: "asc",
    });
    assert.equal(result.records[0].id, record.id);
    assert.equal(computeMetrics(db.records, resource, ctx).length, resource.metrics.length);
    assert.ok(Array.isArray(computeFacets(db.records, resource, ctx)));
    const now = new Date();
    const calendar = calendarMonth(db.records, resource, now.getFullYear(), now.getMonth(), true);
    assert.equal(calendar.length, 42);
    assert.equal(calendar.flatMap((day) => day.records).length, 1);
  });
}
test("failed mutations cannot leak partial record changes or events", () => {
  const ctx = context();
  const db = emptyOperations();
  createRecord(db, first.id, populated(first), ctx);
  const before = JSON.stringify(db);
  assert.throws(() =>
    commitOperations(db, ctx, (draft) => {
      draft.records[0].values.title = "Changed";
      transitionRecord(draft, draft.records[0].id, "approve", ctx, "Invalid early approval");
    }),
  );
  assert.equal(JSON.stringify(db), before);
});
test("revision conflicts reject stale editor saves", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  updateRecord(
    db,
    record.id,
    { ...record.values, title: "First change" },
    1,
    ctx,
    "Fictional edit",
  );
  assert.throws(
    () =>
      updateRecord(db, record.id, { ...record.values, title: "Stale edit" }, 1, ctx, "Old editor"),
    /changed while/,
  );
  assert.equal(record.values.title, "First change");
});
test("record edits preserve previous values and audit field differences", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  const before = record.values.title;
  updateRecord(
    db,
    record.id,
    { ...record.values, title: "Revised fictional title" },
    1,
    ctx,
    "Correct title",
  );
  assert.equal(record.revision, 2);
  assert.equal(record.revisions[0].values.title, before);
  assert.deepEqual(
    db.events[0].changes.find((change) => change.field === "title"),
    { field: "title", previous: before, next: "Revised fictional title" },
  );
});
test("revision restoration restores fields through normal validation", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  const original = record.values.title;
  updateRecord(
    db,
    record.id,
    { ...record.values, title: "Changed title" },
    1,
    ctx,
    "Title correction",
  );
  restoreRevision(db, record.id, 1, ctx, "Restore original evidence");
  assert.equal(record.values.title, original);
  assert.equal(record.revision, 3);
  assert.equal(record.state, "Draft");
});
test("revision retention keeps the latest thirty previous revisions", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  for (let index = 0; index < 35; index++)
    updateRecord(
      db,
      record.id,
      { ...record.values, title: `Fictional revision ${index}` },
      record.revision,
      ctx,
      "Revision retention exercise",
    );
  assert.equal(record.revisions.length, 30);
  assert.equal(record.revisions[0].number, 35);
  assert.equal(record.revisions.at(-1)?.number, 6);
});
test("archived records are retained, hidden by default, and cannot advance", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  archiveRecord(db, record.id, true, "Duplicate planning record");
  assert.equal(db.records.length, 1);
  assert.throws(() => transitionRecord(db, record.id, "assess", ctx, "Attempt"), /Restore/);
  assert.equal(
    queryRecords(db.records, first, ctx, {
      query: "",
      state: "All",
      showArchived: false,
      sortField: "_updated",
      direction: "asc",
    }).records.length,
    0,
  );
  archiveRecord(db, record.id, false, "Needed for revised proposal");
  assert.equal(record.archived, false);
});
test("bulk workflow commands are atomic when one record is not eligible", () => {
  const ctx = context();
  const db = emptyOperations();
  const a = createRecord(db, first.id, populated(first, "first"), ctx);
  const b = createRecord(db, first.id, populated(first, "second"), ctx);
  transitionRecord(db, b.id, "assess", ctx, "Second already started");
  const before = JSON.stringify(db);
  assert.throws(() =>
    commitOperations(db, ctx, (draft) =>
      bulkTransition(draft, [a.id, b.id], "assess", ctx, "Bulk review"),
    ),
  );
  assert.equal(JSON.stringify(db), before);
});
test("workflow checks prevent skipping review evidence", () => {
  const ctx = context();
  const db = emptyOperations();
  const values = populated(first);
  values.provenanceComplete = false;
  const record = createRecord(db, first.id, values, ctx);
  transitionRecord(db, record.id, "assess", ctx, "Assess");
  assert.throws(() => transitionRecord(db, record.id, "submit", ctx, "Submit"), /requirement/);
});
test("locked terminal records must reopen before editing", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  transitionRecord(db, record.id, "assess", ctx, "Assess");
  transitionRecord(db, record.id, "submit", ctx, "Submit");
  transitionRecord(db, record.id, "approve", ctx, "Approve fictional proposal");
  assert.throws(
    () => updateRecord(db, record.id, record.values, record.revision, ctx, "Attempt"),
    /locked/,
  );
  transitionRecord(db, record.id, "reopen", ctx, "Review new evidence");
  assert.doesNotThrow(() =>
    updateRecord(db, record.id, record.values, record.revision, ctx, "New evidence recorded"),
  );
});
test("saved view names are unique within a resource", () => {
  const ctx = context();
  const db = emptyOperations();
  const view = {
    id: "view-1",
    resourceId: first.id,
    name: "My queue",
    query: "study",
    state: "All",
    sortField: "_updated",
    direction: "desc" as const,
    showArchived: false,
  };
  saveView(db, view, ctx);
  assert.throws(
    () => saveView(db, { ...view, id: "view-2", name: "my queue" }, ctx),
    /already exists/,
  );
});
test("CSV parser supports escaped quotes, commas, CRLF, and multiline cells", () => {
  assert.deepEqual(parseCsv('a,b\r\n"one, two","line 1\nline ""2"""\r\n'), [
    ["a", "b"],
    ["one, two", 'line 1\nline "2"'],
  ]);
});
test("CSV parser rejects an unclosed quoted field", () => {
  assert.throws(() => parseCsv('a,b\n"unfinished'), /unclosed/);
});
test("CSV export neutralizes spreadsheet formulas", () => {
  const output = encodeCsv([["=SUM(A1:A2)", "+1", "@test", "-2"]]);
  assert.ok(output.includes("'=SUM"));
  assert.ok(output.includes("'+1"));
  assert.ok(output.includes("'@test"));
  assert.ok(output.includes("'-2"));
});
test("raw CSV export and validated reimport retain typed values", () => {
  const ctx = context();
  const db = emptyOperations();
  createRecord(db, first.id, populated(first), ctx);
  const exported = exportRecords(db.records, first, ctx, true);
  const preview = previewImport(exported, first, ctx, []);
  assert.deepEqual(preview.errors, []);
  const restored = emptyOperations();
  assert.equal(importRecords(restored, first, preview, ctx), 1);
  assert.equal(restored.records[0].values.quantity, 1);
  assert.equal(restored.records[0].values.provenanceComplete, true);
});
test("CSV preview blocks duplicate unique fields in the same import", () => {
  const ctx = context();
  const resource = resources.find((resource) => resource.id === "insurance")!;
  const db = emptyOperations();
  createRecord(db, resource.id, populated(resource), ctx);
  const exported = exportRecords(db.records, resource, ctx, true);
  const rows = parseCsv(exported);
  const repeated = encodeCsv([rows[0], rows[1], rows[1]]);
  const preview = previewImport(repeated, resource, ctx, []);
  assert.ok(
    preview.errors.some((row) => row.issues.some((issue) => issue.message.includes("unique"))),
  );
});
test("malformed import never writes valid earlier rows", () => {
  const ctx = context();
  const db = emptyOperations();
  const preview = previewImport('title\n"Only a title"', first, ctx, []);
  assert.ok(preview.errors.length > 0);
  assert.throws(() => importRecords(db, first, preview, ctx), /Resolve/);
  assert.equal(db.records.length, 0);
});
test("advanced queries support phrases, field filters, exclusions, and dates", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  const query = `title:"Demo title" -unrelated state:Draft after:2020-01-01`;
  const result = queryRecords(db.records, first, ctx, {
    query,
    state: "All",
    showArchived: false,
    sortField: "_reference",
    direction: "asc",
  });
  assert.equal(result.records[0].id, record.id);
  assert.deepEqual(result.errors, []);
  assert.ok(parseQuery("before:invalid").errors.length);
  assert.ok(parseQuery('"unclosed').errors.length);
});
test("calendar handles month boundaries and both week-start settings", () => {
  const monday = calendarMonth([], first, 2026, 1, true);
  const sunday = calendarMonth([], first, 2026, 1, false);
  assert.equal(monday[0].date, "2026-01-26");
  assert.equal(sunday[0].date, "2026-02-01");
  assert.equal(monday.length, 42);
  assert.equal(new Set(monday.map((day) => day.date)).size, 42);
});
test("numeric metrics keep zero as a legitimate value", () => {
  const ctx = context();
  const db = emptyOperations();
  const values = populated(first);
  values.purchaseCost = 0;
  createRecord(db, first.id, values, ctx);
  assert.equal(
    computeMetrics(db.records, first, ctx).find((metric) => metric.id === "cost")?.value,
    0,
  );
  assert.equal(compare(0, "eq", 0), true);
  assert.equal(blank(0), false);
  assert.equal(blank(false), false);
});
test("external links reject script schemes and embedded credentials", () => {
  assert.equal(safeExternalUrl("javascript:alert(1)"), null);
  assert.equal(
    safeExternalUrl(["https://", "demo", ":", "sample", "@", "example.invalid/"].join("")),
    null,
  );
  assert.equal(safeExternalUrl("https://example.invalid/study"), "https://example.invalid/study");
});
test("whole-workspace backup validation rejects malformed operations records", () => {
  const db = demoWorkspace();
  db.operations = {
    version: 1,
    records: [{ id: "bad" }],
    events: [],
    views: [],
    favorites: [],
  } as unknown as OperationsWorkspace;
  assert.throws(() => validateWorkspace(db));
});
test("duplicate records reset workflow and allocate a new reference", () => {
  const ctx = context();
  const db = emptyOperations();
  const source = createRecord(db, first.id, populated(first), ctx);
  transitionRecord(db, source.id, "assess", ctx, "Assess");
  const copy = duplicateRecord(db, source.id, ctx);
  assert.notEqual(copy.reference, source.reference);
  assert.equal(copy.state, first.initialState);
  assert.equal(copy.revision, 1);
  assert.equal(copy.revisions.length, 0);
});
test("summary separates archived, active, completed, and per-resource counts", () => {
  const ctx = context();
  const db = emptyOperations();
  const a = createRecord(db, first.id, populated(first, "first"), ctx);
  createRecord(db, first.id, populated(first, "second"), ctx);
  archiveRecord(db, a.id, true, "Archive fictional example");
  const summary = operationsSummary(db, resources);
  assert.equal(summary.total, 2);
  assert.equal(summary.archived, 1);
  assert.equal(summary.active, 1);
  assert.equal(summary.byResource.find((item) => item.resourceId === first.id)?.count, 1);
});
test("typed field validation rejects unknown choices and non-finite numbers", () => {
  const ctx = context();
  const values = populated(first);
  values.method = "Unknown option";
  values.purchaseCost = Infinity;
  assert.ok(validateRecord(first, values, ctx).some((issue) => issue.field === "method"));
  assert.ok(validateRecord(first, values, ctx).some((issue) => issue.field === "purchaseCost"));
});
test("display helpers preserve reference labels and array equality", () => {
  const ctx = context();
  const field = first.fields.find((field) => field.name === "ownerId")!;
  assert.equal(
    displayValue(ctx.workspace.members[0].id, field, ctx),
    ctx.workspace.members[0].name,
  );
  assert.equal(valuesEqual(["a", "b"], ["a", "b"]), true);
  assert.equal(valuesEqual(["a", "b"], ["b", "a"]), false);
});
test("duplicating a record with a unique policy identifier creates a distinct valid identifier", () => {
  const ctx = context();
  const resource = resources.find((resource) => resource.id === "insurance")!;
  const db = emptyOperations();
  const source = createRecord(db, resource.id, populated(resource), ctx);
  const copy = duplicateRecord(db, source.id, ctx);
  assert.notEqual(copy.values.policyReference, source.values.policyReference);
  assert.doesNotThrow(() => assertOperations(db, ctx));
});
test("new records cannot assign inactive team members", () => {
  const ctx = context();
  ctx.workspace.members[0].active = false;
  const values = populated(first);
  assert.ok(
    validateRecord(first, values, ctx).some((issue) =>
      issue.message.includes("active team member"),
    ),
  );
});
test("imported revisions reject fields outside the resource schema", () => {
  const ctx = context();
  const db = emptyOperations();
  const record = createRecord(db, first.id, populated(first), ctx);
  updateRecord(db, record.id, record.values, 1, ctx, "Fictional review");
  record.revisions[0].values.unknownPayload = "Unrecognized field";
  assert.throws(() => assertOperations(db, ctx), /outside its defined schema/);
});
test("audit changes reject unexpected structured values", () => {
  const ctx = context();
  const db = emptyOperations();
  createRecord(db, first.id, populated(first), ctx);
  (db.events[0].changes[0] as unknown as { next: object }).next = {
    unexpected: true,
  };
  assert.throws(() => assertOperations(db, ctx), /audit change value/);
});
