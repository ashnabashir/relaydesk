import type { Workspace } from "../model.ts";
export type Value = string | number | boolean | string[];
export type Values = Record<string, Value>;
export type FieldKind =
  | "text"
  | "memo"
  | "number"
  | "money"
  | "date"
  | "choice"
  | "toggle"
  | "object"
  | "member"
  | "location"
  | "url"
  | "tags";
export type Comparison = "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "contains" | "set" | "unset";
export interface Option {
  value: string;
  label: string;
}
export interface Predicate {
  field: string;
  operator: Comparison;
  value?: Value;
}
export interface FieldDefinition {
  name: string;
  label: string;
  kind: FieldKind;
  section: string;
  help: string;
  required: boolean;
  options?: Option[];
  minimum?: number;
  maximum?: number;
  step?: number;
  maxLength?: number;
  initial?: Value;
  showWhen?: Predicate;
  unique?: boolean;
  readonly?: boolean;
}
export interface StateDefinition {
  id: string;
  label: string;
  description: string;
  tone: "neutral" | "green" | "amber" | "danger";
  terminal: boolean;
  editable: boolean;
}
export interface TransitionDefinition {
  id: string;
  label: string;
  from: string[];
  to: string;
  description: string;
  requiredFields: string[];
  predicates: Predicate[];
  reasonRequired: boolean;
  setValues?: Values;
}
export interface ValidationRule {
  id: string;
  kind:
    | "date-order"
    | "number-order"
    | "required-when"
    | "sum-limit"
    | "distinct"
    | "positive-when"
    | "not-future"
    | "reference-state";
  fields: string[];
  message: string;
  when?: Predicate;
  limit?: number;
}
export interface ColumnDefinition {
  field: string;
  label: string;
  format: "text" | "date" | "money" | "number" | "boolean";
  sortable: boolean;
}
export interface MetricDefinition {
  id: string;
  label: string;
  description: string;
  operation: "count" | "sum" | "average" | "maximum" | "minimum";
  field?: string;
  where?: Predicate;
  format: "number" | "money" | "percent";
}
export interface ViewDefinition {
  id: string;
  label: string;
  description: string;
  predicates: Predicate[];
  sortField: string;
  direction: "asc" | "desc";
}
export interface ResourceDefinition {
  id: string;
  label: string;
  singular: string;
  category: string;
  description: string;
  purpose: string;
  icon: string;
  titleField: string;
  dateField: string;
  referencePrefix: string;
  emptyTitle: string;
  emptyDescription: string;
  sections: { id: string; title: string; description: string }[];
  fields: FieldDefinition[];
  states: StateDefinition[];
  initialState: string;
  transitions: TransitionDefinition[];
  rules: ValidationRule[];
  columns: ColumnDefinition[];
  metrics: MetricDefinition[];
  views: ViewDefinition[];
  searchFields: string[];
  tips: string[];
}
export interface Revision {
  number: number;
  at: string;
  reason: string;
  state: string;
  values: Values;
}
export interface OperationRecord {
  id: string;
  resourceId: string;
  reference: string;
  state: string;
  values: Values;
  created: string;
  updated: string;
  revision: number;
  archived: boolean;
  revisions: Revision[];
}
export interface SavedView {
  id: string;
  resourceId: string;
  name: string;
  query: string;
  state: string;
  sortField: string;
  direction: "asc" | "desc";
  showArchived: boolean;
}
export interface OperationEvent {
  id: string;
  recordId: string;
  resourceId: string;
  action: string;
  at: string;
  reason: string;
  changes: { field: string; previous: Value | null; next: Value | null }[];
}
export interface OperationsWorkspace {
  version: 1;
  records: OperationRecord[];
  events: OperationEvent[];
  views: SavedView[];
  favorites: string[];
}
export interface RegistryContext {
  workspace: Workspace;
  resources: ResourceDefinition[];
}
export interface FieldIssue {
  field: string;
  message: string;
}
export interface QueryToken {
  kind: "text" | "field" | "state" | "before" | "after" | "has";
  value: string;
  field?: string;
  exclude: boolean;
}
export interface QueryResult {
  tokens: QueryToken[];
  errors: string[];
}
export interface QueryOptions {
  query: string;
  state: string;
  showArchived: boolean;
  sortField: string;
  direction: "asc" | "desc";
  predicates?: Predicate[];
}
export interface MetricResult {
  id: string;
  label: string;
  value: number;
  format: MetricDefinition["format"];
  count: number;
}
export interface Facet {
  field: string;
  values: { value: string; label: string; count: number }[];
}
export interface ImportPreview {
  rows: Values[];
  errors: { row: number; issues: FieldIssue[] }[];
  ignoredColumns: string[];
  totalRows: number;
}
export interface ImportOptions {
  duplicateMode: "reject" | "skip";
  referenceColumn: string;
}
export interface BoardColumn {
  state: StateDefinition;
  records: OperationRecord[];
  total: number;
}
export interface CalendarDay {
  date: string;
  inMonth: boolean;
  isToday: boolean;
  records: OperationRecord[];
}
export interface OperationsSummary {
  total: number;
  active: number;
  archived: number;
  completed: number;
  overdue: number;
  byCategory: { category: string; count: number }[];
  byResource: {
    resourceId: string;
    label: string;
    count: number;
    active: number;
  }[];
}
