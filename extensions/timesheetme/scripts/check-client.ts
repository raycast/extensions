/**
 * Checks the extension's API client (src/api/client.ts) and helpers against a REAL TimesheetMe backend, without
 * Raycast. Use an isolated profile (backend/e2e/harness.py, see README): it adds an entry, toggles capture, starts
 * a focus and closes / reopens today.
 *
 *   TSM_CONNECTION_FILE=/path/local-api.json TSM_APP_TOKEN=<app token> npm run check-client
 *
 * TSM_APP_TOKEN (the app's own token) is only used to turn local automation off and on again (error handling
 * check) and to read the client names the app shows; without it those checks are skipped.
 */
import fs from "node:fs";
import { TimesheetMeClient, TsmError, findConnection } from "../src/api/client";
import { earnings, formatMinutes, indexProjects, localDay, minutesByProject, parseDuration, weekRange } from "../src/lib/model";

const file = process.env.TSM_CONNECTION_FILE;
const appToken = process.env.TSM_APP_TOKEN;
let failures = 0;

function check(name: string, ok: unknown, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${detail}`}`);
  if (!ok) failures++;
}

async function appRequest(port: number, method: string, path: string, body?: unknown): Promise<{ clients?: { name: string }[] }> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "X-Api-Token": appToken as string, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await response.json()) as { clients?: { name: string }[] };
}

async function main() {
  // ---- pure helpers
  check("parseDuration 1h30", parseDuration("1h30") === 90);
  check("parseDuration 45m", parseDuration("45m") === 45);
  check("parseDuration 1:15", parseDuration("1:15") === 75);
  check("parseDuration 2 (hours)", parseDuration("2") === 120);
  check("parseDuration 90 (minutes)", parseDuration("90") === 90);
  check("parseDuration 1,5h", parseDuration("1,5h") === 90);
  check("parseDuration refuses junk and 0", parseDuration("abc") === null && parseDuration("0") === null);
  check("formatMinutes 200 = 3:20", formatMinutes(200) === "3:20");

  // ---- discovery
  const conn = findConnection(file);
  check("connection file found", conn, `nothing readable at ${file}`);
  if (!conn) return;
  const c = new TimesheetMeClient({ connectionFile: file, clientName: "Raycast" });
  const day = localDay();

  // ---- reads
  const [context, sheet, hours, capture, focus, projects, customers] = await Promise.all([
    c.getDisplayContext(),
    c.getTimesheet(day),
    c.getHoursSummary(day),
    c.getCaptureStatus(),
    c.getFocus(),
    c.getProjects(),
    c.getCustomers(),
  ]);
  check("display context", typeof context.default_hourly_rate === "number" && !!context.default_currency);
  check("today's timesheet", sheet === null || Array.isArray(sheet.entries));
  check("hours summary", typeof hours.tracked_minutes === "number");
  check("capture status", typeof capture.captureEnabled === "boolean");
  check("focus status", typeof focus.active === "boolean");
  const rows = indexProjects(projects, customers);
  const target = rows.find((p) => p.customer);
  check("a project linked to a customer", target, "seed the profile first");
  check("earnings is a number", Number.isFinite(earnings(sheet?.entries || [], projects, context)));
  const week = weekRange();
  const weekSheets = await c.getTimesheets(week.start, week.end);
  check("week timesheets", Array.isArray(weekSheets));
  check("minutes by project", typeof minutesByProject(weekSheets) === "object");
  if (!target?.customer) return;

  // ---- add an entry, validate it, back to draft
  const activity = `check-client ${Date.now()}`;
  await c.addEntry(day, {
    customer_id: target.customer.id,
    customer_name: target.customer.name,
    project_id: target.id,
    project_name: target.name,
    activity,
    duration_hours: 0,
    duration_minutes: 25,
  });
  let entries = (await c.getTimesheet(day))?.entries || [];
  const index = entries.findIndex((e) => e.activity === activity);
  check("entry added", index >= 0 && entries[index].duration_minutes === 25);
  await c.setEntryStatus(day, index, "VALIDATED");
  entries = (await c.getTimesheet(day))?.entries || [];
  check("entry validated", entries[index]?.status === "VALIDATED");
  await c.setEntryStatus(day, index, "DRAFT");
  entries = (await c.getTimesheet(day))?.entries || [];
  check("entry back to draft", entries[index]?.status === "DRAFT");

  // ---- focus
  await c.startFocus(target.id, 30);
  const focused = await c.getFocus();
  check("focus started", focused.active && focused.project_id === target.id, JSON.stringify(focused));
  await c.endFocus();
  check("focus ended", !(await c.getFocus()).active);
  let unknownProject: unknown = null;
  await c.startFocus("no-such-project", 30).catch((e) => (unknownProject = e));
  check("focus on an unknown project is an error", unknownProject instanceof TsmError);

  // ---- capture
  const wasEnabled = (await c.getCaptureStatus()).captureEnabled;
  await c.stopCapture();
  check("capture paused", !(await c.getCaptureStatus()).captureEnabled);
  await c.startCapture();
  check("capture resumed", (await c.getCaptureStatus()).captureEnabled);
  await c.captureOutsideWorkHours();
  check("capture outside work hours", (await c.getCaptureStatus()).captureEnabled);

  // ---- close / reopen (closing stops capture)
  const closed = await c.closeDay(day, false);
  check("day closed", closed.is_closed === true);
  check("closing stopped capture", !(await c.getCaptureStatus()).captureEnabled);
  const reopened = await c.reopenDay(day);
  check("day reopened", reopened.is_closed === false);
  if (wasEnabled) await c.startCapture();

  // ---- errors
  let stale: unknown = null;
  await new TimesheetMeClient({ connection: { ...conn, token: "wrong" } }).getFocus().catch((e) => (stale = e));
  check("wrong token -> not-running", stale instanceof TsmError && stale.kind === "not-running", String(stale));
  let gone: unknown = null;
  await new TimesheetMeClient({ connection: { ...conn, port: 1 } }).getFocus().catch((e) => (gone = e));
  check("nothing listening -> not-running", gone instanceof TsmError && gone.kind === "not-running", String(gone));
  let forbidden: unknown = null;
  await c.request("GET", "/api/export/all").catch((e) => (forbidden = e));
  check("route outside the scope -> forbidden", forbidden instanceof TsmError && forbidden.kind === "forbidden");

  if (appToken) {
    const status = await appRequest(conn.port, "GET", "/api/local-integration");
    check("the app lists Raycast as a client", (status.clients || []).some((x) => x.name === "Raycast"));
    await appRequest(conn.port, "PUT", "/api/local-integration", { enabled: false });
    let disabled: unknown = null;
    await c.getFocus().catch((e) => (disabled = e));
    check("automation off -> disabled", disabled instanceof TsmError && disabled.kind === "disabled", String(disabled));
    await appRequest(conn.port, "PUT", "/api/local-integration", { enabled: true });
  } else {
    console.log("SKIP  automation off / client names (no TSM_APP_TOKEN)");
  }

  if (file && fs.existsSync(file)) console.log(`\nconnection file: ${file}`);
}

main()
  .catch((error) => {
    failures++;
    console.error("FAIL  unexpected:", error);
  })
  .finally(() => {
    console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
    process.exit(failures ? 1 : 0);
  });
