import { useState } from "react";
import { Icon } from "../ui";
import type { OperationRecord, QueryOptions, RegistryContext, ResourceDefinition } from "./types";
import { calendarMonth, computeFacets, computeMetrics } from "./query";
import { displayValue } from "./values";
import { StateBadge } from "./RecordDetail";
export function RecordTable({
  records,
  resource,
  context,
  selected,
  onSelect,
  onOpen,
  options,
  onSort,
}: {
  records: OperationRecord[];
  resource: ResourceDefinition;
  context: RegistryContext;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onOpen: (id: string) => void;
  options: QueryOptions;
  onSort: (field: string) => void;
}) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const pages = Math.max(1, Math.ceil(records.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const displayed = records.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const allSelected =
    displayed.length > 0 && displayed.every((record) => selected.includes(record.id));
  function toggleAll() {
    onSelect(
      allSelected
        ? selected.filter((id) => !displayed.some((record) => record.id === id))
        : [...new Set([...selected, ...displayed.map((record) => record.id)])],
    );
  }
  return (
    <div className="op-table-container">
      <div className="table-wrap">
        <table className="op-record-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Select records on this page"
                />
              </th>
              <th>
                <button onClick={() => onSort("_reference")}>
                  Reference{" "}
                  {options.sortField === "_reference" && (options.direction === "asc" ? "↑" : "↓")}
                </button>
              </th>
              {resource.columns.map((column) => (
                <th key={column.field}>
                  {column.sortable ? (
                    <button onClick={() => onSort(column.field)}>
                      {column.label}{" "}
                      {options.sortField === column.field &&
                        (options.direction === "asc" ? "↑" : "↓")}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              ))}
              <th>Workflow</th>
            </tr>
          </thead>
          <tbody>
            {displayed.map((record) => (
              <tr key={record.id} className={record.archived ? "op-archived" : ""}>
                <td>
                  <input
                    type="checkbox"
                    checked={selected.includes(record.id)}
                    aria-label={`Select ${record.reference}`}
                    onChange={(event) =>
                      onSelect(
                        event.target.checked
                          ? [...selected, record.id]
                          : selected.filter((id) => id !== record.id),
                      )
                    }
                  />
                </td>
                <td>
                  <button className="table-link" onClick={() => onOpen(record.id)}>
                    {record.reference}
                  </button>
                  {record.archived && <small>Archived</small>}
                </td>
                {resource.columns.map((column) => (
                  <td key={column.field}>
                    {column.field === resource.titleField ? (
                      <button className="table-link" onClick={() => onOpen(record.id)}>
                        {displayValue(
                          record.values[column.field],
                          resource.fields.find((field) => field.name === column.field),
                          context,
                        )}
                      </button>
                    ) : (
                      displayValue(
                        record.values[column.field],
                        resource.fields.find((field) => field.name === column.field),
                        context,
                      )
                    )}
                  </td>
                ))}
                <td>
                  <StateBadge state={record.state} resource={resource} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="op-pagination">
        <span>
          {records.length ? currentPage * pageSize + 1 : 0}–
          {Math.min((currentPage + 1) * pageSize, records.length)} of {records.length}
        </span>
        <label>
          Rows
          <select
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(0);
            }}
          >
            <option>10</option>
            <option>20</option>
            <option>50</option>
            <option>100</option>
          </select>
        </label>
        <div>
          <button
            className="button secondary small"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </button>
          <span>
            Page {currentPage + 1} of {pages}
          </span>
          <button
            className="button secondary small"
            disabled={currentPage === pages - 1}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
export function RecordBoard({
  records,
  resource,
  context,
  onOpen,
}: {
  records: OperationRecord[];
  resource: ResourceDefinition;
  context: RegistryContext;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="op-board">
      {resource.states.map((state) => {
        const column = records.filter((record) => record.state === state.id);
        return (
          <section className="op-board-column" key={state.id}>
            <div className="op-board-heading">
              <StateBadge state={state.id} resource={resource} />
              <strong>{column.length}</strong>
            </div>
            <p>{state.description}</p>
            <div>
              {column.slice(0, 100).map((record) => (
                <button className="op-board-card" key={record.id} onClick={() => onOpen(record.id)}>
                  <small>{record.reference}</small>
                  <h3>{String(record.values[resource.titleField] ?? resource.singular)}</h3>
                  {resource.columns
                    .filter((column) => column.field !== resource.titleField)
                    .slice(0, 3)
                    .map((column) => (
                      <div key={column.field}>
                        <span>{column.label}</span>
                        <strong>
                          {displayValue(
                            record.values[column.field],
                            resource.fields.find((field) => field.name === column.field),
                            context,
                          )}
                        </strong>
                      </div>
                    ))}
                  <span className="op-board-revision">
                    Revision {record.revision}
                    {record.archived ? " · archived" : ""}
                  </span>
                </button>
              ))}
            </div>
            {column.length > 100 && (
              <p>Showing the first 100 records. Use the list view for the rest.</p>
            )}
            {!column.length && <p className="op-board-empty">No records in this state</p>}
          </section>
        );
      })}
    </div>
  );
}
export function RecordCalendar({
  records,
  resource,
  context,
  onOpen,
}: {
  records: OperationRecord[];
  resource: ResourceDefinition;
  context: RegistryContext;
  onOpen: (id: string) => void;
}) {
  const [month, setMonth] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  }));
  const days = calendarMonth(
    records,
    resource,
    month.year,
    month.month,
    context.workspace.settings.weekStartsMonday,
  );
  const weekdays = context.workspace.settings.weekStartsMonday
    ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const label = new Date(month.year, month.month, 1).toLocaleDateString("en", {
    month: "long",
    year: "numeric",
  });
  function move(delta: number) {
    const date = new Date(month.year, month.month + delta, 1);
    setMonth({ year: date.getFullYear(), month: date.getMonth() });
  }
  const unscheduled = records.filter((record) => !record.values[resource.dateField]);
  return (
    <div className="op-calendar-panel">
      <div className="op-calendar-toolbar">
        <h3>{label}</h3>
        <span>
          By {resource.fields.find((field) => field.name === resource.dateField)?.label ?? "date"}
        </span>
        <div>
          <button className="button secondary small" onClick={() => move(-1)}>
            Previous month
          </button>
          <button
            className="button secondary small"
            onClick={() =>
              setMonth({
                year: new Date().getFullYear(),
                month: new Date().getMonth(),
              })
            }
          >
            Today
          </button>
          <button className="button secondary small" onClick={() => move(1)}>
            Next month
          </button>
        </div>
      </div>
      <div className="op-calendar-grid">
        {weekdays.map((day) => (
          <div className="op-calendar-weekday" key={day}>
            {day}
          </div>
        ))}
        {days.map((day) => (
          <div
            key={day.date}
            className={`op-calendar-day ${!day.inMonth ? "outside" : ""} ${day.isToday ? "today" : ""}`}
          >
            <time dateTime={day.date}>{Number(day.date.slice(-2))}</time>
            {day.records.slice(0, 4).map((record) => (
              <button
                key={record.id}
                title={`${record.reference} · ${String(record.values[resource.titleField])}`}
                onClick={() => onOpen(record.id)}
              >
                <span>{record.reference}</span>
                {String(record.values[resource.titleField] ?? resource.singular)}
              </button>
            ))}
            {day.records.length > 4 && (
              <details>
                <summary>{day.records.length - 4} more</summary>
                {day.records.slice(4).map((record) => (
                  <button key={record.id} onClick={() => onOpen(record.id)}>
                    {String(record.values[resource.titleField])}
                  </button>
                ))}
              </details>
            )}
          </div>
        ))}
      </div>
      {unscheduled.length > 0 && (
        <div className="notice">
          {unscheduled.length} records do not have a{" "}
          {resource.fields.find((field) => field.name === resource.dateField)?.label.toLowerCase()}{" "}
          and are not placed on the calendar.
        </div>
      )}
    </div>
  );
}
export function RecordInsights({
  records,
  resource,
  context,
}: {
  records: OperationRecord[];
  resource: ResourceDefinition;
  context: RegistryContext;
}) {
  const metrics = computeMetrics(records, resource, context);
  const facets = computeFacets(records, resource, context);
  const active = records.filter((record) => !record.archived);
  function metricValue(value: number, format: string) {
    if (format === "money")
      return new Intl.NumberFormat("en", {
        style: "currency",
        currency: context.workspace.settings.currency,
        maximumFractionDigits: 0,
      }).format(value);
    if (format === "percent") return `${value.toFixed(1)}%`;
    return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);
  }
  return (
    <div className="op-insights">
      <div className="op-metrics">
        {metrics.map((metric) => (
          <section key={metric.id}>
            <span>{metric.label}</span>
            <strong>{metricValue(metric.value, metric.format)}</strong>
            <small>{resource.metrics.find((item) => item.id === metric.id)?.description}</small>
          </section>
        ))}
      </div>
      <div className="op-insight-grid">
        <section className="panel">
          <div className="panel-heading">
            <h3>Workflow distribution</h3>
          </div>
          <div className="op-distribution">
            {resource.states.map((state) => {
              const count = active.filter((record) => record.state === state.id).length;
              return (
                <div key={state.id}>
                  <span>
                    <StateBadge state={state.id} resource={resource} />
                  </span>
                  <div>
                    <span
                      style={{
                        width: `${active.length ? (count / active.length) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <strong>{count}</strong>
                </div>
              );
            })}
          </div>
        </section>
        {facets
          .filter((facet) => facet.values.length)
          .slice(0, 5)
          .map((facet) => (
            <section className="panel" key={facet.field}>
              <div className="panel-heading">
                <h3>{resource.fields.find((field) => field.name === facet.field)?.label}</h3>
              </div>
              <div className="op-distribution">
                {facet.values.slice(0, 10).map((value) => (
                  <div key={value.value}>
                    <span>{value.label}</span>
                    <div>
                      <span
                        style={{
                          width: `${active.length ? (value.count / active.length) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <strong>{value.count}</strong>
                  </div>
                ))}
              </div>
            </section>
          ))}
      </div>
      <section className="panel">
        <div className="panel-heading">
          <h3>Data completeness</h3>
          <Icon name="check" />
        </div>
        <div className="op-completeness">
          {resource.sections.map((section) => {
            const fields = resource.fields.filter((field) => field.section === section.id);
            const possible = fields.length * active.length;
            const filled = active.reduce(
              (sum, record) =>
                sum +
                fields.filter(
                  (field) =>
                    record.values[field.name] !== undefined &&
                    record.values[field.name] !== "" &&
                    (!Array.isArray(record.values[field.name]) ||
                      (record.values[field.name] as string[]).length > 0),
                ).length,
              0,
            );
            const percentage = possible ? Math.round((filled / possible) * 100) : 0;
            return (
              <div key={section.id}>
                <strong>{section.title}</strong>
                <span>{percentage}% of fields populated</span>
                <progress value={filled} max={Math.max(1, possible)} />
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
