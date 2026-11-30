import { useState, type FormEvent } from "react";
import { Icon, Modal } from "../ui";
import type {
  FieldDefinition,
  FieldIssue,
  OperationRecord,
  RegistryContext,
  ResourceDefinition,
  Value,
  Values,
} from "./types";
import { defaultValue, fieldVisible, optionsFor } from "./values";
import { OperationsError, validateRecord } from "./validation";
export function RecordForm({
  resource,
  record,
  context,
  onSave,
  onClose,
}: {
  resource: ResourceDefinition;
  record?: OperationRecord;
  context: RegistryContext;
  onSave: (values: Values, reason: string) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Values>(() =>
    record
      ? structuredClone(record.values)
      : Object.fromEntries(
          resource.fields.map((field) => [field.name, defaultValue(field, context)]),
        ),
  );
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [section, setSection] = useState(resource.sections[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [dirty, setDirty] = useState(false);
  const visible = resource.fields.filter((field) => fieldVisible(field, values, context));
  function change(name: string, value: Value) {
    setValues((current) => ({ ...current, [name]: value }));
    setIssues((current) => current.filter((issue) => issue.field !== name));
    setDirty(true);
  }
  function close() {
    if (!dirty || window.confirm("Discard the unsaved changes in this form?")) onClose();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateRecord(
      resource,
      values,
      context,
      context.workspace.operations?.records ?? [],
      record?.id,
    );
    if (record && !reason.trim())
      found.push({
        field: "_reason",
        message: "Explain the reason for this edit.",
      });
    if (found.length) {
      setIssues(found);
      const target = resource.fields.find((field) => field.name === found[0].field);
      if (target) setSection(target.section);
      return;
    }
    try {
      onSave(values, reason);
      onClose();
    } catch (error) {
      setIssues(
        error instanceof OperationsError
          ? error.issues
          : [
              {
                field: "_form",
                message: error instanceof Error ? error.message : "The record could not be saved.",
              },
            ],
      );
    }
  }
  function renderField(field: FieldDefinition) {
    const value = values[field.name];
    const errors = issues.filter((issue) => issue.field === field.name);
    const helpId = `field-help-${field.name}`;
    const controlId = `field-${field.name}`;
    const common = {
      id: controlId,
      "aria-describedby": helpId,
      "aria-invalid": errors.length > 0,
      disabled: field.readonly && Boolean(record),
    };
    let control;
    if (["choice", "object", "member", "location"].includes(field.kind)) {
      const options = optionsFor(field, context);
      const stored = String(value ?? "");
      const historical = stored && !options.some((option) => option.value === stored);
      control = (
        <select
          {...common}
          value={stored}
          onChange={(event) => change(field.name, event.target.value)}
        >
          <option value="">Select a value</option>
          {historical && <option value={stored}>Previously assigned: {stored}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    } else if (field.kind === "memo") {
      control = (
        <textarea
          {...common}
          value={String(value ?? "")}
          rows={5}
          maxLength={field.maxLength ?? 8000}
          onChange={(event) => change(field.name, event.target.value)}
        />
      );
    } else if (field.kind === "toggle") {
      control = (
        <div className="op-toggle">
          <input
            {...common}
            type="checkbox"
            checked={value === true}
            onChange={(event) => change(field.name, event.target.checked)}
          />
          <span>{value ? "Yes" : "No"}</span>
        </div>
      );
    } else if (field.kind === "tags") {
      control = (
        <input
          {...common}
          value={Array.isArray(value) ? value.join(", ") : ""}
          onChange={(event) =>
            change(
              field.name,
              event.target.value.split(",").map((tag) => tag.trimStart()),
            )
          }
          maxLength={2400}
          placeholder="Separate tags with commas"
        />
      );
    } else {
      const numeric = field.kind === "number" || field.kind === "money";
      control = (
        <input
          {...common}
          type={
            numeric
              ? "number"
              : field.kind === "date"
                ? "date"
                : field.kind === "url"
                  ? "url"
                  : "text"
          }
          value={typeof value === "boolean" || Array.isArray(value) ? "" : (value ?? "")}
          min={numeric ? field.minimum : undefined}
          max={numeric ? field.maximum : undefined}
          step={numeric ? (field.step ?? "any") : undefined}
          maxLength={field.maxLength ?? 200}
          onChange={(event) =>
            change(
              field.name,
              numeric && event.target.value !== ""
                ? Number(event.target.value)
                : event.target.value,
            )
          }
        />
      );
    }
    return (
      <div className={`op-field ${field.kind === "memo" ? "op-field-wide" : ""}`} key={field.name}>
        <label htmlFor={controlId}>
          {field.label}
          {field.required && <span aria-label="required"> *</span>}
        </label>
        {control}
        <div id={helpId}>
          <small>{field.help}</small>
          {errors.map((issue) => (
            <p className="op-field-error" key={issue.message}>
              {issue.message}
            </p>
          ))}
        </div>
      </div>
    );
  }
  const sections = showAll
    ? resource.sections
    : resource.sections.filter((item) => item.id === section);
  return (
    <Modal title={`${record ? "Edit" : "New"} ${resource.singular}`} onClose={close} wide>
      <form onSubmit={submit} noValidate>
        <div className="op-form-intro">
          <p>{resource.purpose}</p>
          <span className="op-demo-note">
            Fictional study records only. Do not enter personal information or credentials.
          </span>
        </div>
        {issues.length > 0 && (
          <div className="op-error-summary" role="alert">
            <strong>
              {issues.length} issue{issues.length === 1 ? "" : "s"} need attention
            </strong>
            <ul>
              {issues.map((issue, index) => (
                <li key={`${issue.field}-${index}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="op-form-navigation">
          <div role="tablist" aria-label="Record sections">
            {resource.sections.map((item) => (
              <button
                type="button"
                role="tab"
                aria-selected={section === item.id && !showAll}
                key={item.id}
                onClick={() => {
                  setSection(item.id);
                  setShowAll(false);
                }}
              >
                {item.title}
                {issues.some((issue) =>
                  resource.fields.some(
                    (field) => field.section === item.id && field.name === issue.field,
                  ),
                ) && <span aria-label="contains errors"> !</span>}
              </button>
            ))}
          </div>
          <button type="button" className="text-button" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show one section" : "Show all sections"}
          </button>
        </div>
        <div className="modal-body op-record-form">
          {sections.map((item) => (
            <section key={item.id} aria-label={item.title}>
              <h3>{item.title}</h3>
              <p className="muted">{item.description}</p>
              <div className="op-form-fields">
                {visible.filter((field) => field.section === item.id).map(renderField)}
              </div>
            </section>
          ))}
          {record && (
            <label className="op-change-reason">
              Reason for this edit
              <textarea
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  setDirty(true);
                }}
                maxLength={2000}
                rows={2}
                placeholder="Explain what changed and why."
              />
              <small>The previous values are retained in revision history.</small>
            </label>
          )}
        </div>
        <div className="modal-footer">
          <span className="op-form-count">
            {visible.filter((field) => field.required).length} required fields
          </span>
          <button type="button" className="button secondary" onClick={close}>
            Cancel
          </button>
          <button className="button primary" type="submit">
            <Icon name="check" size={16} />
            Save {resource.singular}
          </button>
        </div>
      </form>
    </Modal>
  );
}
