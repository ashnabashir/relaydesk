import { test } from "node:test";
import assert from "node:assert/strict";
import { demoWorkspace } from "./fixtures.ts";
import { estimate, newJob, saveJob, transitionJob, validateJobs } from "./repair.ts";
import type { JobStage, RepairJob } from "./repair.ts";
import { transact, validateWorkspace } from "./engine.ts";
function setup() {
  const db = demoWorkspace();
  db.repairJobs = [];
  const job = {
    ...newJob(db),
    symptom: "Demo trigger fault",
    diagnosis: "Worn switch",
    approvalLimit: 500,
  };
  return { db, job };
}
function advanceTo(target: JobStage) {
  const { db, job: initial } = setup();
  let job: RepairJob = initial;
  for (const next of [
    "Diagnosis",
    "Awaiting approval",
    "Approved",
    "Repairing",
    "Quality check",
    "Ready",
    "Returned",
  ] as JobStage[]) {
    if (job.stage === target) break;
    if (next === "Ready")
      job = {
        ...job,
        safetyPassed: true,
        functionPassed: true,
        accessoriesChecked: true,
        qualityNote: "Demonstration evidence",
      };
    if (next === "Returned") job = { ...job, returnNote: "Demo accessory handoff completed" };
    job = transitionJob(job, next, "Demo decision evidence", db);
  }
  return { db, job };
}
test("repair: seeded jobs validate with complete histories", () =>
  validateWorkspace(demoWorkspace()));
test("repair: estimates round line totals and tax to cents", () => {
  const { job } = setup();
  job.laborMinutes = 45;
  job.hourlyRate = 75;
  job.taxPercent = 8.25;
  job.parts = [
    {
      id: "p",
      description: "Switch",
      quantity: 3,
      unitCost: 1.13,
      received: true,
    },
  ];
  assert.deepEqual(estimate(job), {
    labor: 56.25,
    parts: 3.39,
    subtotal: 59.64,
    tax: 4.92,
    total: 64.56,
  });
});
test("repair: new jobs cannot bypass intake", () => {
  const { db, job } = advanceTo("Approved");
  assert.throws(() => saveJob(db, job), /start at intake/);
});
test("repair: complete lifecycle preserves ordered stage evidence", () => {
  const { db, job } = advanceTo("Returned");
  db.repairJobs = [job];
  validateJobs(db);
  assert.equal(job.history.length, 7);
  assert.equal(job.stage, "Returned");
  assert.throws(() => saveJob(db, job), /read only/);
});
test("repair: diagnosis is required before approval request", () => {
  const { db, job } = setup();
  job.diagnosis = "";
  const next = transitionJob(job, "Diagnosis", "review", db);
  assert.throws(
    () => transitionJob(next, "Awaiting approval", "review", db),
    /Diagnosis is required/,
  );
});
test("repair: approval limit blocks an expensive estimate atomically", () => {
  const { db, job } = advanceTo("Awaiting approval");
  job.approvalLimit = 1;
  const before = structuredClone(job);
  assert.throws(() => transitionJob(job, "Approved", "review", db), /approval limit/);
  assert.deepEqual(job, before);
});
test("repair: missing parts block repair start", () => {
  const { db, job } = setup();
  job.parts = [
    {
      id: "p",
      description: "Switch",
      quantity: 1,
      unitCost: 20,
      received: false,
    },
  ];
  let next = transitionJob(job, "Diagnosis", "review", db);
  next = transitionJob(next, "Awaiting approval", "review", db);
  next = transitionJob(next, "Approved", "review", db);
  assert.throws(() => transitionJob(next, "Repairing", "review", db), /Receive all/);
});
test("repair: quality checklist and evidence block early release", () => {
  const { db, job } = advanceTo("Quality check");
  assert.throws(() => transitionJob(job, "Ready", "review", db), /quality check/);
  job.safetyPassed = job.functionPassed = job.accessoriesChecked = true;
  assert.throws(() => transitionJob(job, "Ready", "review", db), /Quality evidence/);
});
test("repair: return requires handover evidence", () => {
  const { db, job } = advanceTo("Ready");
  assert.throws(() => transitionJob(job, "Returned", "review", db), /handover evidence/);
});
test("repair: changing approved estimate requires reapproval", () => {
  const { db, job } = advanceTo("Approved");
  db.repairJobs = [job];
  assert.throws(() => saveJob(db, { ...job, laborMinutes: 61 }), /exceeds the recorded approval/);
  assert.throws(() => saveJob(db, { ...job, laborMinutes: 59 }), /Return the job/);
  const next = transitionJob(job, "Awaiting approval", "Revised scope", db);
  assert.equal(next.approvedTotal, null);
  db.repairJobs = [next];
  assert.equal(saveJob(db, { ...next, laborMinutes: 59 })[0].laborMinutes, 59);
});
test("repair: workflow cannot skip stages or change history through edit", () => {
  const { db, job } = setup();
  assert.throws(() => transitionJob(job, "Ready", "review", db), /not allowed/);
  db.repairJobs = [job];
  assert.throws(() => saveJob(db, { ...job, stage: "Diagnosis" }), /history/);
});
test("repair: duplicate active equipment jobs are rejected", () => {
  const { db, job } = setup();
  db.repairJobs = saveJob(db, job);
  assert.throws(() => saveJob(db, { ...job, id: "another" }), /already has an active/);
});
test("repair: numeric and date validation reject malformed imports", () => {
  const { db, job } = setup();
  for (const patch of [
    { laborMinutes: NaN },
    { hourlyRate: -1 },
    { taxPercent: 101 },
    { due: "2026-02-30" },
    { parts: [null] },
  ])
    assert.throws(() => saveJob(db, { ...job, ...patch } as RepairJob));
});
test("repair: backup rejects fabricated history and unknown equipment", () => {
  const { db, job } = advanceTo("Approved");
  db.repairJobs = [job];
  const broken = structuredClone(db);
  broken.repairJobs![0].history[0].from = "Ready";
  assert.throws(() => validateWorkspace(broken), /continuous/);
  db.repairJobs[0].equipmentId = "missing";
  assert.throws(() => validateWorkspace(db), /existing equipment/);
});
test("repair: failed workspace transaction preserves all original data", () => {
  const db = demoWorkspace();
  const before = structuredClone(db);
  assert.throws(() =>
    transact(db, (d) => {
      d.repairJobs![0].due = "invalid";
    }),
  );
  assert.deepEqual(db, before);
});
test("repair: inactive technician blocks stage changes", () => {
  const { db, job } = setup();
  db.members.find((m) => m.id === job.technicianId)!.active = false;
  assert.throws(() => transitionJob(job, "Diagnosis", "review", db), /active technician/);
});
test("repair: cancelled jobs cannot resume", () => {
  const { db, job } = setup();
  const cancelled = transitionJob(job, "Cancelled", "Demo cancellation", db);
  assert.throws(() => transitionJob(cancelled, "Diagnosis", "review", db), /not allowed/);
});
