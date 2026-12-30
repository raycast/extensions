import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { periods, states, validDate, type Filters } from "./core/index.ts";

function viewKey(folder: string) {
  const id = createHash("sha256").update(resolve(folder).normalize()).digest("hex");
  return `task-view-v1-${id}`;
}

// Whitelist individual fields on both read and write. A navigation session also
// contains private search text and must never be serialized.
function validate({ status, period, from, to }: Filters, page: number, selection?: string) {
  if (!states.includes(status) || !periods.includes(period) || !Number.isSafeInteger(page) || page < 1) return;
  const filters: Filters = { status, period };
  if (period === "Custom Range") {
    if (typeof from !== "string" || typeof to !== "string" || !validDate(from) || !validDate(to) || from > to) return;
    filters.from = from;
    filters.to = to;
  }
  return {
    filters,
    page,
    selection: typeof selection === "string" && /^[a-f0-9]{128}$/.test(selection) ? selection : undefined,
  };
}

// A fast sequence of page changes must not let a slower write undo a reset.
let pending = Promise.resolve();

// The helper can offer Copy Logs or Report Error. Only pass a user-facing
// string, never an exception, stack trace, vault path or note content.
export async function warn(title: string) {
  try {
    await showFailureToast(title, { title, message: "" });
  } catch {
    // The command may already have closed.
  }
}

export async function loadView(folder: string) {
  await pending;
  try {
    const raw = await LocalStorage.getItem<string>(viewKey(folder));
    if (typeof raw !== "string") return;
    const record = JSON.parse(raw);
    if (record?.filters) {
      const view = validate(record.filters, record.page, record.selection);
      return view;
    }
  } catch {
    void warn("Could not restore filters. Using defaults.");
  }
}

export function saveView(folder: string, filters: Filters, page: number, reset = false, selection?: string) {
  const record = validate(filters, page, selection);
  if (!record) return;
  const key = viewKey(folder);
  pending = pending
    .then(async () => {
      if (reset) await LocalStorage.removeItem(key);
      else await LocalStorage.setItem(key, JSON.stringify(record));
    })
    .catch(() => warn(reset ? "Could not clear saved filters." : "Could not remember filters and page."));
  return pending;
}
