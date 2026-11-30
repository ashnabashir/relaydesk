import { ServiceDesk } from "./ServiceDesk";
import { Operations } from "./operations/Operations";
import "./operations/styles.css";
import { useRef, useState, type ReactNode } from "react";
import {
  advanceLoan,
  advanceTreatment,
  cancelLoan,
  dueChecks,
  latestReadings,
  moveObject,
  overview,
  readingAlerts,
  recordEvent,
  saveCheck,
  saveLoan,
  saveLocation,
  saveMember,
  saveObject,
  saveReading,
  saveTask,
  saveTreatment,
  transact,
} from "./engine";
import {
  conditions,
  conditionWeight,
  displayDate,
  formatMoney,
  id,
  initials,
  localDate,
  materials,
  pages,
  shiftDate,
  taskStatuses,
  type ConditionCheck,
  type Loan,
  type Location,
  type Member,
  type EquipmentItem,
  type Page,
  type Reading,
  type Task,
  type Treatment,
  type Workspace,
} from "./model";
import { demoWorkspace } from "./fixtures";
import { downloadFile, loadWorkspace, parseBackup, persistWorkspace, toCsv } from "./persistence";
import {
  checkFields,
  loanFields,
  locationFields,
  memberFields,
  objectFields,
  readingFields,
  taskFields,
  treatmentFields,
} from "./forms";
import {
  Badge,
  Confirm,
  Editor,
  Empty,
  Icon,
  Modal,
  Panel,
  Search,
  Stat,
  Table,
  type Field,
} from "./ui";

const icons = [
  "treatment",
  "grid",
  "collection",
  "check",
  "treatment",
  "loan",
  "environment",
  "tasks",
  "team",
  "activity",
  "reports",
  "collection",
  "settings",
];
const pageDescriptions: Record<Page, string> = {
  "Service desk": "Intake, estimates, approvals, quality checks, and returns.",
  Dashboard: "A clearer picture of the equipment in your care.",
  Equipment: "Every item, its story, and what it needs next.",
  Diagnostics: "A lasting record of observations and recommended care.",
  "Bench plans": "Thoughtful plans, documented interventions, and outcomes.",
  "Loaner fleet": "Keep every departure and return accounted for.",
  Environment: "Observe the spaces that protect your equipment.",
  Tasks: "Small actions that make a lasting difference.",
  Team: "The people behind the care of the equipment.",
  Activity: "A chronological record of workspace changes.",
  Reports: "Useful perspectives for planning and review.",
  Settings: "Your workspace, locations, and portable backups.",
  Operations: "Planning, review, and decisions around the equipment.",
};
type EditKind =
  "object" | "check" | "treatment" | "loan" | "reading" | "task" | "member" | "location";
