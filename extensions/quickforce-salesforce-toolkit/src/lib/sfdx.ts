import { open, LocalStorage } from "@raycast/api";
import { AuthInfo, ConfigAggregator, Connection, Org, StateAggregator } from "@salesforce/core";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import os from "node:os";
import { existsSync } from "node:fs";
import crypto from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

process.env["SF_DISABLE_LOG_FILE"] = "true";

const execFilePromise = promisify(execFile);

// `execFile` does not use a shell, so `sf` must be resolved to an absolute path:
// Raycast's own process PATH may not include the user's shell customizations.
const SF_CANDIDATE_PATHS = [
  "sf",
  "/usr/local/bin/sf",
  "/opt/homebrew/bin/sf",
  path.join(process.env.HOME ?? "", ".local/share/npm/bin/sf"),
];

/** How to start the CLI: `command` with `prefixArgs` before the CLI's own arguments. */
interface SfCommand {
  command: string;
  prefixArgs: string[];
}
let resolvedSf: SfCommand | undefined;

export const SALESFORCE_CLI_INSTALL_URL = "https://developer.salesforce.com/tools/salesforcecli";

// Thrown when the `sf` CLI can't be found, so callers can tell the user to install it.
export class SfCliNotFoundError extends Error {
  constructor() {
    super("Could not find the `sf` CLI. Make sure the Salesforce CLI is installed.");
    this.name = "SfCliNotFoundError";
  }
}

async function resolveUnixSf(): Promise<SfCommand | undefined> {
  for (const candidate of SF_CANDIDATE_PATHS) {
    try {
      await execFilePromise(candidate, ["--version"]);
      return { command: candidate, prefixArgs: [] };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        // Binary exists but errored (e.g. bad args) - still usable.
        return { command: candidate, prefixArgs: [] };
      }
    }
  }
  return undefined;
}

