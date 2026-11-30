import { validateJobs } from "./repair.ts";
import { assertOperations } from "./operations/validation.ts";
import { resources } from "./operations/resources/index.ts";
import {
  conditions,
  conditionWeight,
  id,
  localDate,
  materials,
  taskStatuses,
  type EquipmentStatus,
  type ConditionCheck,
  type Loan,
  type Location,
  type Member,
  type EquipmentItem,
  type Reading,
  type Task,
  type Treatment,
  type Workspace,
} from "./model.ts";

export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message);
}

function finite(value: number, minimum: number, maximum: number, label: string): void {
  ensure(
    Number.isFinite(value) && value >= minimum && value <= maximum,
    `${label} must be between ${minimum} and ${maximum}.`,
  );
}

function text(value: string, label: string, maximum = 4000): void {
  ensure(typeof value === "string" && value.trim().length > 0, `${label} is required.`);
  ensure(value.length <= maximum, `${label} is too long.`);
}

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

function date(value: string, label: string): void {
  ensure(isDate(value), `${label} must be a valid date.`);
}

function object(db: Workspace, objectId: string): EquipmentItem {
  const value = db.objects.find((row) => row.id === objectId);
  ensure(value, "The equipment item no longer exists.");
  return value;
}

function member(db: Workspace, memberId: string): Member {
  const value = db.members.find((row) => row.id === memberId);
  ensure(value && value.active, "Select an active team member.");
  return value;
}

function location(db: Workspace, locationId: string): Location {
  const value = db.locations.find((row) => row.id === locationId);
  ensure(value, "Select an existing location.");
  return value;
}

export function recordEvent(db: Workspace, action: string, detail: string): void {
  db.events.unshift({
    id: id("EVT"),
    at: new Date().toISOString(),
    action,
    detail,
  });
  db.events = db.events.slice(0, 500);
}

export function transact(db: Workspace, mutation: (draft: Workspace) => void): Workspace {
  const draft = structuredClone(db);
  mutation(draft);
  validateWorkspace(draft);
  return draft;
}

export function saveObject(db: Workspace, value: EquipmentItem): void {
  text(value.title, "Item title", 150);
  text(value.accession, "Serial number", 80);
  text(value.maker, "Manufacturer", 150);
  date(value.acquired, "Intake date");
  ensure(materials.includes(value.material), "Choose a valid material.");
  ensure(conditions.includes(value.condition), "Choose a valid condition.");
  ensure(
    !db.objects.some(
      (row) => row.id !== value.id && row.accession.toLowerCase() === value.accession.toLowerCase(),
    ),
    "Serial numbers must be unique.",
  );
  finite(value.value, 0, 1000000000, "Valuation");
  finite(value.width, 0, 100000, "Width");
  finite(value.height, 0, 100000, "Height");
  finite(value.depth, 0, 100000, "Depth");
  const existing = db.objects.find((row) => row.id === value.id);
  if (existing) {
    ensure(
      existing.locationId === value.locationId && existing.status === value.status,
      "Use movement or return actions to change an item’s location or status.",
    );
    Object.assign(existing, value);
  } else {
    const room = location(db, value.locationId);
    ensure(
      db.objects.filter((row) => row.locationId === room.id && row.status !== "With customer")
        .length < room.capacity,
      "This location is at capacity.",
    );
    ensure(
      value.status === "Awaiting diagnosis" || value.status === "Ready for pickup",
      "New items must begin in storage or on display.",
    );
    db.objects.push(value);
  }
  recordEvent(
    db,
    existing ? "Item updated" : "Item accessioned",
    `${value.accession} · ${value.title}`,
  );
}

