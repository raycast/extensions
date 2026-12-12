import { homedir } from "node:os";
import { openStore, canResolveApps, supportsAgeFilter } from "./database.ts";
import { prepareArchives } from "./remote-store.ts";
import { run, type Runner } from "./exec.ts";

/**
 * One diagnostic line. A warning identifies a limited feature or inactive service, not a
 * request to restart it.
 */
export interface Check {
  name: string;
  detail: string;
  status: "ok" | "warning" | "error";
}
/**
 * Check schema support, archive access and launchd registrations concurrently. No plan
 * is applied and no service is restarted.
 */
export async function diagnose(
  home = homedir(),
  uid = process.getuid?.(),
  runner: Runner = run,
): Promise<Check[]> {
  const start = performance.now();
  const services = [
    "com.apple.notificationcenterui.agent",
    "com.apple.UserNotificationCenterAgent",
    "com.apple.usernoted",
  ];
  const [db, archives, agents] = await Promise.all([
    openStore({ home, runner }),
    prepareArchives({ home }, { mode: "all" }),
    Promise.all(
      services.map(async (name): Promise<Check> => {
        const result =
          uid === undefined
            ? undefined
            : await runner("/bin/launchctl", ["print", `gui/${uid}/${name}`], {
                timeoutMs: 2000,
              });
        const state = result?.stdout
          .match(/^\s*state = ([^\n]+)/m)?.[1]
          ?.trim();
        const running = result?.code === 0 && state === "running";
        return {
          name,
          detail: running
            ? "Running"
            : result?.code === 0
              ? "Registered, inactive"
              : "Unavailable",
          status: running ? "ok" : "warning",
        };
      }),
    ),
  ]);
  const checks: Check[] = [];
  if (db.status === "found") {
    checks.push({
      name: "Database access",
      detail: "Readable and writable",
      status: "ok",
    });
    const scoped = canResolveApps(db.schema);
    const dated = supportsAgeFilter(db.schema);
    checks.push({
      name: "Store compatibility",
      detail: dated
        ? "App and age filters supported"
        : scoped
          ? "Age filter unavailable"
          : "App matching unavailable",
      status: dated ? "ok" : "warning",
    });
  } else
    checks.push({
      name: "Database access",
      detail: db.status === "denied" ? "Full Disk Access required" : db.status,
      status:
        db.status === "absent" && archives.status === "ready"
          ? "warning"
          : "error",
    });
  const issue =
    archives.status === "ready" ? archives.untouched.failures[0] : undefined;
  checks.push({
    name: "Delivered archives",
    detail:
      archives.status === "ready"
        ? issue
          ? issue.denied
            ? "Access denied"
            : "Cannot validate every archive"
          : `${archives.sources.length} pending`
        : archives.status,
    status:
      archives.status === "absent" && db.status === "found"
        ? "warning"
        : archives.status !== "ready" || issue
          ? "error"
          : "ok",
  });
  return [
    ...checks,
    ...agents,
    {
      name: "Diagnostic runtime",
      detail: `${Math.round(performance.now() - start)} ms`,
      status: "ok",
    },
  ];
}
