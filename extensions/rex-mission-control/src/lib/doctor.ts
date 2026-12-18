import { getApplications, getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { APPS, CANDIDATES, checkHosts, rex, REX_BUNDLE_ID, thisMacsApp } from "./rex";

export type CheckStatus = "pass" | "warn" | "fail" | "skip";
export type CheckFix = "install" | "open-rex" | "preferences";
export type CheckSection = "Install" | "Connection" | "Remote Hosts";

export type DoctorCheck = {
  section: CheckSection;
  title: string;
  status: CheckStatus;
  result: string;
  path?: string;
  source?: string;
  version?: string;
  versionDetail?: string;
  hint?: string;
  fix?: CheckFix;
};

export type DoctorReport = { checks: DoctorCheck[]; appPath?: string };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const skipped = (title: string, needs: string): DoctorCheck => ({
  section: "Connection",
  title,
  status: "skip",
  result: `Needs ${needs}`,
});

async function findRexApp() {
  const apps = await getApplications().catch(() => []);
  return apps.find((app) => app.bundleId === REX_BUNDLE_ID)?.path ?? APPS.find((path) => existsSync(path));
}

// Where the CLI the extension runs came from, in the words the Rex docs use
function source(path: string, fromPreference: boolean) {
  if (fromPreference) return "From preferences";
  if (path.includes("/Contents/Helpers/")) return "Rex app";
  if (path.includes("/RexServer/")) return "Rex server";
  return "Installed";
}

async function checkCli(path: string, from: string): Promise<DoctorCheck> {
  const base = { section: "Install", title: "Rex CLI", path, source: from } as const;
  try {
    const { stdout } = await promisify(execFile)(path, ["version", "--json"], { timeout: 10000 });
    const { rex_version, api_revision } = JSON.parse(stdout) as { rex_version?: unknown; api_revision?: unknown };
    const version = typeof rex_version === "string" ? rex_version : undefined;
    const api = typeof api_revision === "number" ? `API revision ${api_revision}` : undefined;
    return {
      ...base,
      status: "pass",
      result: [path, version, api].filter(Boolean).join(", "),
      version,
      versionDetail: api,
    };
  } catch (error) {
    return { ...base, status: "fail", result: "Didn't run", hint: `${path} failed to run: ${message(error)}` };
  }
}

async function checkServer(): Promise<DoctorCheck> {
  const base = { section: "Connection", title: "Rex Server" } as const;
  try {
    const { session_count } = JSON.parse(await rex("", ["api", "call", "server.status"])) as {
      session_count?: unknown;
    };
    const count =
      typeof session_count === "number" ? `, ${session_count} session${session_count === 1 ? "" : "s"}` : "";
    return { ...base, status: "pass", result: `Running${count}` };
  } catch (error) {
    return { ...base, status: "fail", result: "Not running", hint: message(error), fix: "open-rex" };
  }
}

async function checkApp(): Promise<DoctorCheck> {
  const base = { section: "Connection", title: "Rex App Connection" } as const;
  try {
    const app = await thisMacsApp();
    if (app) return { ...base, status: "pass", result: app.label ?? "Connected" };
    return {
      ...base,
      status: "warn",
      result: "Not connected",
      hint: "Sessions still list. Going to a session opens Rex for you.",
      fix: "open-rex",
    };
  } catch (error) {
    return { ...base, status: "fail", result: "Couldn't check", hint: message(error) };
  }
}

async function checkRemoteHosts(): Promise<DoctorCheck[]> {
  const base = { section: "Remote Hosts" } as const;
  try {
    return (await checkHosts()).map(({ label = "Host", status = "unknown", endpoint, detail }) =>
      status === "reachable"
        ? { ...base, title: label, status: "pass", result: endpoint ? `Reachable at ${endpoint}` : "Reachable" }
        : {
            ...base,
            title: label,
            status: "warn",
            result: status,
            hint: [
              detail,
              "Rex must be running on that computer, and this Mac must reach it: over Tailscale or the network at its address, or by pairing.",
            ]
              .filter(Boolean)
              .join(" "),
          },
    );
  } catch (error) {
    return [{ ...base, title: "Remote Hosts", status: "fail", result: "Couldn't check", hint: message(error) }];
  }
}

/** Checks, in order, the Rex app, the CLI, the server and this Mac's app connection */
export async function runDoctor(): Promise<DoctorReport> {
  const { cliPath } = getPreferenceValues<Preferences>();
  const badPreference = !!cliPath && !existsSync(cliPath);
  const found = [badPreference ? undefined : cliPath, ...CANDIDATES].find((path) => path && existsSync(path));
  const appPath = await findRexApp();
  const checks: DoctorCheck[] = [
    appPath
      ? { section: "Install", title: "Rex App", status: "pass", result: appPath, path: appPath }
      : {
          section: "Install",
          title: "Rex App",
          status: "fail",
          result: "Not installed",
          hint: "Install Rex with Homebrew, the download from Superlogical, or the Mac App Store.",
          fix: "install",
        },
  ];

  if (badPreference) {
    checks.push({
      section: "Install",
      title: "Rex CLI Path Preference",
      status: "fail",
      result: "Doesn't exist",
      hint: `${cliPath} doesn't exist. Correct it, or clear it to use the CLI Rex installs.`,
      fix: "preferences",
    });
  }

  if (!found) {
    checks.push(
      {
        section: "Install",
        title: "Rex CLI",
        status: "fail",
        result: "Not found",
        hint: appPath
          ? "Rex is installed but its CLI wasn't found. If you moved it, set the Rex CLI Path preference."
          : "The CLI comes with Rex, so install Rex first.",
        fix: appPath ? "preferences" : "install",
      },
      skipped("Rex Server", "the Rex CLI"),
      skipped("Rex App Connection", "the Rex CLI"),
    );
    return { checks, appPath };
  }

  // The extension refuses a CLI Path preference that doesn't exist rather than use another CLI
  if (badPreference) {
    checks.push(
      {
        section: "Install",
        title: "Rex CLI",
        status: "fail",
        result: "Not used",
        path: found,
        hint: `The extension won't run a Rex CLI until the Rex CLI Path preference is fixed. Clear it to use ${found}.`,
        fix: "preferences",
      },
      skipped("Rex Server", "a Rex CLI Path that exists"),
      skipped("Rex App Connection", "a Rex CLI Path that exists"),
    );
    return { checks, appPath };
  }

  const cli = await checkCli(found, source(found, found === cliPath));
  checks.push(cli);
  if (cli.status !== "pass") {
    checks.push(skipped("Rex Server", "a working Rex CLI"), skipped("Rex App Connection", "a working Rex CLI"));
    return { checks, appPath };
  }

  const server = await checkServer();
  if (server.status !== "pass") {
    checks.push(server, skipped("Rex App Connection", "the Rex server"));
    return { checks, appPath };
  }
  const [app, hosts] = await Promise.all([checkApp(), checkRemoteHosts()]);
  checks.push(server, app, ...hosts);
  return { checks, appPath };
}

const LABELS: Record<CheckStatus, string> = { pass: "OK", warn: "Warning", fail: "Failed", skip: "Skipped" };

/** The checks as plain text, for a bug report */
export function formatReport(report: DoctorReport) {
  return [
    "Rex Doctor",
    "",
    ...report.checks.map((check) =>
      [`[${LABELS[check.status]}] ${check.title}: ${check.result}`, check.hint && `  ${check.hint}`]
        .filter(Boolean)
        .join("\n"),
    ),
  ].join("\n");
}