/** Runs `where.exe <name>` (fixed arguments, no user input) and returns the paths it prints. */
async function whereWindows(name: string): Promise<string[]> {
  try {
    const { stdout } = await execFilePromise("where.exe", [name], { windowsHide: true });
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function firstExisting(paths: string[]): string | undefined {
  return paths.find((candidate) => existsSync(candidate));
}

/** The CLI's script (`run.js`, or `run` in older versions) in a `bin` folder. */
function runScriptIn(binDir: string): string | undefined {
  return firstExisting([path.join(binDir, "run.js"), path.join(binDir, "run")]);
}

/**
 * On Windows every install puts `sf.cmd` on PATH, and Node refuses to run a `.cmd` without a shell
 * (CVE-2024-27980). A shell can't safely take user input such as aliases, so instead find the
 * CLI's own script and run it with Node directly, the same way `sf.cmd` does.
 */
/**
 * Raycast for Windows starts extensions with only a few environment variables (no `ProgramFiles`,
 * `APPDATA`, `USERPROFILE` or `SystemRoot`, and a short PATH), so fall back to the standard folders.
 */
function windowsFolders() {
  const env = process.env;
  const home = env.USERPROFILE || os.homedir();
  const drive = env.SystemDrive || path.parse(home).root.replace(/\\$/, "") || "C:";
  return {
    home,
    drive,
    SystemRoot: env.SystemRoot || env.windir || path.join(drive + path.sep, "Windows"),
    LOCALAPPDATA: env.LOCALAPPDATA || path.join(home, "AppData", "Local"),
    APPDATA: env.APPDATA || path.join(home, "AppData", "Roaming"),
    ProgramFiles: env.ProgramW6432 || env.ProgramFiles || path.join(drive + path.sep, "Program Files"),
    ProgramFilesX86: env["ProgramFiles(x86)"] || path.join(drive + path.sep, "Program Files (x86)"),
  };
}

/** The CLI's environment on Windows: Raycast's, plus the basics Node and the CLI need. */
function windowsCliEnv(): NodeJS.ProcessEnv {
  const folders = windowsFolders();
  const env = process.env;
  return {
    ...env,
    SystemRoot: folders.SystemRoot,
    windir: env.windir || folders.SystemRoot,
    SystemDrive: folders.drive,
    USERPROFILE: folders.home,
    APPDATA: folders.APPDATA,
    LOCALAPPDATA: folders.LOCALAPPDATA,
    ProgramFiles: folders.ProgramFiles,
    ComSpec: env.ComSpec || path.join(folders.SystemRoot, "System32", "cmd.exe"),
  };
}

async function resolveWindowsSf(): Promise<SfCommand | undefined> {
  const { LOCALAPPDATA, APPDATA, ProgramFiles, ProgramFilesX86 } = windowsFolders();
  const onPathNode = async () =>
    firstExisting([...(await whereWindows("node")), path.join(ProgramFiles, "nodejs", "node.exe")]);
  const candidates: SfCommand[] = [];

  // A client that downloaded its own client folder (`sf update`). sf.cmd prefers it when present.
  const updatedBin = path.join(LOCALAPPDATA, "sf", "client", "bin");
  const launchers = [
    path.join(updatedBin, "sf.cmd"),
    ...(await whereWindows("sf")).filter((found) => found.toLowerCase().endsWith(".cmd")),
    path.join(ProgramFiles, "sf", "bin", "sf.cmd"),
    path.join(ProgramFilesX86, "sf", "bin", "sf.cmd"),
    path.join(APPDATA, "npm", "sf.cmd"),
  ];

  for (const launcher of launchers) {
    if (!existsSync(launcher)) continue;
    const dir = path.dirname(launcher);
    // Installer layout: <root>\bin\sf.cmd and <root>\client\bin\{node.exe,run.js}.
    // The updated client folder is <...>\client\bin itself.
    for (const binDir of [path.join(dir, "..", "client", "bin"), dir]) {
      const script = runScriptIn(binDir);
      if (!script) continue;
      const node = firstExisting([path.join(binDir, "node.exe")]) ?? (await onPathNode());
      if (node) candidates.push({ command: node, prefixArgs: ["--no-deprecation", script] });
    }
    // npm layout: <prefix>\sf.cmd and <prefix>\node_modules\@salesforce\cli\bin\run.js.
    const npmScript = runScriptIn(path.join(dir, "node_modules", "@salesforce", "cli", "bin"));
    if (npmScript) {
      const node = firstExisting([path.join(dir, "node.exe")]) ?? (await onPathNode());
      if (node) candidates.push({ command: node, prefixArgs: ["--no-deprecation", npmScript] });
    }
    if (candidates.length) return candidates[0];
  }
  return undefined;
}

async function resolveSf(): Promise<SfCommand> {
  if (resolvedSf) return resolvedSf;
  const found = process.platform === "win32" ? await resolveWindowsSf() : await resolveUnixSf();
  if (!found) throw new SfCliNotFoundError();
  resolvedSf = found;
  return found;
}

async function sfCli(args: string[], opts: { maxBuffer?: number } = {}): Promise<string> {
  const { command, prefixArgs } = await resolveSf();
  // Never `shell: true`: arguments include user input (aliases, login URLs).
  const { stdout } = await execFilePromise(command, [...prefixArgs, ...args], {
    maxBuffer: opts.maxBuffer ?? 1024 * 1024 * 10,
    windowsHide: true,
    env: process.platform === "win32" ? windowsCliEnv() : process.env,
  });
  return stdout;
}

// Cache authenticated Connections per org so data-access calls hit the API
// directly instead of spawning the `sf` CLI (~1-2s per call). Raycast command
// processes are short-lived, so staleness is not a concern.
const connectionCache = new Map<string, Connection>();

export async function getConnection(usernameOrAlias: string): Promise<Connection> {
  const cached = connectionCache.get(usernameOrAlias);
  if (cached) return cached;
  const org = await Org.create({ aliasOrUsername: usernameOrAlias });
  await org.refreshAuth();
  const conn = org.getConnection();
  connectionCache.set(usernameOrAlias, conn);
  return conn;
}

export interface OrgMetadata {
  label?: string;
  color?: string;
  section?: string;
  openTo?: "home" | "setup" | "developer-console" | "custom";
  customPath?: string;
}

export interface OrgDetails {
  username: string;
  id: string;
  instanceUrl: string;
  apiVersion: string;
  accessToken: string;
  connectedStatus: string;
  alias?: string;
}

export interface QueryResult {
  records: Record<string, unknown>[];
  totalSize: number;
  done: boolean;
}

export interface SalesforceOrg {
  alias: string;
  username: string;
  orgId: string;
  instanceUrl: string;
  isDefaultUsername: boolean;
  // Every alias of the org (alias above is the first one).
  aliases?: string[];
  // From the local auth file (true when it was created from a Dev Hub on this
  // machine). Undefined when the auth file couldn't be read.
  isScratchOrg?: boolean;
}

export interface OrgLimit {
  name: string;
  max: number;
  remaining: number;
}

export interface OrgLimitsResponse {
  limits: Record<string, OrgLimit>;
}

export interface InstalledPackage {
  Id: string;
  SubscriberPackageId: string;
  SubscriberPackageName: string;
  SubscriberPackageNamespace: string;
  SubscriberPackageVersionId: string;
  SubscriberPackageVersionName: string;
  SubscriberPackageVersionNumber: string;
}

export interface EnhancedOrgDetails {
  // Existing fields from getOrgDetails()
  username: string;
  id: string;
  instanceUrl: string;
  apiVersion: string;
  accessToken: string;
  connectedStatus: string;
  alias?: string;

  // New fields
  orgType?: string; // "Production", "Sandbox", "Scratch Org", "Developer Edition"
  edition?: string; // "Developer Edition", "Enterprise Edition", etc.
  isSandbox?: boolean;
  namespace?: string;
}

export interface CurrentUserInfo {
  username: string;
  profileName: string;
  roleName?: string;
  userType: string;
  isActive: boolean;
}

export interface SalesforceUser {
  Id: string;
  Name: string;
  Username: string;
  Email: string;
  Phone?: string;
  Profile: {
    Name: string;
  };
  UserRole?: {
    Name: string;
  };
  IsActive: boolean;
  IsFrozen?: boolean;
  LastLoginDate?: string;
  UserType: string;
  CreatedDate: string;
}

export interface LoginHistoryEntry {
  Id: string;
  LoginTime: string;
  LoginType: string;
  Status: string;
  SourceIp?: string;
  Browser?: string;
  Platform?: string;
}

export interface UserDetailInfo extends SalesforceUser {
  loginHistory: LoginHistoryEntry[];
}

const RECENT_ORGS_KEY = "recent-orgs";
const MAX_RECENT_ORGS = 5;

// Reads the `target-org` config value the same way `sf config get target-org`
// does (env var, then local project config, then global config), without
// starting a CLI process. The aggregator is cached per process, so clear it
// first to pick up changes such as "Set as Default Org".
async function getTargetOrgConfigValue(): Promise<string | undefined> {
  try {
    await ConfigAggregator.clearInstance();
    const config = await ConfigAggregator.create();
    const value = config.getPropertyValue("target-org");
    return typeof value === "string" && value ? value : undefined;
  } catch {
    return undefined;
  }
}

// `target-org` may hold a username or an alias. Returns the matching username.
function findDefaultUsername(
  targetOrg: string | undefined,
  orgs: { username: string; aliases?: string[] | null }[],
): string | undefined {
  if (!targetOrg) return undefined;
  if (orgs.some((org) => org.username === targetOrg)) return targetOrg;
  return orgs.find((org) => org.aliases?.includes(targetOrg))?.username;
}

// List orgs from the local auth files. No CLI process is started.
export async function listOrgs(): Promise<SalesforceOrg[]> {
  try {
    // Read the config first: it refreshes the cached aggregator that
    // listAllAuthorizations also uses.
    const targetOrg = await getTargetOrgConfigValue();
    const authInfos = await AuthInfo.listAllAuthorizations();
    const defaultUsername = findDefaultUsername(targetOrg, authInfos);

    return authInfos.map((auth) => ({
      alias: auth.aliases && auth.aliases.length > 0 ? auth.aliases[0] : auth.username,
      username: auth.username,
      orgId: auth.orgId || "",
      instanceUrl: auth.instanceUrl || "",
      isDefaultUsername: auth.username === defaultUsername,
      aliases: auth.aliases ?? [],
      isScratchOrg: auth.isScratchOrg,
    }));
  } catch (error) {
    throw new Error(`Failed to list orgs: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function escapeSoqlString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export function escapeSoqlLike(value: string): string {
  return escapeSoqlString(value).replace(/([%_])/g, "\\$1");
}

export function escapeSoslSearchTerm(value: string): string {
  return value
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/([?&|!{}[\]()^~*:"'+-])/g, "\\$1");
}

export function isSalesforceId(value: string): boolean {
  return /^[a-zA-Z0-9]{15,18}$/.test(value);
}

function sanitizeSalesforceRetUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/lightning/page/home";

  try {
    const base = "https://example.salesforce.com";
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base) return "/lightning/page/home";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/lightning/page/home";
  }
}

// Opens a Salesforce org by serving a one-time local POST bridge from memory.
// This avoids writing the live access token to disk while preserving the fast
// frontdoor.jsp flow.
async function openViaFrontdoorBridge(instanceUrl: string, accessToken: string, retUrl?: string): Promise<void> {
  const safeRetUrl = retUrl ? sanitizeSalesforceRetUrl(retUrl) : undefined;
  const htmlContent = `<!doctype html>
    <html>
      <head><meta charset="utf-8" /></head>
      <body onload="document.body.firstElementChild.submit()">
        <form method="POST" action="${escapeHtml(instanceUrl)}/secur/frontdoor.jsp">
          <input type="hidden" name="sid" value="${escapeHtml(accessToken)}" />
          <input type="hidden" name="directBridge2" value="true" />
          ${safeRetUrl ? `<input type="hidden" name="retURL" value="${escapeHtml(safeRetUrl)}" />` : ""}
        </form>
      </body>
    </html>`;

  await new Promise<void>((resolve, reject) => {
    const route = `/${crypto.randomUUID()}`;
    const server = createServer((req, res) => {
      if (req.url !== route) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        Pragma: "no-cache",
      });
      res.end(htmlContent);
      server.close();
      resolve();
    });

    const timeout = setTimeout(() => {
      server.close();
      reject(new Error("Timed out opening Salesforce login bridge"));
    }, 15000);

    server.on("close", () => clearTimeout(timeout));
    server.on("error", reject);
    server.listen(0, "127.0.0.1", async () => {
      const address = server.address() as AddressInfo;
      try {
        await open(`http://127.0.0.1:${address.port}${route}`);
      } catch (error) {
        server.close();
        reject(error);
      }
    });
  });
}

