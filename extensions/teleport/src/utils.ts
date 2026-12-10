import { execFile, spawnSync } from "child_process";
import { promisify } from "util";
import { closeMainWindow, environment } from "@raycast/api";
import { runAppleScript, useExec } from "@raycast/utils";

const execFileAsync = promisify(execFile);

export function login(username: string, password: string, proxy: string, otp: string) {
  const result = spawnSync("sh", [`${environment.assetsPath}/scripts/login.sh`, username, password, proxy, otp], {
    env: env(),
    timeout: 60000,
    encoding: "utf-8",
  });

  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(output || `tsh login exited with status ${result.status}`);
  }

  return output;
}

export function logout() {
  return spawnSync("tsh", ["logout"], {
    env: env(),
    timeout: 15000,
  }).stdout.toString();
}

export function serversList() {
  return useExec("tsh ls --format=json", {
    env: env(),
    shell: true,
  });
}

export function databasesList() {
  return useExec("tsh db ls --format=json", {
    env: env(),
    shell: true,
  });
}

export function applicationsList() {
  return useExec("tsh apps ls --format=json", {
    env: env(),
    shell: true,
  });
}

export function kubernetesClustersList() {
  return useExec("tsh kube ls --format=json", {
    env: env(),
    shell: true,
  });
}

export function kubernetesClustersPodsList(cluster: string) {
  return useExec(`tsh kube login ${cluster} > /dev/null && kubectl get pods --all-namespaces --output=json`, {
    env: env(),
    shell: true,
  });
}

// tsh colors its error messages; toasts show raw text.
// eslint-disable-next-line no-control-regex
const ANSI_COLORS = /\u001b\[[0-9;]*m/g;

export function connectToDatabase(
  connection: string,
  username: string,
  protocol: string,
  database: string,
  windowMode: string,
  environmentTag: string,
  statusColor: string,
) {
  const result = spawnSync(
    "sh",
    [
      `${environment.assetsPath}/scripts/connect-database.sh`,
      connection,
      username,
      protocol,
      database,
      windowMode,
      environmentTag,
      statusColor,
    ],
    { env: env(), timeout: 15000, encoding: "utf-8" },
  );
  if (result.error) {
    throw (result.error as NodeJS.ErrnoException).code === "ETIMEDOUT"
      ? new Error("The Teleport tunnel did not start in time.")
      : result.error;
  }
  if (result.status !== 0) {
    throw new Error(result.stderr.replace(ANSI_COLORS, "").trim() || `Exited with status ${result.status}`);
  }
  return result.stdout;
}

// DBeaver driver id (`<provider>:<driver>`) for each Teleport database protocol.
const DBEAVER_DRIVERS = new Map<string, string>([
  ["postgres", "postgresql:postgres-jdbc"],
  ["cockroachdb", "postgresql:postgres-cockroach-jdbc"],
  ["mysql", "mysql:mysql8"],
  // DBeaver turns the driver's default encryption off when SSL is not enabled,
  // which Teleport's SQL Server proxy requires.
  ["sqlserver", "sqlserver:microsoft"],
]);

export const DBEAVER_BUNDLE_ID = "org.jkiss.dbeaver.core.product";

export function dbeaverDriver(protocol: string): string | undefined {
  return DBEAVER_DRIVERS.get(protocol);
}

// Starts a `tsh proxy db` tunnel, then opens DBeaver on it. Rejects with tsh's
// error when the tunnel does not start.
export async function connectToDatabaseWithDBeaver(
  connection: string,
  username: string,
  database: string,
  driver: string,
) {
  try {
    await execFileAsync(
      "bash",
      [`${environment.assetsPath}/scripts/connect-database-dbeaver.sh`, connection, username, database, driver],
      { env: env(), timeout: 40000, encoding: "utf-8" },
    );
  } catch (error) {
    const stderr = String((error as { stderr?: string }).stderr ?? "")
      .replace(ANSI_COLORS, "")
      .trim();
    if ((error as { killed?: boolean }).killed) {
      throw new Error("The Teleport tunnel did not start in time.");
    }
    throw new Error(stderr || (error instanceof Error ? error.message : String(error)));
  }
}

// Quotes a value for the shell typed into the user's terminal.
function shellQuote(value: string): string {
  return /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

// Command that keeps a Teleport database proxy open in a terminal; tsh picks a
// free port and prints the address to connect to.
export function databaseProxyCommand(connection: string, username: string, database: string) {
  const args = ["tsh", "proxy", "db", "--tunnel", `--db-user=${username}`];
  if (database) {
    args.push(`--db-name=${database}`);
  }
  return [...args, connection].map(shellQuote).join(" ");
}

// Opens a new tab in the terminal app and types the command. Values are passed
// as script arguments, never interpolated into the AppleScript source. Keystrokes
// go to the frontmost app, so the script waits until the terminal is in front.
const TERMINAL_SCRIPT = `
on run argv
  set terminalApp to item 1 of argv
  set terminalCommand to item 2 of argv
  tell application terminalApp to activate
  repeat 40 times
    if frontmost of application terminalApp then exit repeat
    delay 0.1
  end repeat
  if not (frontmost of application terminalApp) then error "Could not bring " & terminalApp & " to the front"
  delay 0.3
  tell application "System Events"
    keystroke "t" using command down
    delay 0.5
    keystroke terminalCommand
    delay 0.3
    key code 36
  end tell
end run
`;

export async function runInTerminal(terminal: { name: string } | undefined, command: string) {
  // Raycast's window would otherwise keep the focus and receive the keystrokes.
  await closeMainWindow({ clearRootSearch: true });
  await runAppleScript(TERMINAL_SCRIPT, [terminal?.name ?? "Terminal", command], { timeout: 20000 });
}

export function connectToApplication(application: string) {
  return spawnSync("sh", [`${environment.assetsPath}/scripts/connect-application.sh`, application], {
    env: env(),
    timeout: 15000,
  }).stdout.toString();
}

// Keeps the rest of the environment (HOME, TELEPORT_* variables…): tsh needs HOME
// to find its profile folder.
function env() {
  return { ...process.env, PATH: "/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin:" };
}

export function connectToServerCommand(server: string, username: string) {
  return `tsh ssh ${username}@${server}`;
}

export function kubernetesPodCommand(pod: string, namespace: string) {
  return `kubectl -n ${namespace} exec -it ${pod} -- bash`;
}

export function appleScriptTerminalCommand(terminal: string, command: string) {
  return `tell application "Finder" to activate
            tell application "${terminal}" to activate
            tell application "System Events" to tell process "${terminal}" to keystroke "t" using command down
            tell application "System Events" to tell process "${terminal}"
                delay 0.5
                keystroke "${command}"
                delay 0.5
                key code 36
            end tell`;
}

export function capitalize(string: string) {
  return string.charAt(0).toUpperCase() + string.slice(1);
}
