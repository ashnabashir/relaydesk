import { validateWorkspace } from "./engine";
import { demoWorkspace } from "./fixtures";
import type { Workspace } from "./model";
const STORAGE_KEY = "relaydesk.workspace.v1";
export function loadWorkspace(): { workspace: Workspace; warning: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { workspace: demoWorkspace(), warning: "" };
    const parsed: unknown = JSON.parse(raw);
    validateWorkspace(parsed);
    return { workspace: parsed, warning: "" };
  } catch {
    return {
      workspace: demoWorkspace(),
      warning:
        "The saved workspace could not be read. Demo data is shown. Export or recover the original browser storage before saving further changes.",
    };
  }
}
export function persistWorkspace(workspace: Workspace): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
}
export function parseBackup(raw: string): Workspace {
  if (raw.length > 10000000) throw new Error("Backup exceeds the 10 MB import limit.");
  const value: unknown = JSON.parse(raw);
  validateWorkspace(value);
  return value;
}
export function downloadFile(name: string, value: string, type: string): void {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          let value = String(cell);
          if (/^[=+@\-\t\r]/.test(value)) value = `'${value}`;
          return `"${value.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
}