export function moveObject(
  db: Workspace,
  objectId: string,
  locationId: string,
  status: EquipmentStatus,
  reason: string,
): void {
  const item = object(db, objectId);
  const room = location(db, locationId);
  text(reason, "Movement reason");
  ensure(item.status !== "With customer", "Return the active return before moving this item.");
  ensure(
    !db.treatments.some(
      (t) => t.objectId === objectId && (t.status === "Active" || t.status === "Review"),
    ),
    "Complete the active repair before moving this item.",
  );
  ensure(
    status === "Awaiting diagnosis" || status === "Ready for pickup",
    "Select storage or display as the destination status.",
  );
  ensure(
    item.locationId === locationId ||
      db.objects.filter((row) => row.locationId === locationId && row.status !== "With customer")
        .length < room.capacity,
    "The destination is at capacity.",
  );
  const previous = location(db, item.locationId).name;
  item.locationId = locationId;
  item.status = status;
  recordEvent(db, "Item moved", `${item.accession}: ${previous} to ${room.name}. ${reason}`);
}

export function saveCheck(db: Workspace, value: ConditionCheck): void {
  const item = object(db, value.objectId);
  member(db, value.authorId);
  date(value.date, "Inspection date");
  date(value.nextCheck, "Next inspection date");
  ensure(value.date <= localDate(), "Inspections cannot be recorded in the future.");
  ensure(value.nextCheck >= value.date, "The next inspection must follow this inspection.");
  ensure(conditions.includes(value.condition), "Select a valid condition.");
  text(value.surface, "Surface observations");
  text(value.structure, "Structural observations");
  text(value.action, "Recommended action");
  ensure(!db.checks.some((row) => row.id === value.id), "Condition records are append-only.");
  db.checks.push(value);
  const latest = db.checks
    .filter((row) => row.objectId === item.id)
    .sort((a, b) => b.date.localeCompare(a.date) || db.checks.indexOf(b) - db.checks.indexOf(a))[0];
  item.condition = latest.condition;
  recordEvent(db, "Condition check recorded", `${item.accession} · ${value.condition}`);
}

export function saveTreatment(db: Workspace, value: Treatment): void {
  const item = object(db, value.objectId);
  member(db, value.assigneeId);
  text(value.title, "Repair title", 200);
  text(value.diagnosis, "Assessment");
  text(value.approach, "Repair approach");
  date(value.start, "Start date");
  date(value.due, "Due date");
  ensure(value.due >= value.start, "Repair due date must follow its start.");
  finite(value.hours, 0, 100000, "Recorded hours");
  finite(value.budget, 0, 10000000, "Budget");
  ensure(taskStatuses.includes(value.status), "Select a valid repair status.");
  ensure(["Low", "Normal", "High"].includes(value.priority), "Select a valid priority.");
  const previous = db.treatments.find((row) => row.id === value.id);
  ensure(!previous || previous.objectId === value.objectId, "The linked item cannot be changed.");
  ensure(!previous || previous.status !== "Complete", "Completed repair records are locked.");
  ensure(
    !previous || previous.status === value.status,
    "Use the repair workflow to change status.",
  );
  ensure(previous || value.status === "Planned", "New repair plans must start as Planned.");
  ensure(
    !db.treatments.some(
      (row) => row.id !== value.id && row.objectId === value.objectId && row.status !== "Complete",
    ),
    "An open repair plan already exists for this item.",
  );
  if (previous) Object.assign(previous, value);
  else
    db.treatments.push({
      ...value,
      previousLocationId: item.locationId,
      previousStatus: item.status,
    });
  recordEvent(
    db,
    previous ? "Repair plan updated" : "Repair planned",
    `${item.accession} · ${value.title}`,
  );
}

export function advanceTreatment(db: Workspace, treatmentId: string, outcome = ""): void {
  const treatment = db.treatments.find((row) => row.id === treatmentId);
  ensure(treatment, "Repair not found.");
  const item = object(db, treatment.objectId);
  member(db, treatment.assigneeId);
  const next = taskStatuses[taskStatuses.indexOf(treatment.status) + 1];
  ensure(next, "This repair is already complete.");
  if (next === "Active") {
    ensure(item.status !== "With customer", "The item must be returned before repair starts.");
    const studio = db.locations.find((row) => row.kind === "Workshop");
    ensure(studio, "Create a repair studio before starting repair.");
    ensure(
      studio.id === item.locationId ||
        db.objects.filter((row) => row.locationId === studio.id && row.status !== "With customer")
          .length < studio.capacity,
      "The repair studio is at capacity.",
    );
    treatment.previousLocationId = item.locationId;
    treatment.previousStatus = item.status;
    item.locationId = studio.id;
    item.status = "Under repair";
  }
  if (next === "Complete") {
    text(outcome, "Repair outcome");
    treatment.outcome = outcome;
    const destination = location(db, treatment.previousLocationId);
    ensure(
      destination.id === item.locationId ||
        db.objects.filter(
          (row) => row.locationId === destination.id && row.status !== "With customer",
        ).length < destination.capacity,
      "The return location is full. Free capacity before completing repair.",
    );
    item.locationId = destination.id;
    item.status =
      treatment.previousStatus === "Ready for pickup" ? "Ready for pickup" : "Awaiting diagnosis";
  }
  treatment.status = next;
  recordEvent(db, `Treatment ${next.toLowerCase()}`, `${item.accession} · ${treatment.title}`);
}