// Open org
export async function openOrg(usernameOrAlias: string): Promise<void> {
  try {
    const targetOrg = await Org.create({ aliasOrUsername: usernameOrAlias });
    const conn = targetOrg.getConnection();

    await targetOrg.refreshAuth();

    await openViaFrontdoorBridge(conn.instanceUrl, conn.accessToken as string);
  } catch (error) {
    throw new Error(`Failed to open org: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Track recently used orgs
export async function addToRecentOrgs(username: string): Promise<void> {
  try {
    const stored = await LocalStorage.getItem<string>(RECENT_ORGS_KEY);
    let recentOrgs: string[] = stored ? JSON.parse(stored) : [];

    recentOrgs = recentOrgs.filter((org) => org !== username);
    recentOrgs.unshift(username);
    recentOrgs = recentOrgs.slice(0, MAX_RECENT_ORGS);

    await LocalStorage.setItem(RECENT_ORGS_KEY, JSON.stringify(recentOrgs));
  } catch (error) {
    console.error("Failed to save recent org:", error);
  }
}

// Get recently used orgs
export async function getRecentOrgs(): Promise<string[]> {
  try {
    const stored = await LocalStorage.getItem<string>(RECENT_ORGS_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Open org to specific page - supports custom paths
export async function openOrgToPage(
  usernameOrAlias: string,
  page: "home" | "setup" | "developer-console" | "custom",
  customPath?: string,
): Promise<void> {
  try {
    const targetOrg = await Org.create({ aliasOrUsername: usernameOrAlias });
    const conn = targetOrg.getConnection();

    await targetOrg.refreshAuth();

    let retUrl = "";

    switch (page) {
      case "home":
        retUrl = "/lightning/page/home";
        break;
      case "setup":
        retUrl = "/lightning/setup/SetupOneHome/home";
        break;
      case "developer-console":
        retUrl = "/_ui/common/apex/debug/ApexCSIPage";
        break;
      case "custom":
        retUrl = customPath || "/lightning/page/home";
        break;
    }

    await openViaFrontdoorBridge(conn.instanceUrl, conn.accessToken as string, retUrl);
  } catch (error) {
    throw new Error(`Failed to open org page: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Opens a record's Lightning page through the frontdoor bridge, so the user is
// signed in even without an existing browser session.
export async function openRecordInOrg(usernameOrAlias: string, objectType: string, recordId: string): Promise<void> {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(objectType) || !isSalesforceId(recordId)) {
    throw new Error("Invalid record link");
  }
  await openOrgToPage(usernameOrAlias, "custom", `/lightning/r/${objectType}/${recordId}/view`);
}

// Logout from org
export async function logoutOrg(usernameOrAlias: string): Promise<void> {
  try {
    await sfCli(["org", "logout", "-o", usernameOrAlias, "--no-prompt"]);
  } catch (error) {
    throw new Error(`Failed to logout: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Get org details
export async function getOrgDetails(usernameOrAlias: string): Promise<OrgDetails> {
  try {
    const conn = await getConnection(usernameOrAlias);
    const fields = conn.getAuthInfo().getFields();
    const username = conn.getUsername() ?? fields.username ?? usernameOrAlias;

    // Aliases live in the alias store, not the org's auth fields.
    let alias: string | undefined;
    try {
      const stateAggregator = await StateAggregator.getInstance();
      alias = stateAggregator.aliases.get(username) ?? undefined;
    } catch {
      /* alias is cosmetic - fall back to username */
    }

    return {
      username,
      id: fields.orgId ?? "",
      instanceUrl: conn.instanceUrl,
      apiVersion: conn.getApiVersion(),
      accessToken: conn.accessToken ?? "",
      connectedStatus: "Connected",
      alias,
    };
  } catch (error) {
    throw new Error(`Failed to get org details: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Get org limits
export async function getOrgLimits(usernameOrAlias: string): Promise<OrgLimitsResponse> {
  try {
    const conn = await getConnection(usernameOrAlias);
    const result = await conn.request<Record<string, { Max: number; Remaining: number }>>("/limits");

    const limits: Record<string, OrgLimit> = {};
    for (const [name, limit] of Object.entries(result)) {
      limits[name] = { name, max: limit.Max, remaining: limit.Remaining };
    }

    return { limits };
  } catch (error) {
    throw new Error(`Failed to fetch org limits: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Get installed packages
export async function getInstalledPackages(usernameOrAlias: string): Promise<InstalledPackage[]> {
  try {
    const stdout = await sfCli(["package", "installed", "list", "--target-org", usernameOrAlias, "--json"]);

    const result = JSON.parse(stdout);

    if (result.status !== 0) {
      throw new Error(result.message || "Failed to fetch packages");
    }

    return result.result || [];
  } catch (error) {
    // Some org types don't support package management
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("not supported") || message.includes("not enabled")) {
      return [];
    }
    throw new Error(`Failed to fetch installed packages: ${message}`);
  }
}

// Get enhanced org details with edition and type
export async function getEnhancedOrgDetails(usernameOrAlias: string): Promise<EnhancedOrgDetails> {
  try {
    // Get base org details
    const baseDetails = await getOrgDetails(usernameOrAlias);

    // Query Organization object for additional metadata
    const orgQuery = "SELECT Id, OrganizationType, InstanceName, IsSandbox, NamespacePrefix FROM Organization LIMIT 1";
    const orgData = await runSOQL(orgQuery, usernameOrAlias);

    const orgRecord = orgData.records[0] as {
      OrganizationType?: string;
      IsSandbox?: boolean;
      NamespacePrefix?: string;
    };

    // Determine org type
    let orgType = "Production";
    if (orgRecord.IsSandbox) {
      orgType = "Sandbox";
    } else if (baseDetails.instanceUrl && baseDetails.instanceUrl.includes(".scratch.")) {
      orgType = "Scratch Org";
    } else if (orgRecord.OrganizationType === "Developer Edition") {
      orgType = "Developer Edition";
    }

    return {
      ...baseDetails,
      edition: orgRecord.OrganizationType || "Unknown Edition",
      orgType,
      isSandbox: orgRecord.IsSandbox || false,
      namespace: orgRecord.NamespacePrefix,
    };
  } catch (error) {
    throw new Error(`Failed to fetch enhanced org details: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Get current user info
export async function getCurrentUserInfo(usernameOrAlias: string): Promise<CurrentUserInfo> {
  try {
    // Get the authenticated username
    const orgDetails = await getOrgDetails(usernameOrAlias);
    const username = escapeSoqlString(orgDetails.username);

    // Query user info including profile and role
    const userQuery = `SELECT Id, Username, Name, Profile.Name, UserRole.Name, UserType, IsActive FROM User WHERE Username = '${username}' LIMIT 1`;
    const userData = await runSOQL(userQuery, usernameOrAlias);

    if (!userData.records || userData.records.length === 0) {
      throw new Error("User not found");
    }

    const user = userData.records[0];

    return {
      username: String(user.Username ?? ""),
      profileName: ((user.Profile as Record<string, unknown>)?.Name as string) || "Unknown Profile",
      roleName: (user.UserRole as Record<string, unknown>)?.Name as string | undefined,
      userType: (user.UserType as string) ?? "Standard",
      isActive: Boolean(user.IsActive),
    };
  } catch (error) {
    throw new Error(`Failed to fetch current user info: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function enrichUsersWithFreezeStatus(
  users: SalesforceUser[],
  usernameOrAlias: string,
): Promise<SalesforceUser[]> {
  const userIds = users.map((user) => user.Id).filter(isSalesforceId);
  if (userIds.length === 0) return users;

  try {
    const idList = userIds.map((id) => `'${id}'`).join(", ");
    const result = await runSOQL(`SELECT UserId, IsFrozen FROM UserLogin WHERE UserId IN (${idList})`, usernameOrAlias);
    const frozenByUserId = new Map<string, boolean>();

    for (const record of result.records) {
      frozenByUserId.set(String(record.UserId), Boolean(record.IsFrozen));
    }

    return users.map((user) => ({
      ...user,
      IsFrozen: frozenByUserId.get(user.Id) ?? false,
    }));
  } catch {
    // Some profiles cannot read UserLogin. User actions still re-check and fail
    // with a useful Salesforce error if the admin lacks access.
    return users;
  }
}

// Search users by name, email, or username. An empty term lists standard
// users for browsing without typing: the most recently active ones plus
// recently deactivated ones (so they can be found and reactivated).
export async function searchUsers(searchTerm: string, usernameOrAlias: string): Promise<SalesforceUser[]> {
  try {
    const selectFrom = `
      SELECT Id, Name, Username, Email, Phone, Profile.Name, UserRole.Name,
             IsActive, LastLoginDate, UserType, CreatedDate
      FROM User
    `;

    if (!searchTerm) {
      const [active, inactive] = await Promise.all([
        runSOQL(
          `${selectFrom} WHERE UserType = 'Standard' AND IsActive = true ORDER BY LastLoginDate DESC NULLS LAST LIMIT 50`,
          usernameOrAlias,
        ),
        runSOQL(
          `${selectFrom} WHERE UserType = 'Standard' AND IsActive = false ORDER BY LastLoginDate DESC NULLS LAST LIMIT 25`,
          usernameOrAlias,
        ),
      ]);
      return enrichUsersWithFreezeStatus(
        [...active.records, ...inactive.records] as unknown as SalesforceUser[],
        usernameOrAlias,
      );
    }

    // Escape single quotes and SOQL LIKE wildcards for SOQL
    const escapedTerm = escapeSoqlLike(searchTerm);

    const query = `
      ${selectFrom}
      WHERE (Name LIKE '%${escapedTerm}%'
         OR Email LIKE '%${escapedTerm}%'
         OR Username LIKE '%${escapedTerm}%')
      ORDER BY Name
      LIMIT 50
    `;

    const result = await runSOQL(query, usernameOrAlias);
    return enrichUsersWithFreezeStatus(result.records as unknown as SalesforceUser[], usernameOrAlias);
  } catch (error) {
    throw new Error(`Failed to search users: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Get user login history
export async function getUserLoginHistory(userId: string, usernameOrAlias: string): Promise<LoginHistoryEntry[]> {
  try {
    if (!isSalesforceId(userId)) {
      throw new Error("Invalid user ID");
    }

    const query = `
      SELECT Id, LoginTime, LoginType, Status, SourceIp, Browser, Platform
      FROM LoginHistory
      WHERE UserId = '${userId}'
      ORDER BY LoginTime DESC
      LIMIT 20
    `;

    const result = await runSOQL(query, usernameOrAlias);
    return result.records as unknown as LoginHistoryEntry[];
  } catch (error) {
    // LoginHistory may not be accessible in all orgs
    console.error("Failed to fetch login history:", error);
    return [];
  }
}

async function getUserLoginForFreeze(
  userId: string,
  usernameOrAlias: string,
): Promise<{ id: string; isFrozen: boolean }> {
  if (!isSalesforceId(userId)) {
    throw new Error("Invalid user ID");
  }

  const result = await runSOQL(
    `SELECT Id, IsFrozen FROM UserLogin WHERE UserId = '${userId}' LIMIT 1`,
    usernameOrAlias,
  );
  const userLogin = result.records[0];

  if (!userLogin?.Id) {
    throw new Error("UserLogin record not found");
  }

  return {
    id: String(userLogin.Id),
    isFrozen: Boolean(userLogin.IsFrozen),
  };
}

// Reset a user's password the way Setup's "Reset Password" button does: Salesforce emails the user a link to set
// a new one. Apex System.resetPassword(userId, true) is the documented way. The REST alternative
// (DELETE /sobjects/User/{id}/password) returns the new password to the caller instead, which QuickForce must
// never handle. The result (which holds the temporary password) is discarded inside Apex and never logged.
// Needs the "Author Apex" permission (to run anonymous Apex) and "Reset User Passwords".
export async function resetUserPassword(userId: string, usernameOrAlias: string): Promise<void> {
  if (!isSalesforceId(userId) || !userId.startsWith("005")) {
    throw new Error("Invalid user ID");
  }
  try {
    const conn = await getConnection(usernameOrAlias);
    // userId is checked above (letters and digits only), so it's safe inside the Apex string.
    const result = await conn.tooling.executeAnonymous(`System.resetPassword('${userId}', true);`);
    if (!result.compiled) {
      throw new Error(result.compileProblem || "Salesforce couldn't run the reset");
    }
    if (!result.success) {
      throw new Error(result.exceptionMessage || "Salesforce refused the reset");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const hint = /INSUFFICIENT_ACCESS|not authorized|Author Apex|insufficient privileges/i.test(message)
      ? " Resetting passwords from QuickForce needs the Author Apex and Reset User Passwords permissions."
      : "";
    throw new Error(`Failed to reset password: ${message}.${hint}`.replace("..", "."));
  }
}

// Toggle whether the user can log in without deactivating the User record.
export async function toggleUserFreeze(
  userId: string,
  currentlyFrozen: boolean | undefined,
  usernameOrAlias: string,
): Promise<boolean> {
  try {
    const userLogin = await getUserLoginForFreeze(userId, usernameOrAlias);
    const newStatus = !(currentlyFrozen ?? userLogin.isFrozen);
    const conn = await getConnection(usernameOrAlias);
    const result = await conn.sobject("UserLogin").update({ Id: userLogin.id, IsFrozen: newStatus });
    if (!result.success) {
      throw new Error(result.errors.map((e) => e.message).join(", ") || "Failed to toggle user freeze status");
    }
    return newStatus;
  } catch (error) {
    throw new Error(`Failed to toggle user freeze status: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Toggle the User record's active status. This is separate from freezing login access.
export async function toggleUserActive(
  userId: string,
  currentlyActive: boolean,
  usernameOrAlias: string,
): Promise<boolean> {
  try {
    if (!isSalesforceId(userId)) {
      throw new Error("Invalid user ID");
    }

    const newStatus = !currentlyActive;
    const conn = await getConnection(usernameOrAlias);
    const result = await conn.sobject("User").update({ Id: userId, IsActive: newStatus });
    if (!result.success) {
      throw new Error(result.errors.map((e) => e.message).join(", ") || "Failed to toggle user active status");
    }
    return newStatus;
  } catch (error) {
    throw new Error(`Failed to toggle user active status: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Run SOQL query
export async function runSOQL(query: string, usernameOrAlias: string): Promise<QueryResult> {
  try {
    const conn = await getConnection(usernameOrAlias);
    const result = await conn.query(query);
    return result;
  } catch (error) {
    throw new Error(`Query failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Search using SOSL
export async function searchSalesforce(searchTerm: string, usernameOrAlias: string) {
  try {
    const escapedTerm = escapeSoslSearchTerm(searchTerm);
    if (!escapedTerm) return [];

    const soslQuery = `FIND {${escapedTerm}*} IN ALL FIELDS RETURNING Account(Id, Name), Contact(Id, Name, Email), Opportunity(Id, Name, Amount), Lead(Id, Name, Email, Company), Case(Id, CaseNumber, Subject)`;

    const conn = await getConnection(usernameOrAlias);
    const result = await conn.search(soslQuery);
    return result.searchRecords ?? [];
  } catch (error) {
    throw new Error(`Search failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const ORG_METADATA_KEY = "org-metadata";

// Get metadata for a specific org
export async function getOrgMetadata(username: string): Promise<OrgMetadata | null> {
  try {
    const stored = await LocalStorage.getItem<string>(ORG_METADATA_KEY);
    if (stored) {
      const allMetadata = JSON.parse(stored);
      return allMetadata[username] || null;
    }
  } catch (error) {
    console.error("Failed to get org metadata:", error);
  }
  return null;
}

// Get all org metadata
export async function getAllOrgMetadata(): Promise<Record<string, OrgMetadata>> {
  try {
    const stored = await LocalStorage.getItem<string>(ORG_METADATA_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch (error) {
    console.error("Failed to get all org metadata:", error);
    return {};
  }
}

// Check if scratch org and get expiration
export async function getScratchOrgExpiration(username: string): Promise<Date | null> {
  try {
    const authInfo = await AuthInfo.create({ username });
    const expirationDate = authInfo.getFields().expirationDate;
    return expirationDate ? new Date(expirationDate) : null;
  } catch {
    // Not a scratch org or error getting info
    return null;
  }
}

// Helper to save metadata (shared between Add and Edit)
export async function saveOrgMetadata(username: string, metadata: OrgMetadata) {
  try {
    const stored = await LocalStorage.getItem<string>(ORG_METADATA_KEY);
    const allMetadata = stored ? JSON.parse(stored) : {};

    allMetadata[username] = {
      ...allMetadata[username],
      ...metadata,
    };

    await LocalStorage.setItem(ORG_METADATA_KEY, JSON.stringify(allMetadata));
  } catch (error) {
    console.error("Failed to save metadata", error);
  }
}

// Login to a new org
export async function loginOrg(alias: string, instanceUrl: string): Promise<string> {
  // 1. Run the login command
  const args = ["org", "login", "web", "--instance-url", instanceUrl, "--json"];
  if (alias) {
    args.push("--alias", alias);
  }

  const stdout = await sfCli(args);
  const result = JSON.parse(stdout);

  // 2. Return the username so we can save metadata against it
  return result.result.username;
}

// Set an org as the default target
export async function setAsDefaultOrg(usernameOrAlias: string): Promise<void> {
  try {
    // Try with the username/alias directly first
    await sfCli(["config", "set", "target-org", usernameOrAlias, "--global"]);
  } catch {
    // If that fails, try without --global flag
    try {
      await sfCli(["config", "set", "target-org", usernameOrAlias]);
    } catch (secondError) {
      throw new Error(
        `Failed to set default org: ${secondError instanceof Error ? secondError.message : String(secondError)}`,
      );
    }
  }
}

// ============================================================================
// SOQL Query History & Favorites
// ============================================================================

const QUERY_HISTORY_KEY = "soql-query-history";
const QUERY_FAVORITES_KEY = "soql-query-favorites";
const MAX_QUERY_HISTORY = 50;

export interface SavedQuery {
  id: string;
  query: string;
  label?: string;
  org?: string;
  executedAt: string;
  isFavorite?: boolean;
}

// Add query to history
export async function addQueryToHistory(query: string, org: string, label?: string): Promise<void> {
  try {
    const stored = await LocalStorage.getItem<string>(QUERY_HISTORY_KEY);
    let history: SavedQuery[] = stored ? JSON.parse(stored) : [];

    // Check if query already exists in recent history (avoid duplicates)
    const existingIndex = history.findIndex((h) => h.query === query);
    if (existingIndex !== -1) {
      // Move to top, update timestamp
      const existing = history[existingIndex];
      history.splice(existingIndex, 1);
      history.unshift({
        ...existing,
        label: label ?? existing.label,
        executedAt: new Date().toISOString(),
        org,
      });
    } else {
      // Add new entry
      const newQuery: SavedQuery = {
        id: `query-${Date.now()}`,
        query,
        label,
        org,
        executedAt: new Date().toISOString(),
      };
      history.unshift(newQuery);
    }

    // Limit to MAX_QUERY_HISTORY
    history = history.slice(0, MAX_QUERY_HISTORY);

    await LocalStorage.setItem(QUERY_HISTORY_KEY, JSON.stringify(history));
  } catch (error) {
    console.error("Failed to save query to history:", error);
  }
}

// Get query history
export async function getQueryHistory(): Promise<SavedQuery[]> {
  try {
    const stored = await LocalStorage.getItem<string>(QUERY_HISTORY_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Get query favorites
export async function getQueryFavorites(): Promise<SavedQuery[]> {
  try {
    const stored = await LocalStorage.getItem<string>(QUERY_FAVORITES_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Toggle query favorite
export async function toggleQueryFavorite(queryId: string): Promise<void> {
  try {
    const history = await getQueryHistory();
    const favorites = await getQueryFavorites();

    // Check if already favorited
    const favoriteIndex = favorites.findIndex((f) => f.id === queryId);

    if (favoriteIndex !== -1) {
      // Remove from favorites
      favorites.splice(favoriteIndex, 1);
    } else {
      // Find query in history
      const query = history.find((q) => q.id === queryId);
      if (!query) return;

      // Add to favorites
      favorites.push({ ...query, isFavorite: true });
    }

    await LocalStorage.setItem(QUERY_FAVORITES_KEY, JSON.stringify(favorites));
  } catch (error) {
    console.error("Failed to toggle favorite:", error);
  }
}

// Save query with custom label
export async function saveQueryWithLabel(queryId: string, label: string): Promise<void> {
  try {
    const history = await getQueryHistory();
    const queryIndex = history.findIndex((q) => q.id === queryId);

    if (queryIndex !== -1) {
      history[queryIndex].label = label;
      await LocalStorage.setItem(QUERY_HISTORY_KEY, JSON.stringify(history));

      // Update in favorites if it exists there
      const favorites = await getQueryFavorites();
      const favIndex = favorites.findIndex((f) => f.id === queryId);
      if (favIndex !== -1) {
        favorites[favIndex].label = label;
        await LocalStorage.setItem(QUERY_FAVORITES_KEY, JSON.stringify(favorites));
      }
    }
  } catch (error) {
    console.error("Failed to save query label:", error);
  }
}

// Delete query from history
export async function deleteQueryFromHistory(queryId: string): Promise<void> {
  try {
    const history = await getQueryHistory();
    const filtered = history.filter((q) => q.id !== queryId);
    await LocalStorage.setItem(QUERY_HISTORY_KEY, JSON.stringify(filtered));

    // Also remove from favorites if present
    const favorites = await getQueryFavorites();
    const filteredFavorites = favorites.filter((f) => f.id !== queryId);
    await LocalStorage.setItem(QUERY_FAVORITES_KEY, JSON.stringify(filteredFavorites));
  } catch (error) {
    console.error("Failed to delete query:", error);
  }
}

// ============================================================================
// Setup Quick Links
// ============================================================================

const RECENT_SETUP_PAGES_KEY = "recent-setup-pages";
const PINNED_SETUP_PAGES_KEY = "pinned-setup-pages";
const MAX_RECENT_SETUP_PAGES = 10;

export interface SetupPageAccess {
  pageId: string;
  accessedAt: string;
}

// Track recently accessed setup pages
export async function addToRecentSetupPages(pageId: string): Promise<void> {
  try {
    const stored = await LocalStorage.getItem<string>(RECENT_SETUP_PAGES_KEY);
    let recent: SetupPageAccess[] = stored ? JSON.parse(stored) : [];

    // Remove if already exists
    recent = recent.filter((p) => p.pageId !== pageId);

    // Add to front
    recent.unshift({
      pageId,
      accessedAt: new Date().toISOString(),
    });

    // Limit size
    recent = recent.slice(0, MAX_RECENT_SETUP_PAGES);

    await LocalStorage.setItem(RECENT_SETUP_PAGES_KEY, JSON.stringify(recent));
  } catch (error) {
    console.error("Failed to save recent setup page:", error);
  }
}

// Get recent setup pages
export async function getRecentSetupPages(): Promise<string[]> {
  try {
    const stored = await LocalStorage.getItem<string>(RECENT_SETUP_PAGES_KEY);
    const recent: SetupPageAccess[] = stored ? JSON.parse(stored) : [];
    return recent.map((p) => p.pageId);
  } catch {
    return [];
  }
}

// Get pinned setup pages
export async function getPinnedSetupPages(): Promise<string[]> {
  try {
    const stored = await LocalStorage.getItem<string>(PINNED_SETUP_PAGES_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Toggle pin for setup page
export async function togglePinSetupPage(pageId: string): Promise<void> {
  try {
    const pinned = await getPinnedSetupPages();
    const index = pinned.indexOf(pageId);

    if (index !== -1) {
      pinned.splice(index, 1);
    } else {
      pinned.push(pageId);
    }

    await LocalStorage.setItem(PINNED_SETUP_PAGES_KEY, JSON.stringify(pinned));
  } catch (error) {
    console.error("Failed to toggle pin:", error);
  }
}

// ============================================================================
// Quick Record Creator
// ============================================================================

const RECENT_CREATED_RECORDS_KEY = "recent-created-records";
const MAX_RECENT_RECORDS = 20;

export interface CreatedRecord {
  id: string;
  objectType: string;
  name: string;
  org: string;
  createdAt: string;
}

// Create a Salesforce record
export async function createRecord(
  objectType: string,
  fields: Record<string, string>,
  usernameOrAlias: string,
): Promise<string> {
  try {
    const conn = await getConnection(usernameOrAlias);
    const result = await conn.sobject(objectType).create(fields);

    if (!result.success) {
      throw new Error(result.errors.map((e) => e.message).join(", ") || "Record creation failed");
    }

    return result.id;
  } catch (error) {
    throw new Error(`Failed to create ${objectType}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Track recently created records
export async function addToRecentCreatedRecords(
  recordId: string,
  objectType: string,
  name: string,
  org: string,
): Promise<void> {
  try {
    const stored = await LocalStorage.getItem<string>(RECENT_CREATED_RECORDS_KEY);
    let recent: CreatedRecord[] = stored ? JSON.parse(stored) : [];

    const newRecord: CreatedRecord = {
      id: recordId,
      objectType,
      name,
      org,
      createdAt: new Date().toISOString(),
    };

    recent.unshift(newRecord);
    recent = recent.slice(0, MAX_RECENT_RECORDS);

    await LocalStorage.setItem(RECENT_CREATED_RECORDS_KEY, JSON.stringify(recent));
  } catch (error) {
    console.error("Failed to save recent record:", error);
  }
}

// Get recently created records
export async function getRecentCreatedRecords(): Promise<CreatedRecord[]> {
  try {
    const stored = await LocalStorage.getItem<string>(RECENT_CREATED_RECORDS_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

const PICKLIST_CACHE_KEY = "picklist-cache";
const PICKLIST_TTL_MS = 24 * 60 * 60 * 1000;

interface PicklistCacheEntry {
  fetchedAt: string;
  fields: Record<string, string[]>;
}

// Live picklist values per field, from the object's describe. Cached in
// LocalStorage per org+object for 24h; callers fall back to their own
// defaults when a field is absent.
export async function getPicklistValues(
  objectType: string,
  fieldNames: string[],
  usernameOrAlias: string,
): Promise<Record<string, string[]>> {
  const cacheKey = `${usernameOrAlias}:${objectType}`;

  try {
    const stored = await LocalStorage.getItem<string>(PICKLIST_CACHE_KEY);
    const cache: Record<string, PicklistCacheEntry> = stored ? JSON.parse(stored) : {};
    const entry = cache[cacheKey];

    if (entry && Date.now() - new Date(entry.fetchedAt).getTime() < PICKLIST_TTL_MS) {
      return entry.fields;
    }

    const conn = await getConnection(usernameOrAlias);
    const describe = await conn.sobject(objectType).describe();

    const fields: Record<string, string[]> = {};
    for (const fieldName of fieldNames) {
      const field = describe.fields.find((f) => f.name === fieldName);
      if (field && field.type === "picklist" && field.picklistValues) {
        fields[fieldName] = field.picklistValues.filter((v) => v.active).map((v) => v.value);
      }
    }

    cache[cacheKey] = { fetchedAt: new Date().toISOString(), fields };
    await LocalStorage.setItem(PICKLIST_CACHE_KEY, JSON.stringify(cache));

    return fields;
  } catch {
    return {};
  }
}
