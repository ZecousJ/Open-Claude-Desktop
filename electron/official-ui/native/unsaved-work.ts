import type { BrowserWindow, MessageBoxOptions } from "electron";
import type { NativeHost } from "./host";

type WorkItem = { name?: string; session?: string; keptAtReload?: boolean };
type Work = { reload: boolean; quit: boolean; items: WorkItem[] };
const reports = new WeakMap<BrowserWindow, Work>();

export function registerUnsavedWork(host: NativeHost) {
  host.on("WindowControl.reportUnsavedWork", (held: boolean, lostAtReload?: boolean, keptAtRestart?: boolean) => {
    const window = host.caller;
    if (!window) return;
    if (!held) {
      reports.delete(window);
      return;
    }
    reports.set(window, { reload: lostAtReload === true, quit: !keptAtRestart, items: [] });
  });
  host.on("WindowControl.reportUnsavedWorkItems", (items: WorkItem[]) => {
    const work = host.caller && reports.get(host.caller);
    if (work) work.items = items;
  });
}

export function forgetUnsavedWork(window: BrowserWindow) {
  reports.delete(window);
}

export function unsavedWorkDialog(
  windows: BrowserWindow[],
  action: "reload" | "quit",
  translate: (text: string) => string,
): MessageBoxOptions | undefined {
  const work = windows.map(w => reports.get(w)).filter((row): row is Work => !!row?.[action]);
  if (!work.length) return;
  const names = work.flatMap(row => row.items)
    .filter(item => action === "quit" || !item.keptAtReload)
    .map(item => item.name || item.session)
    .filter(Boolean);
  const reload = action === "reload";
  const detail = reload
    ? translate("Some of your work isn’t saved yet. Reloading now will lose it.")
    : translate("Some of your work isn’t saved yet. Quitting now will lose it.");
  return {
    type: "warning",
    message: reload ? translate("Reload with unsaved work?") : translate("Quit with unsaved work?"),
    detail: [detail, ...new Set(names)].join("\n"),
    buttons: [reload ? translate("Reload anyway") : translate("Quit anyway"), translate("Cancel")],
    defaultId: 1, cancelId: 1, noLink: true,
  };
}
