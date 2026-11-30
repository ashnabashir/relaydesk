import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    collection: (
      <>
        <path d="M4 6h16v14H4zM7 3h10M8 10h8M8 14h5" />
      </>
    ),
    check: (
      <>
        <path d="m8 12 3 3 5-6" />
        <circle cx="12" cy="12" r="9" />
      </>
    ),
    treatment: (
      <>
        <path d="m15 4 5 5M4 20l6-2L20 8l-4-4L6 14zM6 14l4 4" />
      </>
    ),
    loan: (
      <>
        <path d="M3 7h18v14H3zM7 7V3h10v4M8 12h8M12 12v5" />
      </>
    ),
    environment: (
      <>
        <path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0ZM12 8v10" />
      </>
    ),
    tasks: (
      <>
        <path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1" />
      </>
    ),
    team: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5" />
      </>
    ),
    activity: (
      <>
        <path d="M3 12h4l3-8 4 16 3-8h4" />
      </>
    ),
    reports: (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m8 3 1 3h6l1-3 4 4-2 2v6l2 2-4 4-1-3H9l-1 3-4-4 2-2V9L4 7z" />
      </>
    ),
    search: (
      <>
        <circle cx="10" cy="10" r="6" />
        <path d="m15 15 5 5" />
      </>
    ),
    plus: <path d="M12 4v16M4 12h16" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    download: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />
      </>
    ),
    leaf: (
      <>
        <path d="M20 3C7 2 2 9 5 16s16 5 15-13ZM5 20l10-10" />
      </>
    ),
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] ?? paths.collection}
    </svg>
  );
}
export function Badge({ children }: { children: ReactNode }) {
  const value = String(children);
  const tone = ["Critical", "At risk", "High", "Overdue"].includes(value)
    ? "danger"
    : ["Monitor", "Review", "Draft", "Planned"].includes(value)
      ? "amber"
      : ["Stable", "Complete", "Returned", "Approved", "Ready for pickup"].includes(value)
        ? "green"
        : "neutral";
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon name="collection" size={36} />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={wide ? "modal wide" : "modal"}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-header">
        <h2>{title}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close dialog">
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export type Field = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "date" | "time" | "select" | "color" | "checkbox";
  options?: { value: string; label: string }[];
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
  full?: boolean;
  help?: string;
  disabled?: boolean;
};
export function Editor({
  title,
  fields,
  initial,
  onSave,
  onClose,
  note,
}: {
  title: string;
  fields: Field[];
  initial: Record<string, string | number | boolean>;
  onSave: (values: Record<string, string | number | boolean>) => void;
  onClose: () => void;
  note?: string;
}) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      onSave(values);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this record.");
    }
  }
  return (
    <Modal title={title} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="modal-body">
          {note && <div className="notice">{note}</div>}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="form-grid">
            {fields.map((field) => {
              const value = values[field.name] ?? "";
              const update = (next: string | number | boolean) =>
                setValues((current) => ({ ...current, [field.name]: next }));
              return (
                <label className={field.full ? "span-2" : ""} key={field.name}>
                  <span>
                    {field.label}
                    {field.required !== false && field.type !== "checkbox" ? " *" : ""}
                  </span>
                  {field.type === "textarea" ? (
                    <textarea
                      value={String(value)}
                      onChange={(e) => update(e.target.value)}
                      required={field.required !== false}
                      rows={3}
                      maxLength={4000}
                      disabled={field.disabled}
                    />
                  ) : field.type === "select" ? (
                    <select
                      value={String(value)}
                      onChange={(e) => update(e.target.value)}
                      required={field.required !== false}
                      disabled={field.disabled}
                    >
                      <option value="">Select…</option>
                      {field.options?.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : field.type === "checkbox" ? (
                    <input
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(e) => update(e.target.checked)}
                      disabled={field.disabled}
                    />
                  ) : (
                    <input
                      type={field.type ?? "text"}
                      value={String(value)}
                      onChange={(e) =>
                        update(
                          field.type === "number"
                            ? e.target.value === ""
                              ? ""
                              : Number(e.target.value)
                            : e.target.value,
                        )
                      }
                      required={field.required !== false}
                      min={field.min}
                      max={field.max}
                      step={field.step ?? (field.type === "number" ? 1 : undefined)}
                      maxLength={field.type === "text" || !field.type ? 200 : undefined}
                      disabled={field.disabled}
                    />
                  )}
                  {field.help && <small>{field.help}</small>}
                </label>
              );
            })}
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Save record
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Confirm({
  title,
  children,
  onConfirm,
  onClose,
  label = "Confirm",
}: {
  title: string;
  children: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
  label?: string;
}) {
  const [error, setError] = useState("");
  return (
    <Modal title={title} onClose={onClose}>
      <div className="modal-body">
        {children}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="modal-footer">
        <button className="button secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          className="button primary"
          onClick={() => {
            try {
              onConfirm();
              onClose();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Action failed.");
            }
          }}
        >
          {label}
        </button>
      </div>
    </Modal>
  );
}
export function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Stat({
  label,
  value,
  note,
  icon,
}: {
  label: string;
  value: string | number;
  note: string;
  icon: string;
}) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span>{label}</span>
        <Icon name={icon} />
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}
export function Search({
  value,
  onChange,
  placeholder = "Search records…",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="search">
      <Icon name="search" />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Table({ headings, children }: { headings: string[]; children: ReactNode }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
