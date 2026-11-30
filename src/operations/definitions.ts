import type { Predicate, ResourceDefinition } from "./types.ts";
export function definitionIssues(resources: ResourceDefinition[]): string[] {
  const issues: string[] = [];
  const resourceIds = new Set<string>();
  const prefixes = new Set<string>();
  for (const resource of resources) {
    const issue = (message: string) => issues.push(`${resource.id}: ${message}`);
    if (!/^[a-z][a-z0-9-]*$/.test(resource.id))
      issue("Resource ID must be a stable lowercase identifier.");
    if (resourceIds.has(resource.id)) issue("Resource ID is duplicated.");
    resourceIds.add(resource.id);
    if (prefixes.has(resource.referencePrefix)) issue("Reference prefix is duplicated.");
    prefixes.add(resource.referencePrefix);
    if (
      !resource.label.trim() ||
      !resource.singular.trim() ||
      !resource.description.trim() ||
      !resource.purpose.trim()
    )
      issue("Resource descriptions are incomplete.");
    if (!/^[A-Z]{2,6}$/.test(resource.referencePrefix))
      issue("Reference prefix must contain 2–6 uppercase letters.");
    const fields = new Map(resource.fields.map((field) => [field.name, field]));
    const sections = new Set(resource.sections.map((section) => section.id));
    const states = new Map(resource.states.map((state) => [state.id, state]));
    if (fields.size !== resource.fields.length) issue("Field names are duplicated.");
    if (sections.size !== resource.sections.length) issue("Section IDs are duplicated.");
    if (states.size !== resource.states.length) issue("Workflow state IDs are duplicated.");
    if (!fields.has(resource.titleField)) issue("Title field is missing.");
    if (fields.get(resource.titleField)?.kind !== "text")
      issue("Title field must be a text field.");
    if (!fields.get(resource.titleField)?.required) issue("Title field must be required.");
    if (fields.get(resource.dateField)?.kind !== "date")
      issue("Calendar field must be a defined date field.");
    if (!states.has(resource.initialState)) issue("Initial workflow state is missing.");
    if (states.get(resource.initialState)?.terminal)
      issue("Initial workflow state cannot be terminal.");
    if (!resource.states.some((state) => state.terminal))
      issue("The workflow needs a concluded state.");
    const knownField = (name: string) =>
      fields.has(name) ||
      ["_state", "_reference", "_created", "_updated", "_archived"].includes(name);
    function checkPredicate(predicate: Predicate, location: string) {
      if (!knownField(predicate.field))
        issue(`${location} references missing field ${predicate.field}.`);
      if (
        predicate.operator !== "set" &&
        predicate.operator !== "unset" &&
        predicate.value === undefined
      )
        issue(`${location} needs a comparison value.`);
      const field = fields.get(predicate.field);
      if (
        field?.kind === "choice" &&
        ["eq", "ne"].includes(predicate.operator) &&
        !field.options?.some((option) => option.value === predicate.value)
      )
        issue(`${location} references an unknown choice value.`);
      if (
        predicate.field === "_state" &&
        ["eq", "ne"].includes(predicate.operator) &&
        !states.has(String(predicate.value))
      )
        issue(`${location} references an unknown workflow state.`);
    }
    for (const field of resource.fields) {
      if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(field.name))
        issue(`Invalid field identifier ${field.name}.`);
      if (!field.label.trim() || !field.help.trim())
        issue(`Field ${field.name} needs a label and help text.`);
      if (!sections.has(field.section)) issue(`Field ${field.name} references an unknown section.`);
      if (
        field.minimum !== undefined &&
        field.maximum !== undefined &&
        field.minimum > field.maximum
      )
        issue(`Field ${field.name} has an inverted numeric range.`);
      if (field.kind === "choice") {
        if (!field.options?.length) issue(`Choice field ${field.name} has no options.`);
        const values = new Set(field.options?.map((option) => option.value));
        if (values.size !== field.options?.length)
          issue(`Choice field ${field.name} has duplicate options.`);
        if (field.initial !== undefined && !values.has(String(field.initial)))
          issue(`Choice field ${field.name} has an invalid initial value.`);
      }
      if (field.showWhen) checkPredicate(field.showWhen, `Visibility of ${field.name}`);
      if (
        (field.kind === "number" || field.kind === "money") &&
        typeof field.initial === "number"
      ) {
        if (field.minimum !== undefined && field.initial < field.minimum)
          issue(`Field ${field.name} starts below its minimum.`);
        if (field.maximum !== undefined && field.initial > field.maximum)
          issue(`Field ${field.name} starts above its maximum.`);
      }
    }
    for (const section of resource.sections) {
      if (!resource.fields.some((field) => field.section === section.id))
        issue(`Section ${section.id} has no fields.`);
      if (!section.title.trim() || !section.description.trim())
        issue(`Section ${section.id} needs descriptive text.`);
    }
    const transitionIds = new Set<string>();
    const reachable = new Set([resource.initialState]);
    for (const transition of resource.transitions) {
      if (transitionIds.has(transition.id)) issue(`Transition ${transition.id} is duplicated.`);
      transitionIds.add(transition.id);
      if (!states.has(transition.to))
        issue(`Transition ${transition.id} has no valid destination.`);
      if (!transition.from.length) issue(`Transition ${transition.id} has no starting state.`);
      for (const from of transition.from)
        if (!states.has(from)) issue(`Transition ${transition.id} starts from an unknown state.`);
      for (const name of transition.requiredFields)
        if (!fields.has(name)) issue(`Transition ${transition.id} requires an unknown field.`);
      for (const predicate of transition.predicates)
        checkPredicate(predicate, `Transition ${transition.id}`);
      for (const key of Object.keys(transition.setValues ?? {}))
        if (!fields.has(key)) issue(`Transition ${transition.id} sets an unknown field.`);
    }
    for (let pass = 0; pass < resource.states.length; pass++) {
      for (const transition of resource.transitions)
        if (transition.from.some((from) => reachable.has(from))) reachable.add(transition.to);
    }
    for (const state of resource.states)
      if (!reachable.has(state.id))
        issue(`State ${state.id} cannot be reached from the initial state.`);
    const ruleIds = new Set<string>();
    for (const rule of resource.rules) {
      if (ruleIds.has(rule.id)) issue(`Validation rule ${rule.id} is duplicated.`);
      ruleIds.add(rule.id);
      for (const name of rule.fields)
        if (!fields.has(name)) issue(`Rule ${rule.id} references an unknown field.`);
      if (rule.when) checkPredicate(rule.when, `Rule ${rule.id}`);
      if (
        ["date-order", "number-order", "distinct"].includes(rule.kind) &&
        rule.fields.length !== 2
      )
        issue(`Rule ${rule.id} must compare exactly two fields.`);
      if (
        rule.kind === "date-order" &&
        rule.fields.some((name) => fields.get(name)?.kind !== "date")
      )
        issue(`Rule ${rule.id} compares non-date fields.`);
      if (
        ["number-order", "sum-limit", "positive-when"].includes(rule.kind) &&
        rule.fields.some((name) => !["number", "money"].includes(fields.get(name)?.kind ?? ""))
      )
        issue(`Rule ${rule.id} compares non-numeric fields.`);
      if (!rule.message.trim()) issue(`Rule ${rule.id} needs a useful error message.`);
    }
    for (const column of resource.columns)
      if (!knownField(column.field)) issue(`Column ${column.field} references an unknown field.`);
    if (!resource.columns.some((column) => column.field === resource.titleField))
      issue("The list view must include the record title.");
    const metricIds = new Set<string>();
    for (const metric of resource.metrics) {
      if (metricIds.has(metric.id)) issue(`Metric ${metric.id} is duplicated.`);
      metricIds.add(metric.id);
      if (
        metric.operation !== "count" &&
        (!metric.field || !["number", "money"].includes(fields.get(metric.field)?.kind ?? ""))
      )
        issue(`Metric ${metric.id} needs a numeric field.`);
      if (metric.where) checkPredicate(metric.where, `Metric ${metric.id}`);
    }
    const viewIds = new Set<string>();
    for (const view of resource.views) {
      if (viewIds.has(view.id)) issue(`Preset view ${view.id} is duplicated.`);
      viewIds.add(view.id);
      if (!knownField(view.sortField)) issue(`Preset view ${view.id} sorts by an unknown field.`);
      for (const predicate of view.predicates) checkPredicate(predicate, `Preset view ${view.id}`);
    }
    for (const name of resource.searchFields)
      if (!fields.has(name)) issue(`Search indexes an unknown field ${name}.`);
  }
  return issues;
}
export function assertDefinitions(resources: ResourceDefinition[]): void {
  const issues = definitionIssues(resources);
  if (issues.length) throw new Error(`Invalid operations definitions:\n${issues.join("\n")}`);
}
