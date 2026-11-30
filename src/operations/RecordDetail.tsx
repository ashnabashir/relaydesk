import { useState } from "react";
import { Icon, Modal } from "../ui";
import type {
  OperationEvent,
  OperationRecord,
  RegistryContext,
  ResourceDefinition,
  TransitionDefinition,
} from "./types";
import { displayValue, safeExternalUrl } from "./values";
import { transitionIssues } from "./validation";
export function StateBadge({ state, resource }: { state: string; resource: ResourceDefinition }) {
  const definition = resource.states.find((item) => item.id === state);
  return (
    <span className={`op-state ${definition?.tone ?? "neutral"}`} title={definition?.description}>
      {definition?.label ?? state}
    </span>
  );
}
export function ActionDialog({
  title,
  description,
  label,
  onConfirm,
  onClose,
  required = true,
}: {
  title: string;
  description: string;
  label: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
  required?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          try {
            onConfirm(reason);
            onClose();
          } catch (error) {
            setError(
              error instanceof Error ? error.message : "This action could not be completed.",
            );
          }
        }}
      >
        <div className="modal-body">
          <p>{description}</p>
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          <label>
            Reason {required ? "(required)" : "(optional)"}
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={2000}
              rows={4}
              required={required}
            />
          </label>
          <small>Workflow checks run before any record is changed.</small>
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            {label}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function RecordDetail({
  record,
  resource,
  context,
  events,
  onClose,
  onEdit,
  onTransition,
  onArchive,
  onDuplicate,
  onRestoreRevision,
  onOpenObject,
}: {
  record: OperationRecord;
  resource: ResourceDefinition;
  context: RegistryContext;
  events: OperationEvent[];
  onClose: () => void;
  onEdit: () => void;
  onTransition: (transition: string, reason: string) => void;
  onArchive: (archived: boolean, reason: string) => void;
  onDuplicate: () => void;
  onRestoreRevision: (number: number, reason: string) => void;
  onOpenObject: (id: string) => void;
}) {
  const [tab, setTab] = useState<"record" | "history" | "revisions">("record");
  const [action, setAction] = useState<TransitionDefinition | "archive" | "restore" | null>(null);
  const [revision, setRevision] = useState<number | null>(null);
  const [compareRevision, setCompareRevision] = useState<number | null>(null);
  const state = resource.states.find((state) => state.id === record.state);
  const transitions = resource.transitions.filter((transition) =>
    transition.from.includes(record.state),
  );
  const previous = record.revisions.find((revision) => revision.number === compareRevision);
  const changed = previous
    ? resource.fields.filter(
        (field) =>
          JSON.stringify(previous.values[field.name]) !== JSON.stringify(record.values[field.name]),
      )
    : [];
  function renderValue(name: string) {
    const field = resource.fields.find((field) => field.name === name);
    const value = record.values[name];
    const label = displayValue(value, field, context);
    if (field?.kind === "object" && value)
      return (
        <button className="text-button" onClick={() => onOpenObject(String(value))}>
          {label}
        </button>
      );
    if (field?.kind === "url" && typeof value === "string") {
      const url = safeExternalUrl(value);
      if (url)
        return (
          <a href={url} target="_blank" rel="noreferrer">
            {label}
          </a>
        );
    }
    if (field?.kind === "tags" && Array.isArray(value))
      return (
        <div className="op-tags">
          {value.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      );
    return <span className="op-preserve-lines">{label}</span>;
  }
  return (
    <>
      <Modal
        title={String(record.values[resource.titleField] ?? record.reference)}
        onClose={onClose}
        wide
      >
        <div className="op-detail-banner">
          <div>
            <span className="eyebrow">
              {resource.singular} · {record.reference}
            </span>
            <p>
              Revision {record.revision} · updated {new Date(record.updated).toLocaleString()}
            </p>
          </div>
          <StateBadge state={record.state} resource={resource} />
        </div>
        {record.archived && (
          <div className="notice op-inline-notice">
            This record is archived. Restore it to edit or advance its workflow.
          </div>
        )}
        <div className="op-detail-tabs" role="tablist" aria-label="Record detail views">
          {(["record", "history", "revisions"] as const).map((value) => (
            <button
              key={value}
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
            >
              {value === "record"
                ? "Record details"
                : value === "history"
                  ? "Activity history"
                  : "Revisions"}
            </button>
          ))}
        </div>
        <div className="modal-body">
          {tab === "record" && (
            <>
              {resource.sections.map((section) => (
                <section className="op-detail-section" key={section.id}>
                  <h3>{section.title}</h3>
                  <dl>
                    {resource.fields
                      .filter((field) => field.section === section.id)
                      .map((field) => (
                        <div
                          className={field.kind === "memo" ? "op-detail-wide" : ""}
                          key={field.name}
                        >
                          <dt>{field.label}</dt>
                          <dd>{renderValue(field.name)}</dd>
                        </div>
                      ))}
                  </dl>
                </section>
              ))}
              {!record.archived && transitions.length > 0 && (
                <section className="op-workflow-actions">
                  <h3>Available workflow actions</h3>
                  {transitions.map((transition) => {
                    const issues = transitionIssues(
                      resource,
                      record,
                      transition.id,
                      context,
                      transition.reasonRequired ? "Preview reason" : "",
                    );
                    return (
                      <div className="op-workflow-action" key={transition.id}>
                        <div>
                          <strong>{transition.label}</strong>
                          <p>{transition.description}</p>
                          {issues.length > 0 && (
                            <ul>
                              {issues.map((issue, index) => (
                                <li key={index}>{issue.message}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <button
                          className="button secondary small"
                          onClick={() => setAction(transition)}
                        >
                          {transition.label}
                        </button>
                      </div>
                    );
                  })}
                </section>
              )}
            </>
          )}
          {tab === "history" && (
            <div className="op-event-history">
              {events
                .filter((event) => event.recordId === record.id)
                .map((event) => (
                  <article key={event.id}>
                    <span className="op-event-icon">
                      <Icon name="activity" size={17} />
                    </span>
                    <div>
                      <h4>{event.action}</h4>
                      <small>{new Date(event.at).toLocaleString()}</small>
                      <p>{event.reason}</p>
                      {event.changes.length > 0 && (
                        <details>
                          <summary>{event.changes.length} field changes</summary>
                          <dl>
                            {event.changes.map((change) => (
                              <div key={change.field}>
                                <dt>
                                  {resource.fields.find((field) => field.name === change.field)
                                    ?.label ?? change.field}
                                </dt>
                                <dd>
                                  <del>
                                    {displayValue(
                                      change.previous ?? undefined,
                                      resource.fields.find((field) => field.name === change.field),
                                      context,
                                    )}
                                  </del>
                                  <span>
                                    {displayValue(
                                      change.next ?? undefined,
                                      resource.fields.find((field) => field.name === change.field),
                                      context,
                                    )}
                                  </span>
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      )}
                    </div>
                  </article>
                ))}
              {!events.some((event) => event.recordId === record.id) && (
                <p className="muted">
                  Earlier events may have aged out of the retained activity history.
                </p>
              )}
            </div>
          )}
          {tab === "revisions" && (
            <>
              <div className="notice">
                The latest 30 previous revisions are retained. Restoring field values creates a new
                revision and keeps the current workflow state.
              </div>
              {record.revisions.length ? (
                <>
                  <label>
                    Compare a previous revision
                    <select
                      value={compareRevision ?? ""}
                      onChange={(event) =>
                        setCompareRevision(event.target.value ? Number(event.target.value) : null)
                      }
                    >
                      <option value="">Select revision</option>
                      {record.revisions.map((revision) => (
                        <option key={revision.number} value={revision.number}>
                          Revision {revision.number} · {new Date(revision.at).toLocaleString()}
                        </option>
                      ))}
                    </select>
                  </label>
                  {previous && (
                    <div className="op-revision-comparison">
                      <h4>{changed.length} changed fields</h4>
                      {changed.map((field) => (
                        <div key={field.name}>
                          <strong>{field.label}</strong>
                          <div>
                            <span>Revision {previous.number}</span>
                            <p>{displayValue(previous.values[field.name], field, context)}</p>
                          </div>
                          <div>
                            <span>Current revision</span>
                            <p>{displayValue(record.values[field.name], field, context)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="op-revision-list">
                    {record.revisions.map((revision) => (
                      <article key={revision.number}>
                        <div>
                          <strong>Revision {revision.number}</strong>
                          <small>
                            {new Date(revision.at).toLocaleString()} · {revision.state}
                          </small>
                          <p>{revision.reason}</p>
                        </div>
                        {state?.editable && !record.archived && (
                          <button
                            className="button secondary small"
                            onClick={() => setRevision(revision.number)}
                          >
                            Restore fields
                          </button>
                        )}
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <p className="muted">This record has not been revised yet.</p>
              )}
            </>
          )}
        </div>
        <div className="modal-footer wrap">
          <span className="op-form-count">
            Created {new Date(record.created).toLocaleDateString()}
          </span>
          {state?.editable && !record.archived && (
            <button className="button primary" onClick={onEdit}>
              Edit record
            </button>
          )}
          <button className="button secondary" onClick={onDuplicate}>
            Duplicate
          </button>
          <button
            className="button secondary"
            onClick={() => setAction(record.archived ? "restore" : "archive")}
          >
            {record.archived ? "Restore record" : "Archive"}
          </button>
          <button className="button secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </Modal>
      {action && (
        <ActionDialog
          title={
            typeof action === "string"
              ? `${action === "archive" ? "Archive" : "Restore"} ${record.reference}`
              : action.label
          }
          description={
            typeof action === "string"
              ? "The record is retained with its history. Archiving excludes it from normal views and metrics."
              : action.description
          }
          label={
            typeof action === "string"
              ? action === "archive"
                ? "Archive record"
                : "Restore record"
              : action.label
          }
          required={typeof action === "string" || action.reasonRequired}
          onClose={() => setAction(null)}
          onConfirm={(reason) => {
            if (typeof action === "string") onArchive(action === "archive", reason);
            else onTransition(action.id, reason);
          }}
        />
      )}
      {revision !== null && (
        <ActionDialog
          title={`Restore revision ${revision}`}
          description="The old field values will be revalidated and saved as a new revision. Workflow status will remain unchanged."
          label="Restore field values"
          onClose={() => setRevision(null)}
          onConfirm={(reason) => onRestoreRevision(revision, reason)}
        />
      )}
    </>
  );
}