export function saveLoan(db: Workspace, value: Loan): void {
  const item = object(db, value.objectId);
  text(value.institution, "Borrowing institution", 200);
  text(value.contact, "Fictional contact name", 150);
  text(value.purpose, "Purpose");
  text(value.packing, "Packing plan");
  date(value.start, "Return start");
  date(value.end, "Return end");
  ensure(value.end >= value.start, "The return date must follow the departure date.");
  finite(value.insurance, 0, 1000000000, "Insurance valuation");
  location(db, value.returnLocationId);
  const existing = db.loans.find((row) => row.id === value.id);
  ensure(!existing || existing.status === "Draft", "Only draft returns can be edited.");
  ensure(value.status === "Draft", "Save a draft before approving a return.");
  ensure(
    !db.loans.some(
      (row) =>
        row.id !== value.id &&
        row.objectId === item.id &&
        row.status !== "Cancelled" &&
        row.status !== "Returned" &&
        value.start <= row.end &&
        value.end >= row.start,
    ),
    "This item already has an overlapping return.",
  );
  if (existing) Object.assign(existing, value);
  else db.loans.push(value);
  recordEvent(
    db,
    existing ? "Return draft updated" : "Return drafted",
    `${item.accession} · ${value.institution}`,
  );
}

export function advanceLoan(db: Workspace, loanId: string): void {
  const loan = db.loans.find((row) => row.id === loanId);
  ensure(loan, "Return not found.");
  const item = object(db, loan.objectId);
  if (loan.status === "Draft") {
    ensure(loan.insurance >= item.value, "Insurance must cover the item’s recorded valuation.");
    ensure(
      item.condition !== "Critical" && item.condition !== "At risk",
      "A condition review is needed before approving this return.",
    );
    loan.status = "Approved";
  } else if (loan.status === "Approved") {
    ensure(
      item.status !== "With customer" && item.status !== "Under repair",
      "This item is unavailable for dispatch.",
    );
    ensure(conditionWeight(item.condition) < 2, "Resolve the condition risk before dispatch.");
    ensure(
      !db.treatments.some((row) => row.objectId === item.id && row.status !== "Complete"),
      "Complete the open repair plan before dispatch.",
    );
    ensure(
      loan.start <= localDate(),
      "This return cannot be dispatched before its departure date.",
    );
    const latest = db.checks
      .filter((row) => row.objectId === item.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    ensure(
      latest && latest.nextCheck >= localDate(),
      "Record a current condition check before dispatch.",
    );
    loan.returnLocationId = item.locationId;
    item.status = "With customer";
    loan.status = "Dispatched";
  } else if (loan.status === "Dispatched") {
    const room = location(db, loan.returnLocationId);
    ensure(
      db.objects.filter((row) => row.locationId === room.id && row.status !== "With customer")
        .length < room.capacity,
      "The return location is at capacity.",
    );
    item.locationId = room.id;
    item.status = "Awaiting diagnosis";
    loan.status = "Returned";
  } else {
    throw new RuleError("This return has no remaining workflow steps.");
  }
  recordEvent(db, `Loan ${loan.status.toLowerCase()}`, `${item.accession} · ${loan.institution}`);
}

export function cancelLoan(db: Workspace, loanId: string): void {
  const loan = db.loans.find((row) => row.id === loanId);
  ensure(
    loan && (loan.status === "Draft" || loan.status === "Approved"),
    "Only a draft or approved return can be cancelled.",
  );
  loan.status = "Cancelled";
  recordEvent(db, "Return cancelled", `${loan.id} · ${loan.institution}`);
}

export function saveReading(db: Workspace, value: Reading): void {
  location(db, value.locationId);
  date(value.date, "Reading date");
  ensure(value.date <= localDate(), "Reading dates cannot be in the future.");
  ensure(/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time), "Enter a valid reading time.");
  finite(value.temperature, -40, 80, "Temperature");
  finite(value.humidity, 0, 100, "Relative humidity");
  ensure(
    !db.readings.some(
      (row) =>
        row.locationId === value.locationId && row.date === value.date && row.time === value.time,
    ),
    "A reading already exists for this location at that time.",
  );
  db.readings.push(value);
  recordEvent(
    db,
    "Environmental reading recorded",
    `${location(db, value.locationId).name} · ${value.temperature} °C · ${value.humidity}% RH`,
  );
}

