import { useState } from "react";
import type { FormEvent } from "react";
import type { Workspace } from "./model";
import { formatMoney, displayDate, localDate } from "./model";
import { allowedNext, estimate, jobStages, newJob, saveJob, transitionJob } from "./repair";
import type { JobStage, RepairJob } from "./repair";
import { Modal, Empty } from "./ui";
import { downloadFile, toCsv } from "./persistence";
export function ServiceDesk({
  workspace: db,
  onChange,
}: {
  workspace: Workspace;
  onChange: (jobs: RepairJob[]) => void;
}) {
  const jobs = db.repairJobs ?? [];
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("All");
  const [editor, setEditor] = useState<RepairJob | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [action, setAction] = useState<{ id: string; next: JobStage } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selected = jobs.find((j) => j.id === opened);
  const filtered = jobs.filter(
    (j) =>
      (stage === "All" || j.stage === stage) &&
      `${j.id} ${j.customerAlias} ${j.symptom} ${db.objects.find((o) => o.id === j.equipmentId)?.title}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const money = (n: number) => formatMoney(n, db.settings.currency);
  const active = jobs.filter((j) => !["Returned", "Cancelled"].includes(j.stage));
  function commit(next: RepairJob[], message: string) {
    onChange(next);
    setNotice(message);
    setError("");
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    try {
      commit(saveJob(db, editor), "Repair job saved.");
      setOpened(editor.id);
      setEditor(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save job.");
    }
  }
  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    try {
      const job = jobs.find((j) => j.id === action.id);
      if (!job) throw new Error("Job no longer exists.");
      const note = String(new FormData(event.currentTarget).get("note") ?? "");
      const result = transitionJob(job, action.next, note, db);
      commit(
        jobs.map((j) => (j.id === job.id ? result : j)),
        `Job moved to ${action.next}.`,
      );
      setAction(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to move job.");
    }
  }
  function field<K extends keyof RepairJob>(key: K, value: RepairJob[K]) {
    setEditor((current) => (current ? { ...current, [key]: value } : null));
  }
  function exportJobs() {
    const rows: (string | number)[][] = [
      ["Job", "Equipment", "Customer alias", "Stage", "Due", "Estimate", "Approved total"],
    ];
    for (const job of filtered)
      rows.push([
        job.id,
        db.objects.find((o) => o.id === job.equipmentId)?.title ?? "",
        job.customerAlias,
        job.stage,
        job.due,
        estimate(job).total,
        job.approvedTotal ?? "",
      ]);
    downloadFile("relaydesk-repair-jobs.csv", toCsv(rows), "text/csv;charset=utf-8");
  }
  const estimateLocked = editor?.approvedTotal !== null && editor?.approvedTotal !== undefined;
  return (
    <section className="service-desk">
      <div className="relay-hero">
        <div>
          <div className="eyebrow">THE WORKSHOP, IN SYNC</div>
          <h2>Good repairs start with a clear handoff.</h2>
          <p>From the first symptom to the final quality check, keep the work moving.</p>
        </div>
        <button
          className="primary"
          onClick={() => {
            setError("");
            setEditor(newJob(db));
          }}
        >
          New repair intake
        </button>
      </div>
      <div className="relay-metrics">
        <article>
          <span>On the bench</span>
          <strong>{active.length}</strong>
          <small>Open repair jobs</small>
        </article>
        <article>
          <span>Needs a decision</span>
          <strong>{jobs.filter((j) => j.stage === "Awaiting approval").length}</strong>
          <small>Awaiting approval</small>
        </article>
        <article>
          <span>Ready for pickup</span>
          <strong>{jobs.filter((j) => j.stage === "Ready").length}</strong>
          <small>Quality checks passed</small>
        </article>
        <article>
          <span>Past due</span>
          <strong>{active.filter((j) => j.due < localDate()).length}</strong>
          <small>Review commitments</small>
        </article>
      </div>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <div className="relay-toolbar">
        <label>
          Search jobs
          <input
            aria-label="Search repair jobs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Equipment, job, or demo customer"
          />
        </label>
        <label>
          Stage
          <select value={stage} onChange={(e) => setStage(e.target.value)}>
            <option>All</option>
            {jobStages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button onClick={exportJobs}>Export visible jobs</button>
      </div>
      {!filtered.length ? (
        <Empty
          title="No repair jobs match"
          description="Create a repair intake or change your search."
        />
      ) : (
        <div className="relay-jobs">
          {filtered.map((job) => (
            <button
              key={job.id}
              className="relay-job"
              onClick={() => {
                setOpened(job.id);
                setError("");
              }}
            >
              <div>
                <span className="relay-reference">{job.id}</span>
                <span className={`badge ${job.stage === "Ready" ? "green" : "neutral"}`}>
                  {job.stage}
                </span>
              </div>
              <h3>{db.objects.find((o) => o.id === job.equipmentId)?.title}</h3>
              <p>{job.symptom}</p>
              <footer>
                <span>{job.customerAlias}</span>
                <strong>{money(estimate(job).total)}</strong>
              </footer>
              <small>Due {displayDate(job.due)}</small>
            </button>
          ))}
        </div>
      )}
      <p className="notice">
        Demo workspace with fictional customers and equipment. Approval and safety checks are
        workflow records; no payments, messages, or physical equipment actions occur.
      </p>
      {selected && !editor && !action && (
        <Modal title={`${selected.id} · ${selected.stage}`} onClose={() => setOpened(null)}>
          <div className="relay-detail">
            <h3>{db.objects.find((o) => o.id === selected.equipmentId)?.title}</h3>
            <p>{selected.symptom}</p>
            <dl>
              <dt>Customer alias</dt>
              <dd>{selected.customerAlias}</dd>
              <dt>Technician</dt>
              <dd>{db.members.find((m) => m.id === selected.technicianId)?.name}</dd>
              <dt>Diagnosis</dt>
              <dd>{selected.diagnosis || "Not recorded"}</dd>
              <dt>Labor</dt>
              <dd>
                {selected.laborMinutes} min · {money(estimate(selected).labor)}
              </dd>
              <dt>Parts</dt>
              <dd>{money(estimate(selected).parts)}</dd>
              <dt>Tax</dt>
              <dd>{money(estimate(selected).tax)}</dd>
              <dt>Total estimate</dt>
              <dd>{money(estimate(selected).total)}</dd>
              <dt>Approval limit</dt>
              <dd>{money(selected.approvalLimit)}</dd>
              <dt>Recorded approval</dt>
              <dd>
                {selected.approvedTotal === null ? "Not approved" : money(selected.approvedTotal)}
              </dd>
              <dt>Quality evidence</dt>
              <dd>{selected.qualityNote || "Not recorded"}</dd>
              <dt>Return handover</dt>
              <dd>{selected.returnNote || "Not recorded"}</dd>
            </dl>
            <h4>Required parts</h4>
            {selected.parts.length ? (
              <ul>
                {selected.parts.map((p) => (
                  <li key={p.id}>
                    {p.quantity} × {p.description} · {p.received ? "Received" : "Waiting"}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No parts specified.</p>
            )}
            <h4>Stage history</h4>
            {selected.history.length ? (
              <ol>
                {selected.history.map((entry, i) => (
                  <li key={i}>
                    <strong>
                      {entry.from} → {entry.to}
                    </strong>
                    <p>{entry.note}</p>
                    <small>{new Date(entry.at).toLocaleString()}</small>
                  </li>
                ))}
              </ol>
            ) : (
              <p>New intake. No stage changes yet.</p>
            )}
            <div className="relay-actions">
              {!["Returned", "Cancelled"].includes(selected.stage) && (
                <button
                  onClick={() => {
                    setEditor(structuredClone(selected));
                    setError("");
                  }}
                >
                  Edit job
                </button>
              )}
              {allowedNext(selected.stage).map((next) => (
                <button
                  key={next}
                  className={next === "Cancelled" ? "danger" : "primary"}
                  onClick={() => {
                    setAction({ id: selected.id, next });
                    setError("");
                  }}
                >
                  Move to {next}
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {action && (
        <Modal
          title={`Move to ${action.next}`}
          onClose={() => {
            setAction(null);
            setError("");
          }}
        >
          <form className="relay-form" onSubmit={advance}>
            <p>
              Every transition requires a note. Approval, parts, and quality rules are checked
              before saving.
            </p>
            <label>
              Decision or handoff note
              <textarea name="note" required maxLength={2000} />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="primary" type="submit">
              Confirm stage change
            </button>
          </form>
        </Modal>
      )}
      {editor && (
        <Modal
          title={jobs.some((j) => j.id === editor.id) ? "Edit repair job" : "New repair intake"}
          onClose={() => {
            setEditor(null);
            setError("");
          }}
        >
          <form className="relay-form" onSubmit={save}>
            <div className="relay-form-grid">
              <label>
                Equipment
                <select
                  required
                  value={editor.equipmentId}
                  onChange={(e) => field("equipmentId", e.target.value)}
                >
                  {db.objects.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title} · {o.accession}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Technician
                <select
                  required
                  value={editor.technicianId}
                  onChange={(e) => field("technicianId", e.target.value)}
                >
                  {db.members
                    .filter((m) => m.active || m.id === editor.technicianId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.active ? "" : " (inactive)"}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Fictional customer alias
                <input
                  required
                  maxLength={100}
                  value={editor.customerAlias}
                  onChange={(e) => field("customerAlias", e.target.value)}
                />
              </label>
              <label>
                Received
                <input
                  type="date"
                  required
                  value={editor.received}
                  onChange={(e) => field("received", e.target.value)}
                />
              </label>
              <label>
                Due
                <input
                  type="date"
                  required
                  min={editor.received}
                  value={editor.due}
                  onChange={(e) => field("due", e.target.value)}
                />
              </label>
              <label>
                Customer approval limit
                <input
                  type="number"
                  required
                  min={0}
                  max={10000000}
                  step="0.01"
                  value={editor.approvalLimit}
                  onChange={(e) => field("approvalLimit", e.target.valueAsNumber)}
                />
              </label>
            </div>
            <label>
              Reported symptom
              <textarea
                required
                maxLength={2000}
                value={editor.symptom}
                onChange={(e) => field("symptom", e.target.value)}
              />
            </label>
            <label>
              Diagnosis
              <textarea
                maxLength={4000}
                value={editor.diagnosis}
                onChange={(e) => field("diagnosis", e.target.value)}
              />
            </label>
            <fieldset disabled={estimateLocked}>
              <legend>Repair estimate</legend>
              {estimateLocked && (
                <p>Return to Awaiting approval before changing estimate inputs or part receipts.</p>
              )}
              <div className="relay-form-grid">
                <label>
                  Labor minutes
                  <input
                    type="number"
                    required
                    min={0}
                    max={60000}
                    step={1}
                    value={editor.laborMinutes}
                    onChange={(e) => field("laborMinutes", e.target.valueAsNumber)}
                  />
                </label>
                <label>
                  Hourly rate
                  <input
                    type="number"
                    required
                    min={0}
                    max={10000}
                    step="0.01"
                    value={editor.hourlyRate}
                    onChange={(e) => field("hourlyRate", e.target.valueAsNumber)}
                  />
                </label>
                <label>
                  Tax percentage
                  <input
                    type="number"
                    required
                    min={0}
                    max={100}
                    step="0.01"
                    value={editor.taxPercent}
                    onChange={(e) => field("taxPercent", e.target.valueAsNumber)}
                  />
                </label>
              </div>
              <h4>Parts required</h4>
              {editor.parts.map((part, i) => (
                <div className="relay-part" key={part.id}>
                  <label>
                    Part description
                    <input
                      required
                      maxLength={200}
                      value={part.description}
                      onChange={(e) =>
                        field(
                          "parts",
                          editor.parts.map((p, n) =>
                            n === i ? { ...p, description: e.target.value } : p,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    Quantity
                    <input
                      type="number"
                      required
                      min={1}
                      max={10000}
                      value={part.quantity}
                      onChange={(e) =>
                        field(
                          "parts",
                          editor.parts.map((p, n) =>
                            n === i ? { ...p, quantity: e.target.valueAsNumber } : p,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    Unit cost
                    <input
                      type="number"
                      required
                      min={0}
                      max={100000}
                      step="0.01"
                      value={part.unitCost}
                      onChange={(e) =>
                        field(
                          "parts",
                          editor.parts.map((p, n) =>
                            n === i ? { ...p, unitCost: e.target.valueAsNumber } : p,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="relay-check">
                    <input
                      type="checkbox"
                      checked={part.received}
                      onChange={(e) =>
                        field(
                          "parts",
                          editor.parts.map((p, n) =>
                            n === i ? { ...p, received: e.target.checked } : p,
                          ),
                        )
                      }
                    />
                    Received
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      field(
                        "parts",
                        editor.parts.filter((_, n) => n !== i),
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                disabled={editor.parts.length >= 100}
                onClick={() =>
                  field("parts", [
                    ...editor.parts,
                    {
                      id: crypto.randomUUID(),
                      description: "",
                      quantity: 1,
                      unitCost: 0,
                      received: false,
                    },
                  ])
                }
              >
                Add part
              </button>
            </fieldset>
            <div className="relay-total">
              <span>Estimate including tax</span>
              <strong>{money(estimate(editor).total)}</strong>
            </div>
            <fieldset>
              <legend>Quality and handover</legend>
              {(["safetyPassed", "functionPassed", "accessoriesChecked"] as const).map((key, i) => (
                <label className="relay-check" key={key}>
                  <input
                    type="checkbox"
                    checked={editor[key]}
                    onChange={(e) => field(key, e.target.checked)}
                  />
                  {["Safety checks passed", "Function test passed", "Accessories accounted for"][i]}
                </label>
              ))}
              <label>
                Quality evidence
                <textarea
                  maxLength={2000}
                  value={editor.qualityNote}
                  onChange={(e) => field("qualityNote", e.target.value)}
                />
              </label>
              <label>
                Return handover evidence
                <textarea
                  maxLength={2000}
                  value={editor.returnNote}
                  onChange={(e) => field("returnNote", e.target.value)}
                />
              </label>
            </fieldset>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button type="submit" className="primary">
              Save repair job
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
