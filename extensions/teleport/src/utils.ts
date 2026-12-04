import { spawnSync } from "child_process";
import { environment } from "@raycast/api";
import { useExec } from "@raycast/utils";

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

export function connectToDatabase(
  connection: string,
  username: string,
  protocol: string,
  database: string,
  windowMode: string,
  environmentTag: string,
  statusColor: string,
) {
  return spawnSync(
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
    { env: env(), timeout: 15000 },
  ).stdout.toString();
}

// DBeaver driver id (`<provider>:<driver>`) for each Teleport database protocol.
const DBEAVER_DRIVERS: Record<string, string> = {
  postgres: "postgresql:postgres-jdbc",
  cockroachdb: "postgresql:postgres-cockroach-jdbc",
  mysql: "mysql:mysql8",
  sqlserver: "sqlserver:microsoft",
};

export function dbeaverDriver(protocol: string): string | undefined {
  return DBEAVER_DRIVERS[protocol];
}

export function connectToDatabaseWithDBeaver(connection: string, username: string, database: string, driver: string) {
  const result = spawnSync(
    "sh",
    [`${environment.assetsPath}/scripts/connect-database-dbeaver.sh`, connection, username, database, driver],
    { env: env(), timeout: 30000, encoding: "utf-8" },
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${result.stderr ?? ""}`.trim() || `DBeaver launch exited with status ${result.status}`);
  }
}

// Command that keeps a Teleport database proxy open in a terminal; tsh picks a
// free port and prints the address to connect to.
export function databaseProxyCommand(connection: string, username: string, database: string) {
  const databaseFlag = database ? ` --db-name=${database}` : "";
  return `tsh proxy db --tunnel --db-user=${username}${databaseFlag} ${connection}`;
}

export function connectToApplication(application: string) {
  return spawnSync("sh", [`${environment.assetsPath}/scripts/connect-application.sh`, application], {
    env: env(),
    timeout: 15000,
  }).stdout.toString();
}

function env() {
  return { PATH: "/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin:" };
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