type EditRecord = {
  kind: EditKind;
  value: Record<string, string | number | boolean>;
  editing: boolean;
};
function asValues(value: object): Record<string, string | number | boolean> {
  return { ...value } as Record<string, string | number | boolean>;
}
function initialPage(): Page {
  try {
    const requested = decodeURIComponent(location.hash.slice(1));
    return pages.includes(requested as Page) ? (requested as Page) : "Service desk";
  } catch {
    return "Service desk";
  }
}
export default function App() {
  const [loaded] = useState(loadWorkspace);
  const [db, setDb] = useState(loaded.workspace);
  const [page, setPage] = useState<Page>(initialPage);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [view, setView] = useState<"grid" | "table">("grid");
  const [editor, setEditor] = useState<EditRecord | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    body: string;
    action: () => void;
  } | null>(null);
  const [message, setMessage] = useState(loaded.warning);
  const [sidebar, setSidebar] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const stats = overview(db);
  const selectedObject = db.objects.find((row) => row.id === selected);
  const money = (value: number) => formatMoney(value, db.settings.currency);
  const name = (objectId: string) =>
    db.objects.find((row) => row.id === objectId)?.title ?? "Unknown item";
  const who = (memberId: string) =>
    db.members.find((row) => row.id === memberId)?.name ?? "Unknown member";
  const where = (locationId: string) =>
    db.locations.find((row) => row.id === locationId)?.name ?? "Unknown location";
  const matches = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(query.toLowerCase().trim());
  function navigate(next: Page) {
    setPage(next);
    window.history.replaceState(null, "", `#${encodeURIComponent(next)}`);
    setQuery("");
    setFilter("All");
    setSidebar(false);
    setSelected(null);
  }
  function update(mutation: (draft: Workspace) => void, success = "Workspace saved.") {
    const next = transact(db, mutation);
    try {
      persistWorkspace(next);
    } catch {
      throw new Error(
        "Browser storage is full or unavailable. Export a backup before trying again.",
      );
    }
    setDb(next);
    setMessage(success);
  }
  function run(action: () => void) {
    try {
      action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Action failed.");
    }
  }
  function edit(kind: EditKind, existing?: object) {
    const date = localDate();
    const firstObject = selected ?? db.objects[0]?.id ?? "";
    const firstMember = db.members.find((row) => row.active)?.id ?? "";
    const firstLocation = db.locations[0]?.id ?? "";
    const defaults: Record<EditKind, object> = {
      object: {
        id: id("OBJ"),
        accession: `RD.${date.slice(0, 4)}.${String(db.objects.length + 1).padStart(3, "0")}`,
        title: "",
        maker: "Fictional manufacturer",
        period: "",
        material: "Power tool",
        locationId: firstLocation,
        condition: "Stable",
        status: "Awaiting diagnosis",
        description: "",
        significance: "",
        acquired: date,
        value: 0,
        width: 0,
        height: 0,
        depth: 0,
        handling: "",
        color: "#8da399",
      },
      check: {
        id: id("CHK"),
        objectId: firstObject,
        authorId: firstMember,
        date,
        condition: "Stable",
        surface: "",
        structure: "",
        action: "",
        nextCheck: shiftDate(date, db.settings.checkInterval),
      },
      treatment: {
        id: id("TRT"),
        objectId: firstObject,
        assigneeId: firstMember,
        title: "",
        status: "Planned",
        priority: "Normal",
        start: date,
        due: shiftDate(date, 7),
        diagnosis: "",
        approach: "",
        materials: "",
        outcome: "",
        hours: 0,
        budget: 0,
        previousLocationId: firstLocation,
        previousStatus: "Awaiting diagnosis",
      },
      loan: {
        id: id("LON"),
        objectId: firstObject,
        institution: "",
        contact: "",
        start: date,
        end: shiftDate(date, 30),
        status: "Draft",
        purpose: "",
        packing: "",
        insurance: db.objects.find((row) => row.id === firstObject)?.value ?? 0,
        returnLocationId: firstLocation,
      },
      reading: {
        id: id("ENV"),
        locationId: firstLocation,
        date,
        time: new Date().toTimeString().slice(0, 5),
        temperature: 21,
        humidity: 45,
        note: "",
      },
      task: {
        id: id("TSK"),
        title: "",
        objectId: firstObject,
        assigneeId: firstMember,
        due: shiftDate(date, 1),
        status: "Planned",
        priority: "Normal",
        notes: "",
      },
      member: {
        id: id("MEM"),
        name: "Demo ",
        role: "",
        specialty: "",
        active: true,
      },
      location: {
        id: id("LOC"),
        name: "",
        kind: "Storage",
        capacity: 20,
        minTemperature: 17,
        maxTemperature: 24,
        minHumidity: 40,
        maxHumidity: 60,
      },
    };
    setEditor({
      kind,
      value: asValues(existing ?? defaults[kind]),
      editing: Boolean(existing),
    });
  }
  function editorFields(value: EditRecord): Field[] {
    const fields: Record<EditKind, () => Field[]> = {
      object: () => objectFields(db, value.editing),
      check: () => checkFields(db),
      treatment: () => treatmentFields(db, value.editing),
      loan: () => loanFields(db),
      reading: () => readingFields(db),
      task: () => taskFields(db),
      member: memberFields,
      location: locationFields,
    };
    return fields[value.kind]();
  }
  function saveEditor(values: Record<string, string | number | boolean>) {
    if (!editor) return;
    update((draft) => {
      switch (editor.kind) {
        case "object":
          saveObject(draft, values as unknown as EquipmentItem);
          break;
        case "check":
          saveCheck(draft, values as unknown as ConditionCheck);
          break;
        case "treatment":
          saveTreatment(draft, values as unknown as Treatment);
          break;
        case "loan":
          saveLoan(draft, values as unknown as Loan);
          break;
        case "reading":
          saveReading(draft, values as unknown as Reading);
          break;
        case "task":
          saveTask(draft, values as unknown as Task);
          break;
        case "member":
          saveMember(draft, values as unknown as Member);
          break;
        case "location":
          saveLocation(draft, values as unknown as Location);
          break;
      }
    });
  }
  function exportEquipment() {
    const rows: (string | number)[][] = [
      [
        "Serial",
        "Title",
        "Manufacturer",
        "Material",
        "Condition",
        "Status",
        "Location",
        "Valuation",
      ],
    ];
    db.objects.forEach((item) =>
      rows.push([
        item.accession,
        item.title,
        item.maker,
        item.material,
        item.condition,
        item.status,
        where(item.locationId),
        item.value,
      ]),
    );
    downloadFile("relaydesk-equipment.csv", toCsv(rows), "text/csv;charset=utf-8");
    setMessage("Equipment CSV exported.");
  }
  function exportBackup() {
    downloadFile(
      `relaydesk-backup-${localDate()}.json`,
      JSON.stringify(db, null, 2),
      "application/json",
    );
    setMessage("Workspace backup exported.");
  }
  async function importBackup(file: File) {
    try {
      if (file.size > 10000000) throw new Error("Backup exceeds the 10 MB import limit.");
      const next = parseBackup(await file.text());
      setConfirmation({
        title: "Replace this workspace?",
        body: `This backup contains ${next.objects.length} equipment items, ${next.operations?.records.length ?? 0} operations records, and ${next.events.length + (next.operations?.events.length ?? 0)} activity records. Export your current workspace first if you need to keep it.`,
        action: () => {
          recordEvent(
            next,
            "Backup restored",
            "Workspace replaced from a locally selected backup.",
          );
          persistWorkspace(next);
          setDb(next);
          setSelected(null);
          setMessage("Backup imported successfully.");
        },
      });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not read backup.");
    }
  }
  function toolbar(options?: string[], placeholder?: string) {
    return (
      <div className="toolbar">
        <Search value={query} onChange={setQuery} placeholder={placeholder} />
        {options && (
          <select
            aria-label="Filter records"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option>All</option>
            {options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        )}
      </div>
    );
  }
  function objectCard(item: EquipmentItem) {
    return (
      <button className="item-card" key={item.id} onClick={() => setSelected(item.id)}>
        <div
          className={`object-art art-${item.material.toLowerCase().replace(" ", "-")}`}
          style={{ "--equipment-color": item.color } as React.CSSProperties}
        >
          <div className="equipment-frame">
            <div className="equipment-shape" />
            <div className="equipment-horizon" />
          </div>
          <span className="equipment-material">{item.material}</span>
        </div>
        <div className="item-info">
          <div className="eyebrow">{item.accession}</div>
          <h3>{item.title}</h3>
          <p>{where(item.locationId)}</p>
          <div className="card-bottom">
            <Badge>{item.condition}</Badge>
            <span>{item.status}</span>
          </div>
        </div>
      </button>
    );
  }
  function dashboard(): ReactNode {
    const priority = [...db.objects]
      .filter((row) => conditionWeight(row.condition) >= 1)
      .sort((a, b) => conditionWeight(b.condition) - conditionWeight(a.condition));
    return (
      <>
        <div className="hero">
          <div>
            <div className="eyebrow light">REPAIR OPERATIONS</div>
            <h2>
              Good care starts
              <br />
              with a clear picture.
            </h2>
            <p>
              A quiet workspace for the objects,
              <br />
              people, and plans that matter.
            </p>
            <button className="button cream" onClick={() => navigate("Equipment")}>
              Explore the collection
            </button>
          </div>
          <div className="hero-equipment" aria-hidden="true">
            <div className="arch">
              <div className="vase-neck" />
              <div className="vase" />
              <div className="vase-line" />
            </div>
            <span>RELAYDESK DEMO WORKSHOP</span>
          </div>
        </div>
        <div className="stats">
          <Stat
            label="Equipment items"
            value={stats.objects}
            note={`${db.objects.filter((row) => row.status === "Ready for pickup").length} currently on display`}
            icon="collection"
          />
          <Stat
            label="Items needing care"
            value={stats.atRisk}
            note="At risk or critical condition"
            icon="check"
          />
          <Stat
            label="Open repairs"
            value={stats.treatments}
            note={`${stats.treatmentHours} hours recorded`}
            icon="treatment"
          />
          <Stat
            label="Space alerts"
            value={stats.alerts}
            note="Latest readings outside your targets"
            icon="environment"
          />
        </div>
        <div className="dashboard-grid">
          <Panel
            title="On the care list"
            subtitle="Items that need a closer look"
            action={
              <button className="text-button" onClick={() => navigate("Diagnostics")}>
                View checks
              </button>
            }
          >
            <div className="care-list">
              {priority.slice(0, 4).map((item) => (
                <button className="care-row" key={item.id} onClick={() => setSelected(item.id)}>
                  <div className="item-mini" style={{ background: item.color }}>
                    <Icon name="collection" />
                  </div>
                  <div>
                    <strong>{item.title}</strong>
                    <small>
                      {item.accession} · {where(item.locationId)}
                    </small>
                  </div>
                  <Badge>{item.condition}</Badge>
                </button>
              ))}
            </div>
          </Panel>
          <Panel
            title="Up next"
            subtitle="The next steps for your team"
            action={
              <button className="text-button" onClick={() => navigate("Tasks")}>
                All tasks
              </button>
            }
          >
            <div className="task-list">
              {db.tasks
                .filter((row) => row.status !== "Complete")
                .sort((a, b) => a.due.localeCompare(b.due))
                .slice(0, 4)
                .map((task) => (
                  <button className="task-row" key={task.id} onClick={() => edit("task", task)}>
                    <span className="task-square" />
                    <div>
                      <strong>{task.title}</strong>
                      <small>
                        {displayDate(task.due)} · {who(task.assigneeId).replace("Demo ", "")}
                      </small>
                    </div>
                    <Badge>{task.priority}</Badge>
                  </button>
                ))}
            </div>
          </Panel>
        </div>
        <Panel
          title="A equipment worth caring for"
          subtitle="A few stories from the study equipment"
          action={
            <button className="text-button" onClick={() => navigate("Equipment")}>
              View collection
            </button>
          }
        >
          <div className="item-grid featured">{db.objects.slice(0, 4).map(objectCard)}</div>
        </Panel>
      </>
    );
  }
  function collection(): ReactNode {
    const rows = db.objects.filter(
      (item) =>
        matches(item.title, item.accession, item.maker, item.material) &&
        (filter === "All" || item.material === filter),
    );
    return (
      <>
        {toolbar(materials, "Search title, serial, or manufacturer…")}
        <div className="list-summary">
          <span>{rows.length} objects</span>
          <div className="segmented">
            <button className={view === "grid" ? "active" : ""} onClick={() => setView("grid")}>
              Counter
            </button>
            <button className={view === "table" ? "active" : ""} onClick={() => setView("table")}>
              List
            </button>
          </div>
        </div>
        {!rows.length ? (
          <Empty
            title="No items found"
            description="Try another search or serial a new fictional item."
          />
        ) : view === "grid" ? (
          <div className="item-grid">{rows.map(objectCard)}</div>
        ) : (
          <Panel title="Equipment register">
            <Table headings={["Item", "Material", "Location", "Condition", "Status"]}>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>
                    <button className="table-link" onClick={() => setSelected(item.id)}>
                      {item.title}
                    </button>
                    <small>{item.accession}</small>
                  </td>
                  <td>{item.material}</td>
                  <td>{where(item.locationId)}</td>
                  <td>
                    <Badge>{item.condition}</Badge>
                  </td>
                  <td>{item.status}</td>
                </tr>
              ))}
            </Table>
          </Panel>
        )}
      </>
    );
  }
  function checks(): ReactNode {
    const rows = [...db.checks]
      .filter(
        (row) =>
          matches(name(row.objectId), row.surface, who(row.authorId)) &&
          (filter === "All" || row.condition === filter),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
    return (
      <>
        {toolbar(conditions, "Search checks…")}
        <div className="notice">
          {dueChecks(db).length} objects need a first or follow-up inspection. Condition records are
          append-only; add a new check to document a change.
        </div>
        <div className="record-list">
          {rows.map((row) => (
            <section className="panel record" key={row.id}>
              <div className="record-header">
                <div>
                  <div className="eyebrow">
                    {displayDate(row.date)} · {who(row.authorId)}
                  </div>
                  <button className="heading-button" onClick={() => setSelected(row.objectId)}>
                    {name(row.objectId)}
                  </button>
                </div>
                <Badge>{row.condition}</Badge>
              </div>
              <div className="detail-columns">
                <div>
                  <h4>Surface</h4>
                  <p>{row.surface}</p>
                </div>
                <div>
                  <h4>Structure</h4>
                  <p>{row.structure}</p>
                </div>
                <div>
                  <h4>Next action</h4>
                  <p>{row.action}</p>
                </div>
              </div>
              <div className="record-footer">Next inspection: {displayDate(row.nextCheck)}</div>
            </section>
          ))}
        </div>
        {!rows.length && (
          <Empty
            title="No condition checks"
            description="Record an inspection to start this item’s condition history."
          />
        )}
      </>
    );
  }
  function treatments(): ReactNode {
    const rows = db.treatments.filter(
      (row) =>
        matches(row.title, name(row.objectId), who(row.assigneeId)) &&
        (filter === "All" || row.status === filter),
    );
    return (
      <>
        {toolbar(taskStatuses, "Search repair plans…")}
        <div className="record-list">
          {rows.map((row) => (
            <section className="panel record" key={row.id}>
              <div className="record-header">
                <div>
                  <div className="eyebrow">
                    {name(row.objectId)} · {row.id}
                  </div>
                  <h3>{row.title}</h3>
                </div>
                <Badge>{row.status}</Badge>
              </div>
              <div className="detail-columns">
                <div>
                  <h4>Assessment</h4>
                  <p>{row.diagnosis}</p>
                </div>
                <div>
                  <h4>Approach</h4>
                  <p>{row.approach}</p>
                </div>
                <div>
                  <h4>Plan details</h4>
                  <p>
                    {who(row.assigneeId)}
                    <br />
                    Due {displayDate(row.due)}
                    <br />
                    {row.hours} hours · {money(row.budget)}
                  </p>
                </div>
              </div>
              {row.materials && <p className="muted">Materials: {row.materials}</p>}
              {row.outcome && <div className="notice">Outcome: {row.outcome}</div>}
              <div className="record-footer">
                <Badge>{row.priority}</Badge>
                <div className="button-group">
                  {row.status !== "Complete" && (
                    <button
                      className="button secondary small"
                      onClick={() => edit("treatment", row)}
                    >
                      Edit plan
                    </button>
                  )}
                  {row.status !== "Complete" && (
                    <button
                      className="button primary small"
                      onClick={() => {
                        if (row.status === "Review")
                          setEditor({
                            kind: "treatment",
                            editing: true,
                            value: { ...asValues(row), __complete: true },
                          });
                        else run(() => update((draft) => advanceTreatment(draft, row.id)));
                      }}
                    >
                      {row.status === "Planned"
                        ? "Begin repair"
                        : row.status === "Active"
                          ? "Send for review"
                          : "Complete repair"}
                    </button>
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
        {!rows.length && (
          <Empty
            title="No repair plans found"
            description="Create a repair plan or adjust your filters."
          />
        )}
      </>
    );
  }
  function loans(): ReactNode {
    const rows = db.loans.filter(
      (row) =>
        matches(name(row.objectId), row.institution) && (filter === "All" || row.status === filter),
    );
    return (
      <>
        {toolbar(["Draft", "Approved", "Dispatched", "Returned", "Cancelled"], "Search returns…")}
        <Panel title="Return register" subtitle="Approval, dispatch, and return in one place">
          {rows.length ? (
            <Table headings={["Object / institution", "Dates", "Insurance", "Status", "Actions"]}>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <button className="table-link" onClick={() => setSelected(row.objectId)}>
                      {name(row.objectId)}
                    </button>
                    <small>{row.institution}</small>
                    <small>{row.contact}</small>
                  </td>
                  <td>
                    {displayDate(row.start)}
                    <small>to {displayDate(row.end)}</small>
                  </td>
                  <td>{money(row.insurance)}</td>
                  <td>
                    <Badge>{row.status}</Badge>
                  </td>
                  <td>
                    <div className="button-group">
                      {row.status === "Draft" && (
                        <button
                          className="button secondary small"
                          onClick={() => edit("loan", row)}
                        >
                          Edit
                        </button>
                      )}
                      {["Draft", "Approved", "Dispatched"].includes(row.status) && (
                        <button
                          className="button primary small"
                          onClick={() =>
                            setConfirmation({
                              title: `${row.status === "Draft" ? "Approve" : row.status === "Approved" ? "Dispatch" : "Return"} this loan?`,
                              body: `${name(row.objectId)} · ${row.institution}. The collection availability and condition rules will be checked.`,
                              action: () => update((draft) => advanceLoan(draft, row.id)),
                            })
                          }
                        >
                          {row.status === "Draft"
                            ? "Approve"
                            : row.status === "Approved"
                              ? "Dispatch"
                              : "Return"}
                        </button>
                      )}
                      {["Draft", "Approved"].includes(row.status) && (
                        <button
                          className="text-button"
                          onClick={() =>
                            setConfirmation({
                              title: "Cancel this return?",
                              body: "The return will remain in the register as cancelled.",
                              action: () => update((draft) => cancelLoan(draft, row.id)),
                            })
                          }
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty
              title="No returns found"
              description="Create a fictional return draft to plan a future movement."
            />
          )}
        </Panel>
      </>
    );
  }
  function environment(): ReactNode {
    const latest = latestReadings(db);
    const history = [...db.readings]
      .filter(
        (row) =>
          matches(where(row.locationId), row.note) &&
          (filter === "All" || where(row.locationId) === filter),
      )
      .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
    return (
      <>
        <div className="notice">
          Targets are editable demonstration values, not equipment safety advice. All readings are
          manually entered fictional examples; no sensors are connected.
        </div>
        <div className="environment-grid">
          {db.locations.map((room) => {
            const reading = latest.find((row) => row.locationId === room.id);
            const alerts = reading ? readingAlerts(db, reading) : [];
            return (
              <div
                className={`panel environment-card ${alerts.length ? "alert-border" : ""}`}
                key={room.id}
              >
                <div className="record-header">
                  <h3>{room.name}</h3>
                  <Badge>{!reading ? "No readings" : alerts.length ? "Monitor" : "Stable"}</Badge>
                </div>
                <div className="climate-values">
                  <div>
                    <strong>
                      {reading?.temperature ?? "—"}
                      <span>°C</span>
                    </strong>
                    <small>Temperature</small>
                  </div>
                  <div>
                    <strong>
                      {reading?.humidity ?? "—"}
                      <span>%</span>
                    </strong>
                    <small>Relative humidity</small>
                  </div>
                </div>
                <div className="range-track">
                  <span
                    style={{
                      width: `${Math.min(100, reading?.humidity ?? 0)}%`,
                    }}
                  />
                </div>
                <p>
                  Targets: {room.minTemperature}–{room.maxTemperature} °C · {room.minHumidity}–
                  {room.maxHumidity}% RH
                </p>
                <small>
                  {reading
                    ? `${displayDate(reading.date)} at ${reading.time}`
                    : "Record the first observation"}
                </small>
                {alerts.map((alert) => (
                  <div className="alert-text" key={alert}>
                    {alert}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        {toolbar(
          db.locations.map((row) => row.name),
          "Search reading history…",
        )}
        <Panel title="Reading history">
          <Table headings={["Location", "Date & time", "Temperature", "Humidity", "Observation"]}>
            {history.map((row) => (
              <tr key={row.id}>
                <td>{where(row.locationId)}</td>
                <td>
                  {displayDate(row.date)}
                  <small>{row.time}</small>
                </td>
                <td>{row.temperature} °C</td>
                <td>{row.humidity}% RH</td>
                <td>
                  {row.note || "No additional note"}
                  {readingAlerts(db, row).map((alert) => (
                    <small className="alert-text" key={alert}>
                      {alert}
                    </small>
                  ))}
                </td>
              </tr>
            ))}
          </Table>
          {!history.length && (
            <Empty
              title="No readings found"
              description="Record an observation or adjust the filter."
            />
          )}
        </Panel>
      </>
    );
  }
  function tasks(): ReactNode {
    const rows = db.tasks.filter(
      (row) =>
        matches(row.title, name(row.objectId), who(row.assigneeId)) &&
        (filter === "All" || row.priority === filter),
    );
    return (
      <>
        {toolbar(["High", "Normal", "Low"], "Search tasks…")}
        <div className="kanban">
          {taskStatuses.map((status) => (
            <section className="kanban-column" key={status}>
              <div className="kanban-heading">
                <h2>{status}</h2>
                <span>{rows.filter((row) => row.status === status).length}</span>
              </div>
              {rows
                .filter((row) => row.status === status)
                .sort((a, b) => a.due.localeCompare(b.due))
                .map((row) => (
                  <button className="task-card" key={row.id} onClick={() => edit("task", row)}>
                    <Badge>{row.priority}</Badge>
                    <h3>{row.title}</h3>
                    <p>{name(row.objectId)}</p>
                    <div className="task-card-footer">
                      <span
                        className={
                          row.due < localDate() && row.status !== "Complete" ? "alert-text" : ""
                        }
                      >
                        {displayDate(row.due)}
                      </span>
                      <span className="avatar" title={who(row.assigneeId)}>
                        {initials(who(row.assigneeId))}
                      </span>
                    </div>
                  </button>
                ))}
              {!rows.some((row) => row.status === status) && (
                <p className="column-empty">No tasks here</p>
              )}
            </section>
          ))}
        </div>
      </>
    );
  }
  function team(): ReactNode {
    const rows = db.members.filter((row) => matches(row.name, row.role, row.specialty));
    return (
      <>
        {toolbar(undefined, "Search team…")}
        <div className="team-grid">
          {rows.map((row) => (
            <section className="panel member-card" key={row.id}>
              <div className="avatar large">{initials(row.name)}</div>
              <h3>{row.name}</h3>
              <p>{row.role}</p>
              <span className="muted">{row.specialty}</span>
              <div className="member-stats">
                <div>
                  <strong>
                    {
                      db.tasks.filter(
                        (task) => task.assigneeId === row.id && task.status !== "Complete",
                      ).length
                    }
                  </strong>
                  <span>open tasks</span>
                </div>
                <div>
                  <strong>
                    {
                      db.treatments.filter(
                        (t) => t.assigneeId === row.id && t.status !== "Complete",
                      ).length
                    }
                  </strong>
                  <span>repairs</span>
                </div>
              </div>
              <div className="record-footer">
                <Badge>{row.active ? "Active" : "Inactive"}</Badge>
                <button className="button secondary small" onClick={() => edit("member", row)}>
                  Edit member
                </button>
              </div>
            </section>
          ))}
        </div>
        {!rows.length && (
          <Empty title="No team members found" description="Try a different name or specialty." />
        )}
      </>
    );
  }
  function activity(): ReactNode {
    const rows = db.events.filter((row) => matches(row.action, row.detail));
    return (
      <>
        {toolbar(undefined, "Search activity…")}
        <Panel
          title="Workspace activity"
          subtitle="The latest 500 events are retained in local storage"
        >
          <div className="timeline">
            {rows.map((row) => (
              <div className="timeline-row" key={row.id}>
                <div className="timeline-icon">
                  <Icon name="activity" size={16} />
                </div>
                <div>
                  <strong>{row.action}</strong>
                  <p>{row.detail}</p>
                  <small>{new Date(row.at).toLocaleString()}</small>
                </div>
              </div>
            ))}
          </div>
          {!rows.length && (
            <Empty title="No activity found" description="Workspace changes will appear here." />
          )}
        </Panel>
      </>
    );
  }
  function reports(): ReactNode {
    return (
      <>
        <div className="stats">
          <Stat
            label="Equipment valuation"
            value={money(stats.totalValue)}
            note="Fictional recorded values"
            icon="collection"
          />
          <Stat
            label="Repair budget"
            value={money(stats.treatmentBudget)}
            note="All repair plans"
            icon="treatment"
          />
          <Stat
            label="Inspections due"
            value={stats.dueChecks}
            note="Includes items without a first check"
            icon="check"
          />
          <Stat
            label="Overdue tasks"
            value={stats.overdueTasks}
            note="Unfinished and past the due date"
            icon="tasks"
          />
        </div>
        <div className="dashboard-grid">
          <Panel title="Condition overview" subtitle="Current recorded condition of each item">
            <div className="bar-chart">
              {conditions.map((condition) => {
                const count = db.objects.filter((row) => row.condition === condition).length;
                return (
                  <div className="bar-row" key={condition}>
                    <span>{condition}</span>
                    <div className="bar-track">
                      <div
                        className={`bar-fill ${condition.toLowerCase().replace(" ", "-")}`}
                        style={{
                          width: `${db.objects.length ? (count / db.objects.length) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <strong>{count}</strong>
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="Material mix" subtitle="The composition of the study equipment">
            <div className="bar-chart">
              {materials.map((material) => {
                const count = db.objects.filter((row) => row.material === material).length;
                return (
                  <div className="bar-row" key={material}>
                    <span>{material}</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${db.objects.length ? (count / db.objects.length) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <strong>{count}</strong>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
        <Panel
          title="Location occupancy"
          subtitle="Items on return are excluded from physical occupancy"
        >
          <Table headings={["Location", "Type", "Items", "Capacity", "Usage"]}>
            {db.locations.map((room) => {
              const count = db.objects.filter(
                (row) => row.locationId === room.id && row.status !== "With customer",
              ).length;
              return (
                <tr key={room.id}>
                  <td>{room.name}</td>
                  <td>{room.kind}</td>
                  <td>{count}</td>
                  <td>{room.capacity}</td>
                  <td>
                    <div className="occupancy">
                      <span style={{ width: `${(count / room.capacity) * 100}%` }} />
                    </div>
                    {Math.round((count / room.capacity) * 100)}%
                  </td>
                </tr>
              );
            })}
          </Table>
        </Panel>
        <Panel
          title="Inspection queue"
          action={
            <button className="button secondary small" onClick={() => navigate("Diagnostics")}>
              Open checks
            </button>
          }
        >
          <Table headings={["Item", "Condition", "Location", "Action"]}>
            {dueChecks(db).map((item) => (
              <tr key={item.id}>
                <td>{item.title}</td>
                <td>
                  <Badge>{item.condition}</Badge>
                </td>
                <td>{where(item.locationId)}</td>
                <td>
                  <button
                    className="text-button"
                    onClick={() => {
                      setSelected(item.id);
                      edit("check", {
                        id: id("CHK"),
                        objectId: item.id,
                        authorId: db.members.find((row) => row.active)?.id ?? "",
                        date: localDate(),
                        condition: item.condition,
                        nextCheck: shiftDate(localDate(), db.settings.checkInterval),
                        surface: "",
                        structure: "",
                        action: "",
                      });
                    }}
                  >
                    Record check
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      </>
    );
  }
  function settings(): ReactNode {
    return (
      <>
        <div className="settings-grid">
          <Panel title="Workspace preferences" subtitle="Stored in this browser on this device">
            <form
              className="settings-form"
              key={JSON.stringify(db.settings)}
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                run(() =>
                  update((draft) => {
                    draft.settings.workshop = String(data.get("workshop")).trim();
                    draft.settings.currency = String(
                      data.get("currency"),
                    ) as Workspace["settings"]["currency"];
                    draft.settings.checkInterval = Number(data.get("checkInterval"));
                    recordEvent(
                      draft,
                      "Preferences updated",
                      "Workshop name, currency, or inspection interval changed.",
                    );
                  }),
                );
              }}
            >
              <label>
                Workshop name
                <input
                  name="workshop"
                  defaultValue={db.settings.workshop}
                  required
                  maxLength={150}
                />
              </label>
              <label>
                Display currency
                <select name="currency" defaultValue={db.settings.currency}>
                  <option>USD</option>
                  <option>GBP</option>
                  <option>EUR</option>
                </select>
                <small>Changes the displayed currency label; values are not converted.</small>
              </label>
              <label>
                Default inspection interval (days)
                <input
                  name="checkInterval"
                  type="number"
                  min={1}
                  max={3650}
                  defaultValue={db.settings.checkInterval}
                  required
                />
              </label>
              <button className="button primary" type="submit">
                Save preferences
              </button>
            </form>
          </Panel>
          <Panel title="Backups & portability" subtitle="Your records stay in your browser">
            <div className="settings-actions">
              <p>
                Export a backup before clearing browser storage or switching devices. Imported
                workspaces are checked for valid records, relationships, and workflow states.
              </p>
              <button className="button secondary" onClick={exportBackup}>
                <Icon name="download" />
                Export JSON backup
              </button>
              <button className="button secondary" onClick={() => importInput.current?.click()}>
                Import JSON backup
              </button>
              <button className="button secondary" onClick={exportEquipment}>
                Export equipment CSV
              </button>
              <hr />
              <button
                className="button danger-button"
                onClick={() =>
                  setConfirmation({
                    title: "Reset to fictional demo data?",
                    body: "This replaces the current local workspace. Export a backup first to keep your changes.",
                    action: () => {
                      const next = demoWorkspace();
                      persistWorkspace(next);
                      setDb(next);
                      setSelected(null);
                      setMessage("Fictional demonstration data restored.");
                    },
                  })
                }
              >
                Reset demonstration workspace
              </button>
              <input
                ref={importInput}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void importBackup(file);
                  event.target.value = "";
                }}
              />
            </div>
          </Panel>
        </div>
        <Panel
          title="Locations & environmental targets"
          subtitle="Demonstration thresholds are configurable per space"
          action={
            <button className="button secondary small" onClick={() => edit("location")}>
              Add location
            </button>
          }
        >
          <Table headings={["Location", "Type", "Capacity", "Temperature", "Humidity", "Actions"]}>
            {db.locations.map((room) => (
              <tr key={room.id}>
                <td>{room.name}</td>
                <td>{room.kind}</td>
                <td>{room.capacity}</td>
                <td>
                  {room.minTemperature}–{room.maxTemperature} °C
                </td>
                <td>
                  {room.minHumidity}–{room.maxHumidity}% RH
                </td>
                <td>
                  <button className="text-button" onClick={() => edit("location", room)}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
        <div className="notice">
          RelayDesk is a fictional demonstration, authored with AI assistance. It has no
          authentication, cloud synchronization, sensor connection, or real customer records.
        </div>
      </>
    );
  }
  const views: Record<Page, () => ReactNode> = {
    "Service desk": () => (
      <ServiceDesk
        workspace={db}
        onChange={(jobs) =>
          update((draft) => {
            draft.repairJobs = jobs;
          }, "Repair jobs saved.")
        }
      />
    ),
    Dashboard: dashboard,
    Equipment: collection,
    Diagnostics: checks,
    "Bench plans": treatments,
    "Loaner fleet": loans,
    Environment: environment,
    Tasks: tasks,
    Team: team,
    Activity: activity,
    Reports: reports,
    Operations: () => (
      <Operations
        workspace={db}
        onChange={(operations) =>
          update((draft) => {
            draft.operations = operations;
          }, "Operations saved.")
        }
        onOpenObject={setSelected}
      />
    ),
    Settings: settings,
  };
  const addActions: Partial<Record<Page, { label: string; kind: EditKind }>> = {
    Equipment: { label: "Add equipment", kind: "object" },
    Diagnostics: { label: "Record check", kind: "check" },
    "Bench plans": { label: "Plan repair", kind: "treatment" },
    "Loaner fleet": { label: "New return", kind: "loan" },
    Environment: { label: "Record reading", kind: "reading" },
    Tasks: { label: "New task", kind: "task" },
    Team: { label: "Add member", kind: "member" },
  };
  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <aside className={`sidebar ${sidebar ? "open" : ""}`}>
        <a
          className="brand"
          href="#Service%20desk"
          onClick={(event) => {
            event.preventDefault();
            navigate("Service desk");
          }}
        >
          <span className="brand-mark">
            <Icon name="treatment" size={25} />
          </span>
          <div>
            RelayDesk<small>REPAIR OPERATIONS</small>
          </div>
        </a>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav aria-label="Primary navigation">
          {pages.map((item, index) => (
            <button
              key={item}
              className={page === item ? "nav-item selected" : "nav-item"}
              onClick={() => navigate(item)}
              aria-current={page === item ? "page" : undefined}
            >
              <Icon name={icons[index]} />
              <span>{item}</span>
              {item === "Tasks" && stats.overdueTasks > 0 && (
                <span className="nav-count">{stats.overdueTasks}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <Icon name="treatment" />
          <strong>Every handoff accounted for.</strong>
          <p>
            A clear diagnosis.
            <br />A confident return.
          </p>
        </div>
        <div className="workspace-user">
          <span className="avatar">RD</span>
          <div>
            <strong>Demo workshop</strong>
            <small>Local · fictional data</small>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="Toggle navigation"
            onClick={() => setSidebar(!sidebar)}
          >
            <Icon name="menu" />
          </button>
          <div className="breadcrumb">
            Workspace <span>/</span> <strong>{page}</strong>
          </div>
          <div className="topbar-right">
            <span className="demo-pill">FICTIONAL WORKSHOP</span>
            <span className="avatar">RD</span>
          </div>
        </header>
        <main id="main">
          <div className="page-heading">
            <div>
              <div className="eyebrow">{db.settings.workshop}</div>
              <h1>{page === "Dashboard" ? "Workshop overview" : page}</h1>
              <p>{pageDescriptions[page]}</p>
            </div>
            <div className="button-group">
              {page === "Dashboard" && (
                <span className="today-label">{displayDate(localDate())}</span>
              )}
              {page === "Equipment" && (
                <button className="button secondary" onClick={exportEquipment}>
                  <Icon name="download" size={17} />
                  Export
                </button>
              )}
              {addActions[page] && (
                <button className="button primary" onClick={() => edit(addActions[page]!.kind)}>
                  <Icon name="plus" size={18} />
                  {addActions[page]!.label}
                </button>
              )}
              {page === "Reports" && (
                <button className="button secondary" onClick={() => window.print()}>
                  Print report
                </button>
              )}
            </div>
          </div>
          {message && (
            <div className="toast" role="status">
              <span>{message}</span>
              <button
                className="icon-button"
                aria-label="Dismiss message"
                onClick={() => setMessage("")}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          {views[page]()}
        </main>
        <footer className="app-footer">
          RELAYDESK <span>Built for organized repair teams · Fictional demonstration</span>
          <span>Stored locally on this device</span>
        </footer>
      </div>
      {selectedObject && !editor && (
        <Modal title={selectedObject.title} onClose={() => setSelected(null)} wide>
          <div className="modal-body">
            <div className="item-detail-header">
              <div>
                <div className="eyebrow">{selectedObject.accession}</div>
                <p>
                  {selectedObject.maker} · {selectedObject.period}
                </p>
              </div>
              <Badge>{selectedObject.condition}</Badge>
            </div>
            <p>{selectedObject.description}</p>
            <div className="detail-columns">
              <div>
                <h4>Location</h4>
                <p>
                  {where(selectedObject.locationId)}
                  <br />
                  {selectedObject.status}
                </p>
              </div>
              <div>
                <h4>Category & size</h4>
                <p>
                  {selectedObject.material}
                  <br />
                  {selectedObject.width} × {selectedObject.height} × {selectedObject.depth} cm
                </p>
              </div>
              <div>
                <h4>Recorded valuation</h4>
                <p>{money(selectedObject.value)}</p>
              </div>
            </div>
            <div className="notice">
              <strong>Handling notes</strong>
              <p>{selectedObject.handling || "No handling notes recorded."}</p>
            </div>
            <h4>Equipment significance</h4>
            <p>{selectedObject.significance || "Not recorded."}</p>
            <h4>Condition history</h4>
            {db.checks
              .filter((row) => row.objectId === selectedObject.id)
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((row) => (
                <div className="detail-history" key={row.id}>
                  <Badge>{row.condition}</Badge>
                  <span>{displayDate(row.date)}</span>
                  <p>{row.surface}</p>
                </div>
              ))}
            {!db.checks.some((row) => row.objectId === selectedObject.id) && (
              <p className="muted">No inspections recorded yet.</p>
            )}
          </div>
          <div className="modal-footer wrap">
            <button className="button secondary" onClick={() => edit("object", selectedObject)}>
              Edit object
            </button>
            <button className="button secondary" onClick={() => edit("check")}>
              Record check
            </button>
            <button
              className="button primary"
              onClick={() =>
                setEditor({
                  kind: "object",
                  editing: true,
                  value: {
                    id: selectedObject.id,
                    locationId: selectedObject.locationId,
                    status:
                      selectedObject.status === "Ready for pickup"
                        ? "Ready for pickup"
                        : "Awaiting diagnosis",
                    reason: "",
                    __move: true,
                  },
                })
              }
            >
              Move object
            </button>
          </div>
        </Modal>
      )}
      {editor && (
        <Editor
          key={
            String(editor.value.id) + String(editor.value.__complete ?? editor.value.__move ?? "")
          }
          title={
            editor.value.__move
              ? "Move equipment item"
              : editor.value.__complete
                ? "Complete repair"
                : `${editor.editing ? "Edit" : "New"} ${editor.kind === "check" ? "condition check" : editor.kind}`
          }
          fields={
            editor.value.__move
              ? [
                  {
                    name: "locationId",
                    label: "Destination",
                    type: "select",
                    options: db.locations.map((row) => ({
                      value: row.id,
                      label: row.name,
                    })),
                  },
                  {
                    name: "status",
                    label: "Destination status",
                    type: "select",
                    options: ["Awaiting diagnosis", "Ready for pickup"].map((value) => ({
                      value,
                      label: value,
                    })),
                  },
                  {
                    name: "reason",
                    label: "Reason for movement",
                    type: "textarea",
                    full: true,
                  },
                ]
              : editor.value.__complete
                ? [
                    {
                      name: "outcome",
                      label: "Repair outcome",
                      type: "textarea",
                      full: true,
                    },
                  ]
                : editorFields(editor)
          }
          initial={editor.value}
          onClose={() => setEditor(null)}
          note={
            editor.value.__move
              ? "Movement is recorded in the activity log. Active returns and repairs must be resolved first."
              : editor.kind === "member" || editor.kind === "loan" || editor.kind === "object"
                ? "Use fictional names and organizations only in this study workspace."
                : undefined
          }
          onSave={(values) => {
            if (editor.value.__move)
              update((draft) =>
                moveObject(
                  draft,
                  String(values.id),
                  String(values.locationId),
                  String(values.status) as EquipmentItem["status"],
                  String(values.reason),
                ),
              );
            else if (editor.value.__complete)
              update((draft) => advanceTreatment(draft, String(values.id), String(values.outcome)));
            else saveEditor(values);
          }}
        />
      )}
      {confirmation && (
        <Confirm
          title={confirmation.title}
          onClose={() => setConfirmation(null)}
          onConfirm={confirmation.action}
        >
          <p>{confirmation.body}</p>
        </Confirm>
      )}
    </div>
  );
}