export function readingAlerts(db: Workspace, value: Reading): string[] {
  const room = location(db, value.locationId);
  const alerts: string[] = [];
  if (value.temperature < room.minTemperature) alerts.push("Temperature below target");
  if (value.temperature > room.maxTemperature) alerts.push("Temperature above target");
  if (value.humidity < room.minHumidity) alerts.push("Humidity below target");
  if (value.humidity > room.maxHumidity) alerts.push("Humidity above target");
  return alerts;
}

export function latestReadings(db: Workspace): Reading[] {
  return db.locations.flatMap((room) => {
    const latest = db.readings
      .filter((row) => row.locationId === room.id)
      .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`))[0];
    return latest ? [latest] : [];
  });
}

export function saveTask(db: Workspace, value: Task): void {
  object(db, value.objectId);
  member(db, value.assigneeId);
  text(value.title, "Task title", 200);
  date(value.due, "Due date");
  ensure(taskStatuses.includes(value.status), "Select a valid task status.");
  ensure(["Low", "Normal", "High"].includes(value.priority), "Select a valid priority.");
  const existing = db.tasks.find((row) => row.id === value.id);
  if (existing) Object.assign(existing, value);
  else db.tasks.push(value);
  recordEvent(db, existing ? "Task updated" : "Task created", value.title);
}

export function saveMember(db: Workspace, value: Member): void {
  text(value.name, "Fictional team member name", 150);
  text(value.role, "Role", 150);
  text(value.specialty, "Specialty", 150);
  const existing = db.members.find((row) => row.id === value.id);
  if (!value.active) {
    const operationsAssignment = db.operations?.records.some((record) => {
      const definition = resources.find((resource) => resource.id === record.resourceId);
      const completed = definition?.states.find((state) => state.id === record.state)?.terminal;
      return (
        !record.archived &&
        !completed &&
        definition?.fields.some(
          (field) => field.kind === "member" && record.values[field.name] === value.id,
        )
      );
    });
    ensure(
      !operationsAssignment,
      "Reassign unfinished operations records before deactivating this member.",
    );
    const openTasks = db.tasks.some(
      (row) => row.assigneeId === value.id && row.status !== "Complete",
    );
    const openRepairs = db.treatments.some(
      (row) => row.assigneeId === value.id && row.status !== "Complete",
    );
    ensure(
      !openTasks && !openRepairs,
      "Reassign unfinished tasks and repairs before deactivating this member.",
    );
    ensure(
      db.members.some((row) => row.id !== value.id && row.active),
      "At least one team member must remain active.",
    );
  }
  if (existing) Object.assign(existing, value);
  else db.members.push(value);
  recordEvent(db, existing ? "Team member updated" : "Team member added", value.name);
}

export function saveLocation(db: Workspace, value: Location): void {
  text(value.name, "Location name", 150);
  finite(value.capacity, 1, 100000, "Capacity");
  ensure(Number.isInteger(value.capacity), "Capacity must be a whole number.");
  ensure(["Counter", "Storage", "Workshop"].includes(value.kind), "Select a valid location type.");
  finite(value.minTemperature, -40, 80, "Minimum temperature");
  finite(value.maxTemperature, -40, 80, "Maximum temperature");
  finite(value.minHumidity, 0, 100, "Minimum humidity");
  finite(value.maxHumidity, 0, 100, "Maximum humidity");
  ensure(
    value.maxTemperature > value.minTemperature,
    "Maximum temperature must exceed minimum temperature.",
  );
  ensure(value.maxHumidity > value.minHumidity, "Maximum humidity must exceed minimum humidity.");
  ensure(
    db.objects.filter((row) => row.locationId === value.id && row.status !== "With customer")
      .length <= value.capacity,
    "Capacity cannot be less than current occupancy.",
  );
  const existing = db.locations.find((row) => row.id === value.id);
  if (existing) Object.assign(existing, value);
  else db.locations.push(value);
  recordEvent(db, existing ? "Location updated" : "Location added", value.name);
}

export function dueChecks(db: Workspace): EquipmentItem[] {
  return db.objects.filter((item) => {
    const latest = db.checks
      .filter((check) => check.objectId === item.id)
      .sort(
        (a, b) => b.date.localeCompare(a.date) || db.checks.indexOf(b) - db.checks.indexOf(a),
      )[0];
    return !latest || latest.nextCheck <= localDate();
  });
}

export function overview(db: Workspace) {
  return {
    objects: db.objects.length,
    atRisk: db.objects.filter((row) => conditionWeight(row.condition) >= 2).length,
    treatments: db.treatments.filter((row) => row.status !== "Complete").length,
    loans: db.loans.filter((row) => row.status === "Dispatched").length,
    alerts: latestReadings(db).reduce(
      (sum, row) => sum + (readingAlerts(db, row).length > 0 ? 1 : 0),
      0,
    ),
    overdueTasks: db.tasks.filter((row) => row.due < localDate() && row.status !== "Complete")
      .length,
    dueChecks: dueChecks(db).length,
    totalValue: db.objects.reduce((sum, row) => sum + row.value, 0),
    treatmentHours: db.treatments.reduce((sum, row) => sum + row.hours, 0),
    treatmentBudget: db.treatments.reduce((sum, row) => sum + row.budget, 0),
  };
}

export function validateWorkspace(value: unknown): asserts value is Workspace {
  ensure(
    value && typeof value === "object" && !Array.isArray(value),
    "A workspace item is required.",
  );
  const db = value as Workspace;
  ensure(db.version === 1, "Unsupported workspace version.");
  const shapes = {
    objects: {
      id: "string",
      accession: "string",
      title: "string",
      maker: "string",
      period: "string",
      material: "string",
      locationId: "string",
      condition: "string",
      status: "string",
      description: "string",
      significance: "string",
      acquired: "string",
      value: "number",
      width: "number",
      height: "number",
      depth: "number",
      handling: "string",
      color: "string",
    },
    locations: {
      id: "string",
      name: "string",
      kind: "string",
      capacity: "number",
      minTemperature: "number",
      maxTemperature: "number",
      minHumidity: "number",
      maxHumidity: "number",
    },
    checks: {
      id: "string",
      objectId: "string",
      authorId: "string",
      date: "string",
      condition: "string",
      surface: "string",
      structure: "string",
      action: "string",
      nextCheck: "string",
    },
    treatments: {
      id: "string",
      objectId: "string",
      assigneeId: "string",
      title: "string",
      status: "string",
      priority: "string",
      start: "string",
      due: "string",
      diagnosis: "string",
      approach: "string",
      materials: "string",
      outcome: "string",
      hours: "number",
      budget: "number",
      previousLocationId: "string",
      previousStatus: "string",
    },
    loans: {
      id: "string",
      objectId: "string",
      institution: "string",
      contact: "string",
      start: "string",
      end: "string",
      status: "string",
      purpose: "string",
      packing: "string",
      insurance: "number",
      returnLocationId: "string",
    },
    readings: {
      id: "string",
      locationId: "string",
      date: "string",
      time: "string",
      temperature: "number",
      humidity: "number",
      note: "string",
    },
    tasks: {
      id: "string",
      title: "string",
      objectId: "string",
      assigneeId: "string",
      due: "string",
      status: "string",
      priority: "string",
      notes: "string",
    },
    members: {
      id: "string",
      name: "string",
      role: "string",
      specialty: "string",
      active: "boolean",
    },
    events: { id: "string", at: "string", action: "string", detail: "string" },
  } as const;
  for (const [key, shape] of Object.entries(shapes)) {
    const rows = (db as unknown as Record<string, unknown>)[key];
    ensure(
      Array.isArray(rows) && rows.length <= 20000,
      `Invalid ${key} list or record limit exceeded.`,
    );
    const ids = new Set<string>();
    for (const row of rows) {
      ensure(row && typeof row === "object" && !Array.isArray(row), `Invalid ${key} record.`);
      const record = row as Record<string, unknown>;
      for (const [field, expected] of Object.entries(shape)) {
        const actual = record[field];
        ensure(typeof actual === expected, `Invalid ${key}.${field}.`);
        if (typeof actual === "number")
          ensure(Number.isFinite(actual), `Invalid numeric value in ${key}.${field}.`);
        if (typeof actual === "string")
          ensure(actual.length <= 10000, `Text limit exceeded in ${key}.${field}.`);
      }
      const recordId = record.id as string;
      ensure(recordId.length > 0 && !ids.has(recordId), `Duplicate or empty ID in ${key}.`);
      ids.add(recordId);
    }
  }
  ensure(db.settings && typeof db.settings === "object", "Settings are required.");
  text(db.settings.workshop, "Workshop name", 150);
  ensure(["USD", "GBP", "EUR"].includes(db.settings.currency), "Invalid currency.");
  finite(db.settings.checkInterval, 1, 3650, "Check interval");
  ensure(Number.isInteger(db.settings.checkInterval), "Check interval must be a whole number.");
  ensure(typeof db.settings.weekStartsMonday === "boolean", "Invalid week preference.");
  ensure(
    db.members.some((row) => row.active),
    "At least one active team member is required.",
  );
  const has = (rows: { id: string }[], itemId: string) => rows.some((row) => row.id === itemId);
  const accessions = new Set<string>();
  for (const item of db.objects) {
    text(item.title, "Item title", 150);
    text(item.accession, "Serial number", 80);
    ensure(!accessions.has(item.accession.toLowerCase()), "Duplicate serial number.");
    accessions.add(item.accession.toLowerCase());
    ensure(materials.includes(item.material), "Invalid material.");
    ensure(conditions.includes(item.condition), "Invalid condition.");
    ensure(
      ["Ready for pickup", "Awaiting diagnosis", "Under repair", "With customer"].includes(
        item.status,
      ),
      "Invalid equipment status.",
    );
    ensure(has(db.locations, item.locationId), "Item references a missing location.");
    ensure(/^#[0-9a-fA-F]{6}$/.test(item.color), "Invalid item color.");
    date(item.acquired, "Intake date");
    finite(item.value, 0, 1000000000, "Valuation");
    for (const dimension of [item.width, item.height, item.depth])
      finite(dimension, 0, 100000, "Dimension");
  }
  for (const room of db.locations) {
    ensure(["Counter", "Storage", "Workshop"].includes(room.kind), "Invalid location kind.");
    finite(room.capacity, 1, 100000, "Capacity");
    ensure(Number.isInteger(room.capacity), "Invalid capacity.");
    ensure(
      db.objects.filter((row) => row.locationId === room.id && row.status !== "With customer")
        .length <= room.capacity,
      "Location capacity exceeded.",
    );
    finite(room.minTemperature, -40, 80, "Minimum temperature");
    finite(room.maxTemperature, -40, 80, "Maximum temperature");
    finite(room.minHumidity, 0, 100, "Minimum humidity");
    finite(room.maxHumidity, 0, 100, "Maximum humidity");
    ensure(
      room.minTemperature < room.maxTemperature && room.minHumidity < room.maxHumidity,
      "Invalid environmental target range.",
    );
  }
  for (const row of [...db.checks, ...db.treatments, ...db.loans, ...db.tasks])
    ensure(has(db.objects, row.objectId), "Record references a missing item.");
  for (const row of db.checks) {
    ensure(has(db.members, row.authorId), "Inspection author does not exist.");
    ensure(conditions.includes(row.condition), "Invalid inspection condition.");
    date(row.date, "Inspection date");
    date(row.nextCheck, "Next inspection");
    ensure(row.nextCheck >= row.date && row.date <= localDate(), "Invalid inspection dates.");
  }
  for (const row of [...db.treatments, ...db.tasks]) {
    ensure(has(db.members, row.assigneeId), "Assignee does not exist.");
    ensure(taskStatuses.includes(row.status), "Invalid workflow status.");
    ensure(["Low", "Normal", "High"].includes(row.priority), "Invalid priority.");
    date(row.due, "Due date");
  }
  for (const row of db.treatments) {
    date(row.start, "Repair start");
    ensure(row.due >= row.start, "Invalid repair dates.");
    finite(row.hours, 0, 100000, "Repair hours");
    finite(row.budget, 0, 10000000, "Repair budget");
    ensure(has(db.locations, row.previousLocationId), "Repair return location does not exist.");
    ensure(
      ["Ready for pickup", "Awaiting diagnosis", "Under repair", "With customer"].includes(
        row.previousStatus,
      ),
      "Invalid repair return status.",
    );
    if (row.status === "Complete") text(row.outcome, "Completed repair outcome");
    if (row.status === "Active" || row.status === "Review")
      ensure(
        object(db, row.objectId).status === "Under repair",
        "Active repair and item status disagree.",
      );
  }
  for (const item of db.objects) {
    const openRepairs = db.treatments.filter(
      (row) => row.objectId === item.id && row.status !== "Complete",
    );
    ensure(openRepairs.length <= 1, "An item has multiple open repair plans.");
    if (item.status === "Under repair")
      ensure(
        openRepairs.some((row) => row.status === "Active" || row.status === "Review"),
        "Item in repair has no active repair record.",
      );
    const dispatched = db.loans.filter(
      (row) => row.objectId === item.id && row.status === "Dispatched",
    );
    ensure(dispatched.length <= 1, "An item has multiple dispatched returns.");
    ensure(
      (item.status === "With customer") === (dispatched.length === 1),
      "Return and item status disagree.",
    );
  }
  for (const row of db.loans) {
    ensure(
      ["Draft", "Approved", "Dispatched", "Returned", "Cancelled"].includes(row.status),
      "Invalid return status.",
    );
    ensure(has(db.locations, row.returnLocationId), "Return return location does not exist.");
    date(row.start, "Return start");
    date(row.end, "Return end");
    ensure(row.end >= row.start, "Invalid return dates.");
    finite(row.insurance, 0, 1000000000, "Insurance valuation");
    if (row.status === "Dispatched")
      ensure(
        object(db, row.objectId).status === "With customer",
        "Dispatched return has an inconsistent item status.",
      );
    const overlaps = db.loans.some(
      (other) =>
        other.id !== row.id &&
        other.objectId === row.objectId &&
        !["Cancelled", "Returned"].includes(other.status) &&
        !["Cancelled", "Returned"].includes(row.status) &&
        row.start <= other.end &&
        row.end >= other.start,
    );
    ensure(!overlaps, "Overlapping returns found.");
  }
  const readingKeys = new Set<string>();
  for (const row of db.readings) {
    ensure(has(db.locations, row.locationId), "Reading location does not exist.");
    date(row.date, "Reading date");
    ensure(row.date <= localDate(), "Reading date is in the future.");
    ensure(/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time), "Invalid reading time.");
    finite(row.temperature, -40, 80, "Temperature");
    finite(row.humidity, 0, 100, "Humidity");
    const key = `${row.locationId}:${row.date}:${row.time}`;
    ensure(!readingKeys.has(key), "Duplicate environmental reading.");
    readingKeys.add(key);
  }
  validateJobs(db);
  if (db.operations !== undefined) assertOperations(db.operations, { workspace: db, resources });
}
