import type { RepairJob } from "./repair.ts";
import type { OperationsWorkspace } from "./operations/types";
export type EquipmentStatus =
  "Ready for pickup" | "Awaiting diagnosis" | "Under repair" | "With customer";
export type Condition = "Stable" | "Monitor" | "At risk" | "Critical";
export type Material =
  "Power tool" | "Electronics" | "Appliance" | "Audio" | "Mechanical" | "Furniture" | "Other";
export type TaskStatus = "Planned" | "Active" | "Review" | "Complete";
export type Page =
  | "Service desk"
  | "Dashboard"
  | "Equipment"
  | "Diagnostics"
  | "Bench plans"
  | "Loaner fleet"
  | "Environment"
  | "Tasks"
  | "Team"
  | "Activity"
  | "Reports"
  | "Operations"
  | "Settings";
export interface EquipmentItem {
  id: string;
  accession: string;
  title: string;
  maker: string;
  period: string;
  material: Material;
  locationId: string;
  condition: Condition;
  status: EquipmentStatus;
  description: string;
  significance: string;
  acquired: string;
  value: number;
  width: number;
  height: number;
  depth: number;
  handling: string;
  color: string;
}
export interface Location {
  id: string;
  name: string;
  kind: "Counter" | "Storage" | "Workshop";
  capacity: number;
  minTemperature: number;
  maxTemperature: number;
  minHumidity: number;
  maxHumidity: number;
}
export interface ConditionCheck {
  id: string;
  objectId: string;
  authorId: string;
  date: string;
  condition: Condition;
  surface: string;
  structure: string;
  action: string;
  nextCheck: string;
}
export interface Treatment {
  id: string;
  objectId: string;
  assigneeId: string;
  title: string;
  status: TaskStatus;
  priority: "Low" | "Normal" | "High";
  start: string;
  due: string;
  diagnosis: string;
  approach: string;
  materials: string;
  outcome: string;
  hours: number;
  budget: number;
  previousLocationId: string;
  previousStatus: EquipmentStatus;
}
export interface Loan {
  id: string;
  objectId: string;
  institution: string;
  contact: string;
  start: string;
  end: string;
  status: "Draft" | "Approved" | "Dispatched" | "Returned" | "Cancelled";
  purpose: string;
  packing: string;
  insurance: number;
  returnLocationId: string;
}
export interface Reading {
  id: string;
  locationId: string;
  date: string;
  time: string;
  temperature: number;
  humidity: number;
  note: string;
}
export interface Task {
  id: string;
  title: string;
  objectId: string;
  assigneeId: string;
  due: string;
  status: TaskStatus;
  priority: "Low" | "Normal" | "High";
  notes: string;
}
export interface Member {
  id: string;
  name: string;
  role: string;
  specialty: string;
  active: boolean;
}
export interface Event {
  id: string;
  at: string;
  action: string;
  detail: string;
}
export interface Settings {
  workshop: string;
  currency: "USD" | "GBP" | "EUR";
  checkInterval: number;
  weekStartsMonday: boolean;
}
export interface Workspace {
  repairJobs?: RepairJob[];
  operations?: OperationsWorkspace;
  version: 1;
  objects: EquipmentItem[];
  locations: Location[];
  checks: ConditionCheck[];
  treatments: Treatment[];
  loans: Loan[];
  readings: Reading[];
  tasks: Task[];
  members: Member[];
  events: Event[];
  settings: Settings;
}
export const pages: Page[] = [
  "Service desk",
  "Dashboard",
  "Equipment",
  "Diagnostics",
  "Bench plans",
  "Loaner fleet",
  "Environment",
  "Tasks",
  "Team",
  "Activity",
  "Reports",
  "Operations",
  "Settings",
];
export const materials: Material[] = [
  "Power tool",
  "Electronics",
  "Appliance",
  "Audio",
  "Mechanical",
  "Furniture",
  "Other",
];
export const conditions: Condition[] = ["Stable", "Monitor", "At risk", "Critical"];
export const taskStatuses: TaskStatus[] = ["Planned", "Active", "Review", "Complete"];
export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function shiftDate(value: string, amount: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return localDate(date);
}
export function displayDate(value: string): string {
  if (!value) return "Not set";
  return new Date(`${value}T12:00:00`).toLocaleDateString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
export function id(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}
export function formatMoney(value: number, currency: string): string {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}
export function conditionWeight(value: Condition): number {
  return conditions.indexOf(value);
}
export function initials(value: string): string {
  return value
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}
