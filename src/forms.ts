import type { Field } from "./ui";
import { conditions, materials, taskStatuses, type Workspace } from "./model";
const options = (values: readonly string[]) => values.map((value) => ({ value, label: value }));
const objectOptions = (db: Workspace) =>
  db.objects.map((row) => ({
    value: row.id,
    label: `${row.accession} · ${row.title}`,
  }));
const memberOptions = (db: Workspace) =>
  db.members.filter((row) => row.active).map((row) => ({ value: row.id, label: row.name }));
const locationOptions = (db: Workspace) =>
  db.locations.map((row) => ({ value: row.id, label: row.name }));
export function objectFields(db: Workspace, editing: boolean): Field[] {
  return [
    { name: "title", label: "Item title", full: true },
    { name: "accession", label: "Serial number" },
    { name: "maker", label: "Fictional manufacturer" },
    { name: "period", label: "Model year", required: false },
    {
      name: "material",
      label: "Equipment category",
      type: "select",
      options: options(materials),
    },
    {
      name: "locationId",
      label: "Location",
      type: "select",
      options: locationOptions(db),
      disabled: editing,
    },
    {
      name: "status",
      label: "Equipment status",
      type: "select",
      options: options(
        editing
          ? ["Ready for pickup", "Awaiting diagnosis", "Under repair", "With customer"]
          : ["Awaiting diagnosis", "Ready for pickup"],
      ),
      disabled: editing,
    },
    {
      name: "condition",
      label: "Current condition",
      type: "select",
      options: options(conditions),
    },
    { name: "acquired", label: "Acquired", type: "date" },
    {
      name: "value",
      label: "Recorded valuation",
      type: "number",
      min: 0,
      max: 1000000000,
    },
    { name: "width", label: "Width (cm)", type: "number", min: 0, step: 0.1 },
    { name: "height", label: "Height (cm)", type: "number", min: 0, step: 0.1 },
    { name: "depth", label: "Depth (cm)", type: "number", min: 0, step: 0.1 },
    { name: "color", label: "Catalog swatch", type: "color" },
    {
      name: "description",
      label: "Description",
      type: "textarea",
      full: true,
      required: false,
    },
    {
      name: "significance",
      label: "Equipment reported fault",
      type: "textarea",
      full: true,
      required: false,
    },
    {
      name: "handling",
      label: "Handling notes",
      type: "textarea",
      full: true,
      required: false,
    },
  ];
}
export function checkFields(db: Workspace): Field[] {
  return [
    {
      name: "objectId",
      label: "Item",
      type: "select",
      options: objectOptions(db),
      full: true,
    },
    {
      name: "authorId",
      label: "Examined by",
      type: "select",
      options: memberOptions(db),
    },
    { name: "date", label: "Inspection date", type: "date" },
    {
      name: "condition",
      label: "Overall condition",
      type: "select",
      options: options(conditions),
    },
    { name: "nextCheck", label: "Next check", type: "date" },
    {
      name: "surface",
      label: "Surface observations",
      type: "textarea",
      full: true,
    },
    {
      name: "structure",
      label: "Structural observations",
      type: "textarea",
      full: true,
    },
    {
      name: "action",
      label: "Recommended action",
      type: "textarea",
      full: true,
    },
  ];
}
export function treatmentFields(db: Workspace, editing: boolean): Field[] {
  return [
    { name: "title", label: "Repair title", full: true },
    {
      name: "objectId",
      label: "Item",
      type: "select",
      options: objectOptions(db),
      disabled: editing,
    },
    {
      name: "assigneeId",
      label: "Technician",
      type: "select",
      options: memberOptions(db),
    },
    {
      name: "priority",
      label: "Priority",
      type: "select",
      options: options(["Low", "Normal", "High"]),
    },
    { name: "start", label: "Start date", type: "date" },
    { name: "due", label: "Due date", type: "date" },
    {
      name: "hours",
      label: "Recorded hours",
      type: "number",
      min: 0,
      max: 100000,
      step: 0.25,
    },
    {
      name: "budget",
      label: "Budget",
      type: "number",
      min: 0,
      max: 10000000,
      step: 0.01,
    },
    { name: "diagnosis", label: "Assessment", type: "textarea", full: true },
    {
      name: "approach",
      label: "Proposed approach",
      type: "textarea",
      full: true,
    },
    {
      name: "materials",
      label: "Materials and method notes",
      type: "textarea",
      full: true,
      required: false,
    },
  ];
}
export function loanFields(db: Workspace): Field[] {
  return [
    {
      name: "objectId",
      label: "Item",
      type: "select",
      options: objectOptions(db),
      full: true,
    },
    { name: "institution", label: "Fictional borrowing institution" },
    { name: "contact", label: "Fictional contact name" },
    { name: "start", label: "Departure date", type: "date" },
    { name: "end", label: "Return date", type: "date" },
    {
      name: "insurance",
      label: "Insurance valuation",
      type: "number",
      min: 0,
      max: 1000000000,
    },
    {
      name: "returnLocationId",
      label: "Planned return location",
      type: "select",
      options: locationOptions(db),
    },
    { name: "purpose", label: "Return purpose", type: "textarea", full: true },
    {
      name: "packing",
      label: "Packing and transport plan",
      type: "textarea",
      full: true,
    },
  ];
}
export function readingFields(db: Workspace): Field[] {
  return [
    {
      name: "locationId",
      label: "Location",
      type: "select",
      options: locationOptions(db),
      full: true,
    },
    { name: "date", label: "Date", type: "date" },
    { name: "time", label: "Time", type: "time" },
    {
      name: "temperature",
      label: "Temperature (°C)",
      type: "number",
      min: -40,
      max: 80,
      step: 0.1,
    },
    {
      name: "humidity",
      label: "Relative humidity (%)",
      type: "number",
      min: 0,
      max: 100,
      step: 0.1,
    },
    {
      name: "note",
      label: "Notes",
      type: "textarea",
      full: true,
      required: false,
    },
  ];
}
export function taskFields(db: Workspace): Field[] {
  return [
    { name: "title", label: "Task title", full: true },
    {
      name: "objectId",
      label: "Item",
      type: "select",
      options: objectOptions(db),
    },
    {
      name: "assigneeId",
      label: "Assignee",
      type: "select",
      options: memberOptions(db),
    },
    { name: "due", label: "Due date", type: "date" },
    {
      name: "priority",
      label: "Priority",
      type: "select",
      options: options(["Low", "Normal", "High"]),
    },
    {
      name: "status",
      label: "Status",
      type: "select",
      options: options(taskStatuses),
    },
    {
      name: "notes",
      label: "Notes",
      type: "textarea",
      full: true,
      required: false,
    },
  ];
}
export function memberFields(): Field[] {
  return [
    { name: "name", label: "Fictional member name", full: true },
    { name: "role", label: "Role" },
    { name: "specialty", label: "Specialty" },
    { name: "active", label: "Active team member", type: "checkbox" },
  ];
}
export function locationFields(): Field[] {
  return [
    { name: "name", label: "Location name", full: true },
    {
      name: "kind",
      label: "Type",
      type: "select",
      options: options(["Counter", "Storage", "Workshop"]),
    },
    {
      name: "capacity",
      label: "Capacity (items)",
      type: "number",
      min: 1,
      max: 100000,
    },
    {
      name: "minTemperature",
      label: "Minimum temperature (°C)",
      type: "number",
      min: -40,
      max: 80,
      step: 0.1,
    },
    {
      name: "maxTemperature",
      label: "Maximum temperature (°C)",
      type: "number",
      min: -40,
      max: 80,
      step: 0.1,
    },
    {
      name: "minHumidity",
      label: "Minimum humidity (%)",
      type: "number",
      min: 0,
      max: 100,
      step: 0.1,
    },
    {
      name: "maxHumidity",
      label: "Maximum humidity (%)",
      type: "number",
      min: 0,
      max: 100,
      step: 0.1,
    },
  ];
}
