import { useState } from "react";
import { Modal } from "../ui";
import { downloadFile } from "../persistence";
import type { ImportPreview, OperationRecord, RegistryContext, ResourceDefinition } from "./types";
import { importTemplate, previewImport } from "./csv";
export function ImportDialog({
  resource,
  context,
  records,
  onImport,
  onClose,
}: {
  resource: ResourceDefinition;
  context: RegistryContext;
  records: OperationRecord[];
  onImport: (preview: ImportPreview) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function analyze(value = text) {
    try {
      setPreview(previewImport(value, resource, context, records));
      setError("");
    } catch (error) {
      setPreview(null);
      setError(error instanceof Error ? error.message : "The CSV could not be read.");
    }
  }
  async function read(file: File) {
    if (file.size > 5000000) {
      setError("Choose a CSV file smaller than 5 MB.");
      return;
    }
    setBusy(true);
    try {
      const value = await file.text();
      setText(value);
      analyze(value);
    } catch {
      setError("This file could not be read.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`Import ${resource.label.toLowerCase()}`} onClose={onClose} wide>
      <div className="modal-body">
        <div className="notice">
          Use fictional data only. Imports create new records in the initial workflow state. Unknown
          columns are ignored, existing records are not overwritten, and any validation error blocks
          the whole import.
        </div>
        <div className="op-import-tools">
          <button
            className="button secondary"
            onClick={() =>
              downloadFile(
                `${resource.id}-import-template.csv`,
                importTemplate(resource),
                "text/csv;charset=utf-8",
              )
            }
          >
            Download column template
          </button>
          <label className="op-file-picker">
            Choose a CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void read(file);
                event.target.value = "";
              }}
            />
          </label>
        </div>
        <label>
          Or paste CSV
          <textarea
            rows={8}
            value={text}
            maxLength={5000000}
            onChange={(event) => {
              setText(event.target.value);
              setPreview(null);
            }}
            spellCheck={false}
          />
        </label>
        <div className="op-import-actions">
          <button
            className="button secondary"
            disabled={busy || !text.trim()}
            onClick={() => analyze()}
          >
            Validate preview
          </button>
          <span>Up to 2,000 records · 5 MB file limit</span>
        </div>
        {busy && <p role="status">Reading file…</p>}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {preview && (
          <section className="op-import-preview">
            <h3>{preview.totalRows} rows found</h3>
            <p>
              {preview.errors.length
                ? `${preview.errors.length} rows contain errors. No data has been written.`
                : "Every row passed the current validation checks."}
            </p>
            {preview.ignoredColumns.length > 0 && (
              <p className="notice">Ignored columns: {preview.ignoredColumns.join(", ")}</p>
            )}
            {preview.errors.length > 0 && (
              <div className="op-import-errors" role="alert">
                {preview.errors.slice(0, 30).map((row) => (
                  <article key={row.row}>
                    <strong>CSV row {row.row}</strong>
                    <ul>
                      {row.issues.map((issue, index) => (
                        <li key={index}>{issue.message}</li>
                      ))}
                    </ul>
                  </article>
                ))}
                {preview.errors.length > 30 && (
                  <p>Showing the first 30 invalid rows. Fix these and validate again.</p>
                )}
              </div>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>CSV row</th>
                    {resource.columns.slice(0, 4).map((column) => (
                      <th key={column.field}>{column.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 10).map((row, index) => (
                    <tr key={index}>
                      <td>{index + 2}</td>
                      {resource.columns.slice(0, 4).map((column) => (
                        <td key={column.field}>
                          {Array.isArray(row[column.field])
                            ? (row[column.field] as string[]).join(", ")
                            : String(row[column.field] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small>
              Preview displays the first ten rows. Reference fields require the IDs from the
              existing equipment, members, and locations.
            </small>
          </section>
        )}
      </div>
      <div className="modal-footer">
        <button className="button secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          className="button primary"
          disabled={!preview || preview.errors.length > 0 || preview.totalRows === 0 || busy}
          onClick={() => {
            if (!preview) return;
            try {
              onImport(preview);
              onClose();
            } catch (error) {
              setError(
                error instanceof Error ? error.message : "The import could not be committed.",
              );
            }
          }}
        >
          Import valid records
        </button>
      </div>
    </Modal>
  );
}
