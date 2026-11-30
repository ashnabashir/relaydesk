import { localDate } from "./model.ts";
import type { Workspace } from "./model.ts";
export const jobStages = [
  "Intake",
  "Diagnosis",
  "Awaiting approval",
  "Approved",
  "Repairing",
  "Quality check",
  "Ready",
  "Returned",
  "Cancelled",
] as const;
export type JobStage = (typeof jobStages)[number];
export interface PartLine {
  id: string;
  description: string;
  quantity: number;
  unitCost: number;
  received: boolean;
}
export interface RepairJob {
  id: string;
  equipmentId: string;
  customerAlias: string;
  technicianId: string;
  received: string;
  due: string;
  symptom: string;
  diagnosis: string;
  laborMinutes: number;
  hourlyRate: number;
  taxPercent: number;
  approvalLimit: number;
  approvedTotal: number | null;
  parts: PartLine[];
  safetyPassed: boolean;
  functionPassed: boolean;
  accessoriesChecked: boolean;
  qualityNote: string;
  returnNote: string;
  stage: JobStage;
  history: { at: string; from: JobStage; to: JobStage; note: string }[];
}
export interface Estimate {
  labor: number;
  parts: number;
  subtotal: number;
  tax: number;
  total: number;
}
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function estimate(job: RepairJob): Estimate {
  const labor = round((job.laborMinutes / 60) * job.hourlyRate);
  const parts = round(
    job.parts.reduce((sum, part) => sum + round(part.quantity * part.unitCost), 0),
  );
  const subtotal = round(labor + parts);
  const tax = round((subtotal * job.taxPercent) / 100);
  return { labor, parts, subtotal, tax, total: round(subtotal + tax) };
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function bounded(n: number, max: number, name: string) {
  check(
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max,
    `${name} must be between 0 and ${max}.`,
  );
}
function required(s: string, max: number, name: string) {
  check(
    typeof s === "string" && s.trim().length > 0 && s.length <= max,
    `${name} is required (maximum ${max} characters).`,
  );
}
function optional(s: string, max: number, name: string) {
  check(typeof s === "string" && s.length <= max, `${name} exceeds ${max} characters.`);
}
function validDate(s: string) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T12:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === s;
}
export function validateJob(job: RepairJob, db: Workspace) {
  check(job && typeof job === "object", "Repair job must be an object.");
  required(job.id, 80, "Job ID");
  check(
    db.objects.some((o) => o.id === job.equipmentId),
    "Choose existing equipment.",
  );
  check(
    db.members.some((m) => m.id === job.technicianId),
    "Choose an existing technician.",
  );
  required(job.customerAlias, 100, "Fictional customer alias");
  check(!/@/.test(job.customerAlias), "Use a fictional alias rather than an email address.");
  required(job.symptom, 2000, "Reported symptom");
  check(validDate(job.received) && validDate(job.due), "Use valid received and due dates.");
  check(job.due >= job.received, "Due date cannot precede intake.");
  bounded(job.laborMinutes, 60000, "Labor minutes");
  check(Number.isInteger(job.laborMinutes), "Labor minutes must be a whole number.");
  bounded(job.hourlyRate, 10000, "Hourly rate");
  bounded(job.taxPercent, 100, "Tax percentage");
  bounded(job.approvalLimit, 10000000, "Approval limit");
  if (job.approvedTotal !== null) bounded(job.approvedTotal, 10000000, "Approved total");
  optional(job.diagnosis, 4000, "Diagnosis");
  optional(job.qualityNote, 2000, "Quality note");
  optional(job.returnNote, 2000, "Return note");
  check(jobStages.includes(job.stage), "Unknown repair stage.");
  check(
    Array.isArray(job.parts) && job.parts.length <= 100,
    "A job supports at most 100 part lines.",
  );
  const partIds = new Set<string>();
  for (const part of job.parts) {
    check(part && typeof part === "object", "Part line must be an object.");
    required(part.id, 80, "Part ID");
    check(!partIds.has(part.id), "Part IDs must be unique.");
    partIds.add(part.id);
    required(part.description, 200, "Part description");
    bounded(part.quantity, 10000, "Quantity");
    check(
      part.quantity > 0 && Number.isInteger(part.quantity),
      "Part quantity must be a positive integer.",
    );
    bounded(part.unitCost, 100000, "Unit cost");
    check(typeof part.received === "boolean", "Part receipt must be a boolean.");
  }
  for (const key of ["safetyPassed", "functionPassed", "accessoriesChecked"] as const)
    check(typeof job[key] === "boolean", "Quality checklist must contain booleans.");
  check(Array.isArray(job.history) && job.history.length <= 500, "Invalid job history.");
  let previous: JobStage = "Intake";
  for (const entry of job.history) {
    check(entry && typeof entry === "object", "Invalid history entry.");
    check(jobStages.includes(entry.from) && jobStages.includes(entry.to), "Invalid history stage.");
    check(entry.from === previous, "Job history is not continuous.");
    check(
      typeof entry.at === "string" && Number.isFinite(Date.parse(entry.at)),
      "Invalid history timestamp.",
    );
    required(entry.note, 2000, "Transition note");
    check(allowedNext(entry.from).includes(entry.to), "Invalid historical transition.");
    previous = entry.to;
  }
  check(previous === job.stage, "Current stage does not match job history.");
  if (["Approved", "Repairing", "Quality check", "Ready", "Returned"].includes(job.stage)) {
    check(
      job.approvedTotal !== null && estimate(job).total <= job.approvedTotal,
      "Estimate exceeds the recorded approval. Request approval again.",
    );
    check(
      estimate(job).total <= job.approvalLimit,
      "Estimate exceeds the customer approval limit.",
    );
  }
  if (["Ready", "Returned"].includes(job.stage)) {
    check(
      job.safetyPassed && job.functionPassed && job.accessoriesChecked,
      "Complete every quality check before release.",
    );
    required(job.qualityNote, 2000, "Quality evidence");
  }
  if (job.stage === "Returned") required(job.returnNote, 2000, "Return handover evidence");
}
export function validateJobs(db: Workspace) {
  if (db.repairJobs === undefined) return;
  check(
    Array.isArray(db.repairJobs) && db.repairJobs.length <= 10000,
    "Invalid repair job collection.",
  );
  const ids = new Set<string>();
  const activeEquipment = new Set<string>();
  for (const job of db.repairJobs) {
    validateJob(job, db);
    check(!ids.has(job.id), "Repair job IDs must be unique.");
    ids.add(job.id);
    if (!["Returned", "Cancelled"].includes(job.stage)) {
      check(!activeEquipment.has(job.equipmentId), "Equipment has duplicate active repair jobs.");
      activeEquipment.add(job.equipmentId);
    }
  }
}
export function allowedNext(stage: JobStage): JobStage[] {
  const map: Record<JobStage, JobStage[]> = {
    Intake: ["Diagnosis", "Cancelled"],
    Diagnosis: ["Awaiting approval", "Cancelled"],
    "Awaiting approval": ["Approved", "Diagnosis", "Cancelled"],
    Approved: ["Repairing", "Awaiting approval", "Cancelled"],
    Repairing: ["Quality check", "Awaiting approval", "Cancelled"],
    "Quality check": ["Ready", "Repairing", "Awaiting approval"],
    Ready: ["Returned", "Quality check"],
    Returned: [],
    Cancelled: [],
  };
  return map[stage];
}
export function transitionJob(
  job: RepairJob,
  next: JobStage,
  note: string,
  db: Workspace,
): RepairJob {
  validateJob(job, db);
  check(allowedNext(job.stage).includes(next), "This transition is not allowed.");
  required(note, 2000, "Transition note");
  check(
    db.members.some((m) => m.id === job.technicianId && m.active),
    "Assign an active technician before moving the job.",
  );
  const result = structuredClone(job);
  if (next === "Awaiting approval") {
    required(result.diagnosis, 4000, "Diagnosis");
    result.approvedTotal = null;
  }
  if (next === "Approved") {
    check(
      estimate(result).total <= result.approvalLimit,
      "Estimate exceeds the customer approval limit.",
    );
    result.approvedTotal = estimate(result).total;
  }
  if (next === "Repairing")
    check(
      result.parts.every((p) => p.received),
      "Receive all required parts before starting repair.",
    );
  result.history.push({
    at: new Date().toISOString(),
    from: result.stage,
    to: next,
    note: note.trim(),
  });
  result.stage = next;
  validateJob(result, db);
  return result;
}
export function saveJob(db: Workspace, candidate: RepairJob): RepairJob[] {
  validateJob(candidate, db);
  const jobs = db.repairJobs ?? [];
  const existing = jobs.find((j) => j.id === candidate.id);
  check(
    !jobs.some(
      (j) =>
        j.id !== candidate.id &&
        j.equipmentId === candidate.equipmentId &&
        !["Returned", "Cancelled"].includes(j.stage) &&
        !["Returned", "Cancelled"].includes(candidate.stage),
    ),
    "This equipment already has an active repair job.",
  );
  if (existing) {
    if (existing.stage !== "Intake")
      check(
        existing.equipmentId === candidate.equipmentId,
        "Equipment cannot change after diagnosis begins.",
      );
    check(existing.stage === candidate.stage, "Use workflow actions to change a stage.");
    check(
      JSON.stringify(existing.history) === JSON.stringify(candidate.history),
      "History cannot be edited.",
    );
    check(!["Returned", "Cancelled"].includes(existing.stage), "Concluded jobs are read only.");
    if (existing.approvedTotal !== null) {
      check(
        candidate.approvedTotal === existing.approvedTotal,
        "Recorded approval cannot be edited.",
      );
      check(
        JSON.stringify(existing.parts) === JSON.stringify(candidate.parts) &&
          existing.laborMinutes === candidate.laborMinutes &&
          existing.hourlyRate === candidate.hourlyRate &&
          existing.taxPercent === candidate.taxPercent,
        "Return the job to Awaiting approval before changing the estimate or parts.",
      );
    }
  } else {
    check(
      candidate.stage === "Intake" &&
        candidate.history.length === 0 &&
        candidate.approvedTotal === null,
      "New jobs must start at intake.",
    );
  }
  return existing
    ? jobs.map((j) => (j.id === candidate.id ? structuredClone(candidate) : j))
    : [...jobs, structuredClone(candidate)];
}
export function newJob(db: Workspace): RepairJob {
  const day = localDate();
  return {
    id: `JOB-${crypto.randomUUID().slice(0, 8)}`,
    equipmentId:
      db.objects.find(
        (o) =>
          !(db.repairJobs ?? []).some(
            (j) => j.equipmentId === o.id && !["Returned", "Cancelled"].includes(j.stage),
          ),
      )?.id ?? "",
    customerAlias: "Demo customer",
    technicianId: db.members.find((m) => m.active)?.id ?? "",
    received: day,
    due: day,
    symptom: "",
    diagnosis: "",
    laborMinutes: 60,
    hourlyRate: 60,
    taxPercent: 0,
    approvalLimit: 250,
    approvedTotal: null,
    parts: [],
    safetyPassed: false,
    functionPassed: false,
    accessoriesChecked: false,
    qualityNote: "",
    returnNote: "",
    stage: "Intake",
    history: [],
  };
}
