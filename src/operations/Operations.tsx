import { useState } from "react";
import { Empty, Icon, Modal, Search } from "../ui";
import { id } from "../model";
import { downloadFile } from "../persistence";
import { resources } from "./resources";
import type {
  OperationRecord,
  OperationsWorkspace,
  QueryOptions,
  RegistryContext,
  SavedView,
  Values,
} from "./types";
import type { Workspace } from "../model";
import {
  archiveRecord,
  bulkTransition,
  commitOperations,
  createRecord,
  deleteView,
  duplicateRecord,
  emptyOperations,
  restoreRevision,
  saveView,
  toggleFavorite,
  transitionRecord,
  updateRecord,
} from "./commands";
import { operationsSummary, queryRecords } from "./query";
import { exportRecords, importRecords } from "./csv";
import { safeFilename } from "./values";
import { RecordForm } from "./RecordForm";
import { ActionDialog, RecordDetail } from "./RecordDetail";
import { RecordBoard, RecordCalendar, RecordInsights, RecordTable } from "./RecordViews";
import { ImportDialog } from "./ImportDialog";
export function Operations({
  workspace,
  onChange,
  onOpenObject,
}: {
  workspace: Workspace;
  onChange: (operations: OperationsWorkspace) => void;
  onOpenObject: (id: string) => void;
}) {
  const db = workspace.operations ?? emptyOperations();
  const context: RegistryContext = { workspace, resources };
  const [resourceId, setResourceId] = useState<string | null>(null);
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [queryOptions, setQueryOptions] = useState<QueryOptions>({
    query: "",
    state: "All",
    showArchived: false,
    sortField: "_updated",
    direction: "desc",
  });
  const [mode, setMode] = useState<"list" | "board" | "calendar" | "insights">("list");
  const [selected, setSelected] = useState<string[]>([]);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ record?: OperationRecord } | null>(null);
  const [importing, setImporting] = useState(false);
  const [savingView, setSavingView] = useState(false);
  const [viewName, setViewName] = useState("");
  const [message, setMessage] = useState("");
  const [bulkAction, setBulkAction] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const resource = resources.find((resource) => resource.id === resourceId);
  const summary = operationsSummary(db, resources);
  const opened = db.records.find((record) => record.id === openedId);
  const categories = [...new Set(resources.map((resource) => resource.category))];
  function mutate(
    action: (draft: OperationsWorkspace) => void,
    success = "Operations workspace saved.",
  ) {
    const next = commitOperations(db, context, action);
    onChange(next);
    setMessage(success);
  }
  function run(action: () => void) {
    try {
      action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "This action failed.");
    }
  }
  function openResource(resourceId: string) {
    setResourceId(resourceId);
    setQueryOptions({
      query: "",
      state: "All",
      showArchived: false,
      sortField: "_updated",
      direction: "desc",
    });
    setSelected([]);
    setOpenedId(null);
    setMode("list");
  }
  function saveRecord(values: Values, reason: string) {
    if (!resource) return;
    mutate((draft) => {
      if (editor?.record)
        updateRecord(draft, editor.record.id, values, editor.record.revision, context, reason);
      else createRecord(draft, resource.id, values, context);
    });
  }
  function applySavedView(view: SavedView) {
    setQueryOptions({
      query: view.query,
      state: view.state,
      showArchived: view.showArchived,
      sortField: view.sortField,
      direction: view.direction,
    });
    setSelected([]);
  }
  const filteredResources = resources.filter(
    (resource) =>
      (category === "All" || resource.category === category) &&
      (!favoritesOnly || db.favorites.includes(resource.id)) &&
      [resource.label, resource.description, resource.category, ...resource.searchFields]
        .join(" ")
        .toLowerCase()
        .includes(directoryQuery.toLowerCase().trim()),
  );
  const result = resource
    ? queryRecords(db.records, resource, context, queryOptions)
    : { records: [], errors: [] };
  const selectedRecords = db.records.filter((record) => selected.includes(record.id));
  const commonTransitions =
    resource?.transitions.filter(
      (transition) =>
        selectedRecords.length > 0 &&
        selectedRecords.every(
          (record) =>
            record.resourceId === resource.id &&
            transition.from.includes(record.state) &&
            !record.archived,
        ),
    ) ?? [];
  const savedViews = db.views.filter((view) => view.resourceId === resourceId);
  const selectedResource = opened
    ? resources.find((resource) => resource.id === opened.resourceId)
    : null;
  return (
    <div className="operations-workspace">
      {message && (
        <div className="toast" role="status">
          <span>{message}</span>
          <button
            className="icon-button"
            onClick={() => setMessage("")}
            aria-label="Dismiss operations message"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {!resource ? (
        <>
          <div className="op-directory-hero">
            <div>
              <span className="eyebrow">WORKSHOP OPERATIONS</span>
              <h2>
                Bring the work around
                <br />
                the workshop together.
              </h2>
              <p>
                Structured records for planning, review, decisions, and follow-through. Every
                register starts empty and uses your fictional study records.
              </p>
            </div>
            <div className="op-directory-total">
              <strong>{resources.length}</strong>
              <span>connected registers</span>
              <small>
                {summary.total} records · {summary.active} open
              </small>
            </div>
          </div>
          <div className="op-summary-strip">
            <div>
              <strong>{summary.active}</strong>
              <span>Open records</span>
            </div>
            <div>
              <strong>{summary.completed}</strong>
              <span>Completed records</span>
            </div>
            <div>
              <strong>{summary.overdue}</strong>
              <span>Past target date</span>
            </div>
            <div>
              <strong>{summary.archived}</strong>
              <span>Archived records</span>
            </div>
          </div>
          <div className="op-directory-toolbar">
            <Search
              value={directoryQuery}
              onChange={setDirectoryQuery}
              placeholder="Find a register or workflow…"
            />
            <select
              aria-label="Operations category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option>All</option>
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
            <label className="op-check-label">
              <input
                type="checkbox"
                checked={favoritesOnly}
                onChange={(event) => setFavoritesOnly(event.target.checked)}
              />
              Favorites only
            </label>
          </div>
          <div className="op-directory-grid">
            {filteredResources.map((resource) => {
              const counts = summary.byResource.find((item) => item.resourceId === resource.id)!;
              return (
                <article className="op-resource-card" key={resource.id}>
                  <div className="op-resource-card-top">
                    <span className="op-resource-icon">
                      <Icon name={resource.icon} size={23} />
                    </span>
                    <button
                      className={`op-favorite ${db.favorites.includes(resource.id) ? "selected" : ""}`}
                      aria-label={`${db.favorites.includes(resource.id) ? "Unfavorite" : "Favorite"} ${resource.label}`}
                      aria-pressed={db.favorites.includes(resource.id)}
                      onClick={() =>
                        run(() =>
                          mutate(
                            (draft) => toggleFavorite(draft, resource.id, context),
                            "Favorites updated.",
                          ),
                        )
                      }
                    >
                      ☆
                    </button>
                  </div>
                  <span className="eyebrow">{resource.category}</span>
                  <h3>
                    <button onClick={() => openResource(resource.id)}>{resource.label}</button>
                  </h3>
                  <p>{resource.description}</p>
                  <div className="op-resource-footer">
                    <span>
                      {counts.count} records · {counts.active} open
                    </span>
                    <button className="text-button" onClick={() => openResource(resource.id)}>
                      Open register
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          {!filteredResources.length && (
            <Empty
              title="No matching registers"
              description="Try another search or category, or turn off the favorites filter."
            />
          )}
        </>
      ) : (
        <>
          <div className="op-resource-heading">
            <div>
              <button
                className="text-button"
                onClick={() => {
                  setResourceId(null);
                  setOpenedId(null);
                }}
              >
                All operations registers
              </button>
              <h2>{resource.label}</h2>
              <p>{resource.description}</p>
              <span className="eyebrow">
                {resource.category} · {result.records.length} matching records
              </span>
            </div>
            <div className="button-group">
              <button className="button secondary" onClick={() => setHelp(true)}>
                Workflow guide
              </button>
              <button className="button primary" onClick={() => setEditor({})}>
                <Icon name="plus" size={17} />
                New {resource.singular}
              </button>
            </div>
          </div>
          <div className="op-toolbar">
            <Search
              value={queryOptions.query}
              onChange={(value) => {
                setQueryOptions((current) => ({ ...current, query: value }));
                setSelected([]);
              }}
              placeholder={`Search ${resource.label.toLowerCase()}…`}
            />
            <select
              aria-label="Workflow state"
              value={queryOptions.state}
              onChange={(event) => {
                setQueryOptions((current) => ({
                  ...current,
                  state: event.target.value,
                }));
                setSelected([]);
              }}
            >
              <option value="All">All states</option>
              {resource.states.map((state) => (
                <option key={state.id} value={state.id}>
                  {state.label}
                </option>
              ))}
            </select>
            <label className="op-check-label">
              <input
                type="checkbox"
                checked={queryOptions.showArchived}
                onChange={(event) =>
                  setQueryOptions((current) => ({
                    ...current,
                    showArchived: event.target.checked,
                  }))
                }
              />
              Include archived
            </label>
            <button className="text-button" onClick={() => setHelp(true)}>
              Search syntax
            </button>
          </div>
          {result.errors.length > 0 && (
            <div className="error" role="alert">
              {result.errors.join(" ")}
            </div>
          )}
          <div className="op-view-toolbar">
            <div className="segmented">
              {(["list", "board", "calendar", "insights"] as const).map((value) => (
                <button
                  className={mode === value ? "active" : ""}
                  onClick={() => setMode(value)}
                  key={value}
                >
                  {value[0].toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
            <div className="button-group">
              <select
                aria-label="Preset resource view"
                value=""
                onChange={(event) => {
                  const view = resource.views.find((view) => view.id === event.target.value);
                  if (view) {
                    setQueryOptions({
                      ...queryOptions,
                      predicates: view.predicates,
                      sortField: view.sortField,
                      direction: view.direction,
                    });
                    setSelected([]);
                  }
                }}
              >
                <option value="">Preset views</option>
                {resource.views.map((view) => (
                  <option key={view.id} value={view.id}>
                    {view.label}
                  </option>
                ))}
              </select>
              {queryOptions.predicates && (
                <button
                  className="text-button"
                  onClick={() =>
                    setQueryOptions((current) => ({
                      ...current,
                      predicates: undefined,
                    }))
                  }
                >
                  Clear preset
                </button>
              )}
              <button className="button secondary small" onClick={() => setSavingView(true)}>
                Save view
              </button>
              <button className="button secondary small" onClick={() => setImporting(true)}>
                Import CSV
              </button>
              <button
                className="button secondary small"
                onClick={() =>
                  downloadFile(
                    `${safeFilename(resource.id)}.csv`,
                    exportRecords(result.records, resource, context, true),
                    "text/csv;charset=utf-8",
                  )
                }
              >
                Export CSV
              </button>
            </div>
          </div>
          {savedViews.length > 0 && (
            <div className="op-saved-views">
              <span>Saved views:</span>
              {savedViews.map((view) => (
                <div key={view.id}>
                  <button onClick={() => applySavedView(view)}>{view.name}</button>
                  <button
                    onClick={() =>
                      run(() =>
                        mutate((draft) => deleteView(draft, view.id), "Saved view removed."),
                      )
                    }
                    aria-label={`Remove saved view ${view.name}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {selected.length > 0 && (
            <div className="op-bulk-bar">
              <strong>{selected.length} selected</strong>
              <button className="text-button" onClick={() => setSelected([])}>
                Clear selection
              </button>
              {commonTransitions.map((transition) => (
                <button
                  className="button secondary small"
                  key={transition.id}
                  onClick={() => setBulkAction(transition.id)}
                >
                  {transition.label}
                </button>
              ))}
              <button className="button secondary small" onClick={() => setBulkAction("_archive")}>
                Archive selected
              </button>
            </div>
          )}
          {mode === "list" &&
            (result.records.length ? (
              <RecordTable
                key={`${resource.id}-${queryOptions.query}-${queryOptions.state}`}
                records={result.records}
                resource={resource}
                context={context}
                selected={selected}
                onSelect={setSelected}
                onOpen={setOpenedId}
                options={queryOptions}
                onSort={(field) =>
                  setQueryOptions((current) => ({
                    ...current,
                    sortField: field,
                    direction:
                      current.sortField === field && current.direction === "asc" ? "desc" : "asc",
                  }))
                }
              />
            ) : (
              <Empty
                title={
                  db.records.some((record) => record.resourceId === resource.id)
                    ? "No records match this view"
                    : resource.emptyTitle
                }
                description={
                  db.records.some((record) => record.resourceId === resource.id)
                    ? "Adjust the search, state, or archive filter to see more records."
                    : resource.emptyDescription
                }
                action={
                  <button className="button primary" onClick={() => setEditor({})}>
                    Create {resource.singular}
                  </button>
                }
              />
            ))}
          {mode === "board" && (
            <RecordBoard
              records={result.records}
              resource={resource}
              context={context}
              onOpen={setOpenedId}
            />
          )}
          {mode === "calendar" && (
            <RecordCalendar
              records={result.records}
              resource={resource}
              context={context}
              onOpen={setOpenedId}
            />
          )}
          {mode === "insights" && (
            <RecordInsights records={result.records} resource={resource} context={context} />
          )}
          <div className="op-register-footer">
            <span>Equipment planning record · local workspace</span>
            <span>
              Edits retain the latest 30 prior revisions. Activity retains the latest 2,000 events.
            </span>
          </div>
        </>
      )}
      {resource && editor && (
        <RecordForm
          resource={resource}
          record={editor.record}
          context={context}
          onClose={() => setEditor(null)}
          onSave={saveRecord}
        />
      )}
      {opened && selectedResource && !editor && (
        <RecordDetail
          record={opened}
          resource={selectedResource}
          context={context}
          events={db.events}
          onClose={() => setOpenedId(null)}
          onEdit={() => setEditor({ record: opened })}
          onTransition={(transition, reason) =>
            mutate((draft) => transitionRecord(draft, opened.id, transition, context, reason))
          }
          onArchive={(archived, reason) =>
            mutate((draft) => archiveRecord(draft, opened.id, archived, reason))
          }
          onDuplicate={() =>
            run(() => {
              let createdId = "";
              mutate((draft) => {
                createdId = duplicateRecord(draft, opened.id, context).id;
              });
              setOpenedId(createdId);
            })
          }
          onRestoreRevision={(number, reason) =>
            mutate((draft) => restoreRevision(draft, opened.id, number, context, reason))
          }
          onOpenObject={(objectId) => {
            setOpenedId(null);
            onOpenObject(objectId);
          }}
        />
      )}
      {resource && importing && (
        <ImportDialog
          resource={resource}
          context={context}
          records={db.records}
          onClose={() => setImporting(false)}
          onImport={(preview) =>
            mutate((draft) => {
              importRecords(draft, resource, preview, context);
            }, `${preview.totalRows} records imported.`)
          }
        />
      )}
      {resource && savingView && (
        <Modal title="Save the current view" onClose={() => setSavingView(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              run(() => {
                mutate(
                  (draft) =>
                    saveView(
                      draft,
                      {
                        id: id("VIEW"),
                        resourceId: resource.id,
                        name: viewName,
                        ...queryOptions,
                      },
                      context,
                    ),
                  "View saved.",
                );
                setSavingView(false);
                setViewName("");
              });
            }}
          >
            <div className="modal-body">
              <label>
                View name
                <input
                  value={viewName}
                  onChange={(event) => setViewName(event.target.value)}
                  required
                  maxLength={80}
                />
              </label>
              <p className="muted">
                Saves the search text, state, archive preference, sort field, and direction. Preset
                predicates are not part of saved views.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="button secondary"
                onClick={() => setSavingView(false)}
              >
                Cancel
              </button>
              <button className="button primary" type="submit">
                Save view
              </button>
            </div>
          </form>
        </Modal>
      )}
      {resource && bulkAction && (
        <ActionDialog
          title={
            bulkAction === "_archive"
              ? "Archive selected records"
              : (resource.transitions.find((transition) => transition.id === bulkAction)?.label ??
                "Bulk action")
          }
          description={`This applies to ${selected.length} selected records. The whole batch is rejected if any selected record fails a workflow rule.`}
          label="Apply to selection"
          onClose={() => setBulkAction(null)}
          onConfirm={(reason) => {
            mutate((draft) => {
              if (bulkAction === "_archive")
                selected.forEach((recordId) => archiveRecord(draft, recordId, true, reason));
              else bulkTransition(draft, selected, bulkAction, context, reason);
            });
            setSelected([]);
          }}
        />
      )}
      {resource && help && (
        <Modal title={`${resource.label} guide`} onClose={() => setHelp(false)} wide>
          <div className="modal-body">
            <p>{resource.purpose}</p>
            <h3>Workflow</h3>
            <div className="op-guide-states">
              {resource.states.map((state) => (
                <article key={state.id}>
                  <strong>{state.label}</strong>
                  <p>{state.description}</p>
                  <small>
                    {state.terminal ? "Concluded state" : "Open state"} ·{" "}
                    {state.editable ? "Fields can be edited" : "Fields are locked"}
                  </small>
                </article>
              ))}
            </div>
            <h3>Transitions</h3>
            <ul className="op-guide-transitions">
              {resource.transitions.map((transition) => (
                <li key={transition.id}>
                  <strong>{transition.label}</strong>
                  <p>
                    {transition.from.join(" / ")} → {transition.to}
                  </p>
                  <p>{transition.description}</p>
                  <small>
                    {transition.requiredFields.length
                      ? `Required: ${transition.requiredFields.map((name) => resource.fields.find((field) => field.name === name)?.label ?? name).join(", ")}`
                      : "No additional required fields."}
                    {transition.reasonRequired ? " A reason is required." : ""}
                  </small>
                </li>
              ))}
            </ul>
            <h3>Search examples</h3>
            <dl className="op-search-guide">
              <dt>Exact phrase</dt>
              <dd>
                <code>"fictional service campaign"</code>
              </dd>
              <dt>Exclude a term</dt>
              <dd>
                <code>-cancelled</code>
              </dd>
              <dt>Workflow state</dt>
              <dd>
                <code>state:Draft</code>
              </dd>
              <dt>Field-specific text</dt>
              <dd>
                <code>{resource.titleField}:study</code>
              </dd>
              <dt>Target date range</dt>
              <dd>
                <code>after:2026-01-01 before:2027-01-01</code>
              </dd>
              <dt>Populated field</dt>
              <dd>
                <code>has:{resource.dateField}</code>
              </dd>
            </dl>
            <h3>Working notes</h3>
            <ul>
              {resource.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
          <div className="modal-footer">
            <button className="button primary" onClick={() => setHelp(false)}>
              Close guide
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
