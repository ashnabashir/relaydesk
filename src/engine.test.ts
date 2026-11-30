import test from "node:test";
import assert from "node:assert/strict";
import { demoWorkspace } from "./fixtures.ts";
import { id, localDate, shiftDate } from "./model.ts";
import {
  advanceLoan,
  advanceTreatment,
  cancelLoan,
  dueChecks,
  isDate,
  latestReadings,
  moveObject,
  overview,
  readingAlerts,
  saveCheck,
  saveLoan,
  saveLocation,
  saveMember,
  saveObject,
  saveReading,
  saveTask,
  saveTreatment,
  transact,
  validateWorkspace,
} from "./engine.ts";

test("the demonstration workspace satisfies all relational invariants", () => {
  assert.doesNotThrow(() => validateWorkspace(demoWorkspace()));
});
test("calendar validation rejects rollover dates and invalid formats", () => {
  assert.equal(isDate("2026-02-30"), false);
  assert.equal(isDate("2026-13-01"), false);
  assert.equal(isDate("2028-02-29"), true);
  assert.equal(isDate("2026-2-01"), false);
});
test("a rejected transaction leaves the original workspace unchanged", () => {
  const db = demoWorkspace();
  const before = JSON.stringify(db);
  assert.throws(() =>
    transact(db, (draft) => {
      draft.objects[0].locationId = "missing";
    }),
  );
  assert.equal(JSON.stringify(db), before);
});
test("a successful transaction returns a new immutable snapshot", () => {
  const db = demoWorkspace();
  const next = transact(db, (draft) =>
    saveTask(draft, { ...draft.tasks[0], title: "Fictional amended task" }),
  );
  assert.notEqual(next, db);
  assert.notEqual(next.tasks[0].title, db.tasks[0].title);
  assert.equal(next.events[0].action, "Task updated");
});
test("duplicate serial numbers are rejected regardless of case", () => {
  const db = demoWorkspace();
  assert.throws(
    () =>
      saveObject(db, {
        ...db.objects[0],
        id: id("OBJ"),
        accession: db.objects[0].accession.toLowerCase(),
      }),
    /unique/,
  );
});
test("new items cannot bypass return or repair workflows", () => {
  const db = demoWorkspace();
  assert.throws(
    () =>
      saveObject(db, {
        ...db.objects[0],
        id: id("OBJ"),
        accession: "AL.NEW",
        status: "With customer",
      }),
    /storage or on display/,
  );
});
test("item edits cannot silently change location", () => {
  const db = demoWorkspace();
  assert.throws(() => saveObject(db, { ...db.objects[0], locationId: "LOC-02" }), /movement/);
});
test("movement updates both location and status and records the reason", () => {
  const next = transact(demoWorkspace(), (db) =>
    moveObject(db, "OBJ-01", "LOC-02", "Awaiting diagnosis", "Fictional display rotation"),
  );
  assert.equal(next.objects[0].locationId, "LOC-02");
  assert.equal(next.objects[0].status, "Awaiting diagnosis");
  assert.match(next.events[0].detail, /display rotation/);
});
test("movement is blocked for an active repair", () => {
  assert.throws(
    () => moveObject(demoWorkspace(), "OBJ-03", "LOC-02", "Awaiting diagnosis", "Test"),
    /active repair/,
  );
});
test("movement to a full destination is blocked", () => {
  const db = demoWorkspace();
  db.locations[1].capacity = db.objects.filter((row) => row.locationId === "LOC-02").length;
  assert.throws(() => moveObject(db, "OBJ-01", "LOC-02", "Awaiting diagnosis", "Test"), /capacity/);
});
test("a future inspection is rejected", () => {
  const db = demoWorkspace();
  assert.throws(
    () =>
      saveCheck(db, {
        ...db.checks[0],
        id: id("CHK"),
        date: shiftDate(localDate(), 1),
        nextCheck: shiftDate(localDate(), 2),
      }),
    /future/,
  );
});
test("an older inspection does not replace the current condition", () => {
  const next = transact(demoWorkspace(), (db) =>
    saveCheck(db, {
      ...db.checks[0],
      id: id("CHK"),
      date: shiftDate(localDate(), -20),
      nextCheck: localDate(),
      condition: "Stable",
    }),
  );
  assert.equal(next.objects[0].condition, "Monitor");
});
test("a newer inspection updates current condition", () => {
  const next = transact(demoWorkspace(), (db) =>
    saveCheck(db, {
      ...db.checks[0],
      id: id("CHK"),
      date: localDate(),
      nextCheck: shiftDate(localDate(), 30),
      condition: "Stable",
    }),
  );
  assert.equal(next.objects[0].condition, "Stable");
});
test("inspection records are append-only", () => {
  const db = demoWorkspace();
  assert.throws(() => saveCheck(db, { ...db.checks[0] }), /append-only/);
});
test("a repair cannot be duplicated for the same item", () => {
  const db = demoWorkspace();
  assert.throws(() => saveTreatment(db, { ...db.treatments[1], id: id("TRT") }), /already exists/);
});
test("repair activation moves the item to the studio", () => {
  const next = transact(demoWorkspace(), (db) => advanceTreatment(db, "TRT-02"));
  assert.equal(next.treatments[1].status, "Active");
  assert.equal(next.objects[6].status, "Under repair");
  assert.equal(next.objects[6].locationId, "LOC-03");
});
test("repair requires review and an outcome before completion", () => {
  let db = transact(demoWorkspace(), (draft) => advanceTreatment(draft, "TRT-01"));
  assert.equal(db.treatments[0].status, "Review");
  assert.throws(() => transact(db, (draft) => advanceTreatment(draft, "TRT-01")), /outcome/);
  db = transact(db, (draft) =>
    advanceTreatment(draft, "TRT-01", "Fictional assessment documented and support fitted."),
  );
  assert.equal(db.treatments[0].status, "Complete");
  assert.equal(db.objects[2].locationId, "LOC-01");
  assert.equal(db.objects[2].status, "Ready for pickup");
});
test("repair activation respects studio capacity", () => {
  const db = demoWorkspace();
  db.locations[2].capacity = 1;
  assert.throws(() => transact(db, (draft) => advanceTreatment(draft, "TRT-02")), /capacity/);
});
test("completed repairs are locked against editing", () => {
  let db = transact(demoWorkspace(), (draft) => advanceTreatment(draft, "TRT-01"));
  db = transact(db, (draft) => advanceTreatment(draft, "TRT-01", "Fictional completed outcome."));
  assert.throws(() => saveTreatment(db, { ...db.treatments[0], title: "Changed" }), /locked/);
});
test("overlapping return dates are rejected including shared boundary days", () => {
  const db = demoWorkspace();
  assert.throws(
    () => saveLoan(db, { ...db.loans[0], id: id("LON"), start: db.loans[0].end }),
    /overlapping/,
  );
});
test("return approval requires adequate insurance", () => {
  const db = demoWorkspace();
  db.loans[0].insurance = 1;
  assert.throws(() => advanceLoan(db, "LON-01"), /Insurance/);
});
test("at-risk items cannot be approved for returns", () => {
  const db = demoWorkspace();
  db.objects[1].condition = "At risk";
  assert.throws(() => advanceLoan(db, "LON-01"), /condition review/);
});
test("future returns cannot be dispatched early", () => {
  const db = transact(demoWorkspace(), (draft) => advanceLoan(draft, "LON-01"));
  assert.throws(() => advanceLoan(db, "LON-01"), /before its departure/);
});
test("dispatch requires a current condition check", () => {
  const db = demoWorkspace();
  db.loans[0].start = localDate();
  advanceLoan(db, "LON-01");
  assert.throws(() => advanceLoan(db, "LON-01"), /condition check/);
});
test("full return lifecycle maintains availability and return location", () => {
  let db = demoWorkspace();
  db.loans[0].start = localDate();
  db = transact(db, (draft) =>
    saveCheck(draft, {
      ...draft.checks[0],
      id: id("CHK"),
      objectId: "OBJ-02",
      date: localDate(),
      nextCheck: shiftDate(localDate(), 90),
      condition: "Stable",
    }),
  );
  db = transact(db, (draft) => advanceLoan(draft, "LON-01"));
  db = transact(db, (draft) => advanceLoan(draft, "LON-01"));
  assert.equal(db.objects[1].status, "With customer");
  assert.throws(
    () => moveObject(db, "OBJ-02", "LOC-01", "Ready for pickup", "Test"),
    /Return the active return/,
  );
  assert.throws(() => cancelLoan(db, "LON-01"), /draft or approved/);
  db = transact(db, (draft) => advanceLoan(draft, "LON-01"));
  assert.equal(db.loans[0].status, "Returned");
  assert.equal(db.objects[1].status, "Awaiting diagnosis");
});
test("cancelled returns release planned return dates", () => {
  const db = demoWorkspace();
  cancelLoan(db, "LON-01");
  assert.doesNotThrow(() => saveLoan(db, { ...db.loans[0], id: id("LON"), status: "Draft" }));
});
test("environment alerts use location-specific targets", () => {
  const db = demoWorkspace();
  assert.deepEqual(readingAlerts(db, db.readings[0]), []);
  assert.deepEqual(readingAlerts(db, db.readings[1]), ["Humidity above target"]);
});
test("duplicate environmental observations are rejected", () => {
  const db = demoWorkspace();
  assert.throws(() => saveReading(db, { ...db.readings[0], id: id("ENV") }), /already exists/);
});
test("environmental humidity cannot exceed 100 percent", () => {
  const db = demoWorkspace();
  assert.throws(
    () =>
      saveReading(db, {
        ...db.readings[0],
        id: id("ENV"),
        time: "10:00",
        humidity: 101,
      }),
    /between/,
  );
});
test("latest readings select newest timestamp per location", () => {
  const db = demoWorkspace();
  assert.equal(latestReadings(db).length, db.locations.length);
  assert.equal(latestReadings(db)[0].id, "ENV-01");
});
test("team members with unfinished work cannot be deactivated", () => {
  const db = demoWorkspace();
  assert.throws(() => saveMember(db, { ...db.members[0], active: false }), /Reassign/);
});
test("inactive members cannot receive new tasks", () => {
  const db = demoWorkspace();
  db.members[2].active = false;
  assert.throws(
    () => saveTask(db, { ...db.tasks[0], id: id("TSK"), assigneeId: "MEM-03" }),
    /active team member/,
  );
});
test("location capacity cannot be reduced below occupancy", () => {
  const db = demoWorkspace();
  assert.throws(() => saveLocation(db, { ...db.locations[1], capacity: 1 }), /occupancy/);
});
test("invalid environmental ranges are rejected", () => {
  const db = demoWorkspace();
  assert.throws(
    () =>
      saveLocation(db, {
        ...db.locations[0],
        minHumidity: 80,
        maxHumidity: 40,
      }),
    /Maximum humidity/,
  );
});
test("overview totals are computed from source records", () => {
  const db = demoWorkspace();
  const result = overview(db);
  assert.equal(result.objects, 8);
  assert.equal(result.atRisk, 2);
  assert.equal(result.treatments, 2);
  assert.equal(result.alerts, 1);
  assert.equal(
    result.totalValue,
    db.objects.reduce((sum, item) => sum + item.value, 0),
  );
});
test("inspection queue includes never-inspected items", () => {
  assert.ok(dueChecks(demoWorkspace()).some((row) => row.id === "OBJ-08"));
});
test("backup validation rejects malformed equipment", () => {
  assert.throws(() => validateWorkspace({ version: 1 }), /Invalid objects/);
});
test("backup validation rejects duplicate IDs", () => {
  const db = demoWorkspace();
  db.objects.push({ ...db.objects[0] });
  assert.throws(() => validateWorkspace(db), /Duplicate/);
});
test("backup validation rejects dangling item references", () => {
  const db = demoWorkspace();
  db.tasks[0].objectId = "missing";
  assert.throws(() => validateWorkspace(db), /missing item/);
});
test("backup validation rejects inconsistent return availability", () => {
  const db = demoWorkspace();
  db.objects[0].status = "With customer";
  assert.throws(() => validateWorkspace(db), /status disagree/);
});
test("backup validation rejects non-finite numeric values", () => {
  const db = demoWorkspace();
  db.readings[0].humidity = Number.NaN;
  assert.throws(() => validateWorkspace(db), /numeric value/);
});
test("backup validation rejects invalid workflow enumerations", () => {
  const db = demoWorkspace();
  (db.tasks[0] as unknown as { status: string }).status = "Invented";
  assert.throws(() => validateWorkspace(db), /workflow status/);
});
