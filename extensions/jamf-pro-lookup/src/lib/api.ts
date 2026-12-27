/**
 * Read-only Jamf Pro queries built on jamfGet. Every request here is a GET.
 */

import { jamfGet, scrubSecrets, getBaseUrl, JamfError } from "./jamf";
import type {
  ComputerInventory,
  ComputerInventoryPage,
  InventoryExtensionAttribute,
  ClassicNamedRef,
  PolicyScope,
  ComputerHistoryResponse,
  CommandEntry,
  MobileDeviceInventory,
  MobileDeviceInventoryPage,
  GroupsPage,
  ComputerGroupSummary,
  ClassicGroupMember,
  ClassicComputerGroupResponse,
  ClassicMobileGroupMember,
  ClassicMobileDeviceGroupResponse,
  ClassicListItem,
  PoliciesResponse,
  PolicyDetailResponse,
  ConfigurationProfilesResponse,
  ConfigurationProfileDetailResponse,
  UsersResponse,
  UserSummary,
  JamfProInformation,
  ActivationCodeResponse,
} from "./types";

/** A computer list row: only what search, user and recents rows display. */
function projectComputerRow(c: ComputerInventory): ComputerInventory {
  const { general: g, hardware: h, userAndLocation: loc } = c;
  return {
    id: c.id,
    udid: c.udid,
    general: g && {
      name: g.name,
      lastContactTime: g.lastContactTime,
      remoteManagement: { managed: g.remoteManagement?.managed },
      site: g.site && { name: g.site.name },
    },
    hardware: h && { model: h.model, serialNumber: h.serialNumber },
    userAndLocation: loc && { username: loc.username, realname: loc.realname ?? loc.realName },
  };
}

/** A mobile list row: only what search, user and recents rows display. */
function projectMobileRow(d: MobileDeviceInventory): MobileDeviceInventory {
  const { general: g, hardware: h, userAndLocation: loc } = d;
  return {
    mobileDeviceId: d.mobileDeviceId,
    id: d.id,
    deviceType: d.deviceType,
    general: g && {
      displayName: g.displayName,
      udid: g.udid,
      managed: g.managed,
      osVersion: g.osVersion,
      lastInventoryUpdateDate: g.lastInventoryUpdateDate,
    },
    hardware: h && { model: h.model, serialNumber: h.serialNumber },
    userAndLocation: loc && { username: loc.username, realName: loc.realName },
  };
}

/**
 * Mobile detail: only the fields the detail view shows. Leaves out IMEI,
 * ICCID, network addresses, lost-mode messages and the phone number.
 */
function projectMobileDetail(d: MobileDeviceInventory): MobileDeviceInventory {
  const { general: g, hardware: h, userAndLocation: loc, security: sec } = d;
  return {
    ...projectMobileRow(d),
    general: g && {
      displayName: g.displayName,
      udid: g.udid,
      assetTag: g.assetTag,
      siteId: g.siteId,
      lastInventoryUpdateDate: g.lastInventoryUpdateDate,
      osVersion: g.osVersion,
      osBuild: g.osBuild,
      managed: g.managed,
      supervised: g.supervised,
    },
    hardware: h && {
      model: h.model,
      serialNumber: h.serialNumber,
      batteryLevel: h.batteryLevel,
      capacityMb: h.capacityMb,
      availableSpaceMb: h.availableSpaceMb,
      usedSpacePercentage: h.usedSpacePercentage,
    },
    userAndLocation: loc && {
      username: loc.username,
      realName: loc.realName,
      building: loc.building,
      department: loc.department,
      room: loc.room,
    },
    security: sec && {
      activationLockEnabled: sec.activationLockEnabled,
      passcodePresent: sec.passcodePresent,
      passcodeCompliant: sec.passcodeCompliant,
      dataProtected: sec.dataProtected,
      jailBreakDetected: sec.jailBreakDetected,
      lostModeEnabled: sec.lostModeEnabled,
    },
    network: d.network && { currentCarrierNetwork: d.network.currentCarrierNetwork },
    extensionAttributes: d.extensionAttributes?.map((ea) => ({ name: ea.name, value: ea.value })),
  };
}

/** Case-insensitive exact username comparison. */
function sameUser(a: string | undefined, b: string): boolean {
  return (a ?? "").toLowerCase() === b.trim().toLowerCase();
}

/** Numeric id for a URL path; anything else throws rather than reaching Jamf. */
function pathId(id: string | number): string {
  const n = numericId(String(id));
  if (!n) throw new JamfError(`Invalid Jamf Pro id: ${String(id)}`);
  return n;
}

/** Only numeric ids go into unquoted RSQL comparisons. */
function numericId(id: string): string | undefined {
  const s = id.trim();
  return /^\d+$/.test(s) ? s : undefined;
}

/** Sections requested for the search list rows (kept minimal for speed). */
const LIST_SECTIONS = ["GENERAL", "HARDWARE", "OPERATING_SYSTEM", "USER_AND_LOCATION"];

/** Escape a user query for safe embedding inside an RSQL quoted literal. */
function rsqlSafe(q: string): string {
  // Strip double-quotes and backslashes that would break the quoted literal.
  return q.replace(/["\\]/g, "").trim();
}

/** Most buildings or departments a search adds to its filter, per type. */
const MAX_LOCATION_IDS = 25;

export interface LocationMatch {
  /** Building ids whose name matched the query (resolved via /api/v1/buildings). */
  buildingIds?: string[];
  /** Department ids whose name matched the query (via /api/v1/departments). */
  departmentIds?: string[];
}

/**
 * Build an RSQL OR-filter. `,` is OR in RSQL; text fields use `*` wildcards.
 * Text is matched on name / serial / asset tag / username / real name / room.
 * Building & department are matched by numeric id only (the API cannot filter
 * them by name), so callers resolve names → ids first and pass them here.
 * Site is left out because computers-inventory cannot filter by it.
 */
export function buildSearchFilter(query: string, loc: LocationMatch = {}): string | undefined {
  const q = rsqlSafe(query);
  const clauses: string[] = [];
  if (q) {
    const wild = `*${q}*`;
    clauses.push(
      `general.name=="${wild}"`,
      `hardware.serialNumber=="${wild}"`,
      `general.assetTag=="${wild}"`,
      `userAndLocation.username=="${wild}"`,
      `userAndLocation.realname=="${wild}"`,
      `userAndLocation.room=="${wild}"`,
    );
  }
  // Ids are compared unquoted, so only numeric ones are allowed. A short query
  // can match hundreds of locations, so cap them to keep the URL a sane length.
  for (const id of [...new Set(loc.buildingIds ?? [])].slice(0, MAX_LOCATION_IDS)) {
    const n = numericId(id);
    if (n) clauses.push(`userAndLocation.buildingId==${n}`);
  }
  for (const id of [...new Set(loc.departmentIds ?? [])].slice(0, MAX_LOCATION_IDS)) {
    const n = numericId(id);
    if (n) clauses.push(`userAndLocation.departmentId==${n}`);
  }
  if (!clauses.length) return undefined;
  return clauses.join(",");
}

export interface SearchOptions extends LocationMatch {
  /** Only return computers in this site (matched by name). */
  siteName?: string;
}

/** Search results plus whether more matches exist than were returned. */
export interface SearchResult<T> {
  items: T[];
  /** More matches exist than were returned. */
  capped: boolean;
  /** A site search stopped at SITE_SCAN_LIMIT before checking every computer. */
  scanIncomplete?: boolean;
}

/** Rows a search returns. */
export const RESULT_LIMIT = 50;
/** With a site selected, how many computers to scan for matches at most. */
export const SITE_SCAN_LIMIT = 1000;
const SITE_SCAN_PAGE = 200;

/**
 * Search computers via server-side RSQL filter. Returns up to pageSize rows.
 * Results are scrubbed of any secret-bearing fields defensively.
 */
export async function searchComputers(
  query: string,
  opts: SearchOptions = {},
): Promise<SearchResult<ComputerInventory>> {
  const filter = buildSearchFilter(query, {
    buildingIds: opts.buildingIds,
    departmentIds: opts.departmentIds,
  });
  if (!filter) return { items: [], capped: false };
  const fetchPage = (page: number, size: number) =>
    jamfGet<ComputerInventoryPage>("/api/v1/computers-inventory", {
      section: LIST_SECTIONS,
      "page-size": size,
      page,
      // id breaks ties so paging never repeats or skips same-named computers.
      sort: "general.name:asc,id:asc",
      filter,
    });

  if (!opts.siteName) {
    const page = await fetchPage(0, RESULT_LIMIT);
    const items = scrubSecrets(page.results ?? []).map(projectComputerRow);
    return { items, capped: (page.totalCount ?? items.length) > items.length };
  }

  // computers-inventory can't filter by site, so scan pages and filter here,
  // up to SITE_SCAN_LIMIT computers.
  const matches: ComputerInventory[] = [];
  let scanned = 0;
  let total = Infinity;
  for (let page = 0; scanned < Math.min(total, SITE_SCAN_LIMIT); page++) {
    const res = await fetchPage(page, SITE_SCAN_PAGE);
    const rows = scrubSecrets(res.results ?? []).map(projectComputerRow);
    total = res.totalCount ?? scanned + rows.length;
    scanned += rows.length;
    matches.push(...rows.filter((c) => c.general?.site?.name === opts.siteName));
    if (rows.length < SITE_SCAN_PAGE || matches.length > RESULT_LIMIT) break;
  }
  return {
    items: matches.slice(0, RESULT_LIMIT),
    capped: matches.length > RESULT_LIMIT,
    scanIncomplete: scanned < total,
  };
}

/** Most recently checked-in computers (no query) — the empty-search fallback. */
export async function getRecentComputers(limit = 15): Promise<ComputerInventory[]> {
  const page = await jamfGet<ComputerInventoryPage>("/api/v1/computers-inventory", {
    section: LIST_SECTIONS,
    "page-size": limit,
    page: 0,
    sort: "general.lastContactTime:desc",
  });
  return scrubSecrets(page.results ?? []).map(projectComputerRow);
}

/* ── Server info ─────────────────────────────────────────────────────────── */

/** Jamf Pro version string. Any valid token; no special privilege. */
export async function getJamfProVersion(): Promise<string | undefined> {
  const res = await jamfGet<{ version?: string }>("/api/v1/jamf-pro-version");
  return res.version;
}

/** Feature-flag booleans (v2 endpoint; no counts/version/expiry here). */
export async function getJamfProInformation(): Promise<JamfProInformation> {
  const info = await jamfGet<JamfProInformation>("/api/v2/jamf-pro-information");
  return {
    vppTokenEnabled: info.vppTokenEnabled,
    depAccountEnabled: info.depAccountEnabled,
    patchEnabled: info.patchEnabled,
    ssoSamlEnabled: info.ssoSamlEnabled,
    smtpEnabled: info.smtpEnabled,
    cloudDeploymentsEnabled: info.cloudDeploymentsEnabled,
  };
}

/** Organization name from the Classic activation code (never the code itself). */
export async function getActivationOrganization(): Promise<string | undefined> {
  const res = await jamfGet<ActivationCodeResponse>("/JSSResource/activationcode");
  return res.activation_code?.organization_name ?? res.organization_name;
}

/** Total mobile device count. */
export async function getMobileDeviceCount(): Promise<number> {
  const page = await jamfGet<MobileDeviceInventoryPage>("/api/v2/mobile-devices/detail", {
    "page-size": 1,
    page: 0,
  });
  return page.totalCount ?? 0;
}

/** Total computer count. */
export async function getComputerCount(): Promise<number> {
  const page = await jamfGet<ComputerInventoryPage>("/api/v1/computers-inventory", {
    section: "GENERAL",
    "page-size": 1,
    page: 0,
  });
  return page.totalCount ?? 0;
}

/** Managed (Jamf-controlled) computer count, via the remoteManagement filter. */
export async function getManagedComputerCount(): Promise<number> {
  const page = await jamfGet<ComputerInventoryPage>("/api/v1/computers-inventory", {
    section: "GENERAL",
    "page-size": 1,
    page: 0,
    filter: "general.remoteManagement.managed==true",
  });
  return page.totalCount ?? 0;
}

/** Smart/static group tallies for computers and mobile devices. */
export interface GroupCounts {
  computerSmart: number;
  computerStatic: number;
  mobileSmart: number;
  mobileStatic: number;
}

/**
 * Every group (computer and mobile, smart and static) from /api/v1/groups,
 * following pagination so large tenants aren't cut off at one page.
 */
async function getAllGroups(): Promise<GroupsPage["results"]> {
  const PAGE_SIZE = 2000;
  const all: GroupsPage["results"] = [];
  for (let page = 0; ; page++) {
    const res = await jamfGet<GroupsPage>("/api/v1/groups", {
      "page-size": PAGE_SIZE,
      page,
      sort: "groupName:asc",
    });
    const results = res.results ?? [];
    all.push(...results);
    const total = res.totalCount ?? all.length;
    if (results.length < PAGE_SIZE || all.length >= total) return all;
  }
}

/** Count all groups with one paged walk, split by type and smart/static. */
export async function getGroupCounts(): Promise<GroupCounts> {
  const counts: GroupCounts = {
    computerSmart: 0,
    computerStatic: 0,
    mobileSmart: 0,
    mobileStatic: 0,
  };
  for (const g of await getAllGroups()) {
    const type = (g.groupType ?? "").toUpperCase();
    if (type === "COMPUTER") {
      if (g.smart) counts.computerSmart++;
      else counts.computerStatic++;
    } else if (type === "MOBILE") {
      if (g.smart) counts.mobileSmart++;
      else counts.mobileStatic++;
    }
  }
  return counts;
}

/** Count of all policies (Classic catalog). */
export async function getPolicyCount(): Promise<number> {
  return (await getPolicies()).length;
}

/** Count of all macOS configuration profiles (Classic catalog). */
export async function getConfigurationProfileCount(): Promise<number> {
  return (await getConfigurationProfiles()).length;
}

/** Count of all inventory users (Classic catalog). */
export async function getUserCount(): Promise<number> {
  return (await getUsers()).length;
}

/** Inventory sections the computer detail view renders. */
const DETAIL_SECTIONS = [
  "GENERAL",
  "HARDWARE",
  "OPERATING_SYSTEM",
  "SECURITY",
  "DISK_ENCRYPTION",
  "USER_AND_LOCATION",
  "GROUP_MEMBERSHIPS",
  "CONFIGURATION_PROFILES",
  "PURCHASING",
  "EXTENSION_ATTRIBUTES",
];

/**
 * Reduce a computer record to the fields the detail view and health flags use,
 * so local accounts, network addresses, purchasing data and the like never
 * reach Raycast's on-disk cache.
 */
function projectComputerDetail(c: ComputerInventory): ComputerInventory {
  const { general: g, hardware: h, operatingSystem: os, security: sec } = c;
  const disk = c.diskEncryption;
  const loc = c.userAndLocation;
  // Jamf files each EA under the section its inventory display setting names,
  // so gather them from every section into one de-duplicated list.
  const seen = new Set<string>();
  const allEas = [c, g, h, os, loc, (c as { purchasing?: object }).purchasing]
    .flatMap((part) => (part as { extensionAttributes?: InventoryExtensionAttribute[] })?.extensionAttributes ?? [])
    .filter((ea) => {
      const key = ea.definitionId ?? ea.name ?? "";
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((ea) => ({ name: ea.name, values: ea.values }));
  return {
    id: c.id,
    udid: c.udid,
    general: g && {
      name: g.name,
      assetTag: g.assetTag,
      lastContactTime: g.lastContactTime,
      reportDate: g.reportDate,
      remoteManagement: { managed: g.remoteManagement?.managed },
      supervised: g.supervised,
      mdmCapable: { capable: g.mdmCapable?.capable },
      site: g.site && { name: g.site.name },
    },
    hardware: h && {
      model: h.model,
      serialNumber: h.serialNumber,
      processorType: h.processorType,
      appleSilicon: h.appleSilicon,
      totalRamMegabytes: h.totalRamMegabytes,
    },
    operatingSystem: os && {
      name: os.name,
      version: os.version,
      build: os.build,
      fileVault2Status: os.fileVault2Status,
    },
    security: sec && {
      sipStatus: sec.sipStatus,
      gatekeeperStatus: sec.gatekeeperStatus,
      activationLockEnabled: sec.activationLockEnabled,
      firewallEnabled: sec.firewallEnabled,
    },
    diskEncryption: disk && {
      individualRecoveryKeyValidityStatus: disk.individualRecoveryKeyValidityStatus,
      bootPartitionEncryptionDetails: {
        partitionFileVault2State: disk.bootPartitionEncryptionDetails?.partitionFileVault2State,
      },
    },
    userAndLocation: loc && {
      username: loc.username,
      realname: loc.realname ?? loc.realName,
      buildingId: loc.buildingId,
      departmentId: loc.departmentId,
      room: loc.room,
    },
    extensionAttributes: allEas,
    groupMemberships: c.groupMemberships?.map((m) => ({
      groupId: m.groupId,
      groupName: m.groupName,
      smartGroup: m.smartGroup,
    })),
    configurationProfiles: c.configurationProfiles?.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      profileIdentifier: p.profileIdentifier,
      removable: p.removable,
    })),
  };
}

/** Inventory detail for one computer, limited to the sections and fields shown. */
export async function getComputerDetail(id: string): Promise<ComputerInventory> {
  const detail = await jamfGet<ComputerInventory>(`/api/v1/computers-inventory/${pathId(id)}`, {
    section: DETAIL_SECTIONS,
  });
  return projectComputerDetail(scrubSecrets(detail));
}

/**
 * Read-only MDM command queue via the classic computerhistory endpoint.
 * Returns a flat, display-oriented list. Never flushes or sends anything.
 */
export async function getCommandQueue(id: string): Promise<{
  pending: CommandEntry[];
  failed: CommandEntry[];
  completed: CommandEntry[];
}> {
  const res = await jamfGet<ComputerHistoryResponse>(`/JSSResource/computerhistory/id/${pathId(id)}/subset/Commands`);
  const cmds = res.computer_history?.commands ?? {};
  // Keep what the queue shows; drops the issuing admin's username and the like.
  const slim = (list?: CommandEntry[]) =>
    scrubSecrets(list ?? []).map((c) => ({ name: c.name, status: c.status, issued: c.issued }));
  return {
    pending: slim(cmds.pending),
    failed: slim(cmds.failed),
    completed: slim(cmds.completed).slice(0, 25), // cap noisy completed history
  };
}

/** Deep-link to the computer's record in the Jamf Pro console. */
export function computerConsoleUrl(id: string): string {
  return `${getBaseUrl()}/computers.html?id=${encodeURIComponent(String(id))}&o=r`;
}

/** Deep-link to a computer group in the console (smart vs static differ). */
export function computerGroupConsoleUrl(id: string, smart: boolean): string {
  const page = smart ? "smartComputerGroups.html" : "staticComputerGroups.html";
  return `${getBaseUrl()}/${page}?id=${encodeURIComponent(String(id))}&o=r`;
}

/**
 * List computer groups (smart + static) with member counts, via the unified
 * GET /api/v1/groups. Filtered to COMPUTER groups; MOBILE groups are excluded.
 */
export async function getComputerGroups(): Promise<ComputerGroupSummary[]> {
  return (await getAllGroups())
    .filter((g) => (g.groupType ?? "").toUpperCase() === "COMPUTER")
    .map((g) => ({
      id: String(g.groupJamfProId ?? ""),
      name: g.groupName ?? "",
      smart: !!g.smart,
      membershipCount: g.membershipCount,
    }))
    .filter((g) => g.id && g.name);
}

/**
 * Member computers of a group via the classic endpoint (works for smart AND
 * static). Returns lightweight rows; the member `id` feeds computers-inventory-
 * detail for the full drill-in.
 */
export async function getComputerGroupMembers(id: string): Promise<ClassicGroupMember[]> {
  const res = await jamfGet<ClassicComputerGroupResponse>(`/JSSResource/computergroups/id/${pathId(id)}`);
  const members = scrubSecrets(res.computer_group?.computers ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    serial_number: m.serial_number,
  }));
  // The classic payload has no username; enrich from inventory (batched by id).
  // If that lookup fails, still show the members, flagged so the UI says the
  // user is unknown rather than unassigned.
  const users = await getComputerUsersByIds(members.map((m) => String(m.id ?? ""))).catch(() => undefined);
  if (!users) return members.map((m) => ({ ...m, userLookupFailed: true }));
  return members.map((m) => {
    const u = users.get(String(m.id ?? ""));
    return { ...m, username: u?.username, realName: u?.realName };
  });
}

/**
 * Resolve id → assigned user for a set of computer ids via computers-inventory
 * (USER_AND_LOCATION only). Batched with an RSQL OR-filter to keep URLs sane;
 * up to four batches run at once. Read-only. Missing ids simply don't appear in the map.
 */
async function getComputerUsersByIds(ids: string[]): Promise<Map<string, { username?: string; realName?: string }>> {
  const unique = [...new Set(ids.map(numericId).filter((s): s is string => !!s))];
  const CHUNK = 100;
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += CHUNK) chunks.push(unique.slice(i, i + CHUNK));

  // A few batches at a time, so large groups don't trip Jamf's rate limit.
  const CONCURRENCY = 4;
  const pages: ComputerInventoryPage[] = [];
  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const wave = chunks.slice(i, i + CONCURRENCY).map((chunk) =>
      jamfGet<ComputerInventoryPage>("/api/v1/computers-inventory", {
        section: "USER_AND_LOCATION",
        "page-size": chunk.length,
        page: 0,
        filter: chunk.map((cid) => `id==${cid}`).join(","),
      }),
    );
    pages.push(...(await Promise.all(wave)));
  }

  const map = new Map<string, { username?: string; realName?: string }>();
  for (const page of pages) {
    for (const c of scrubSecrets(page.results ?? [])) {
      const loc = c.userAndLocation;
      map.set(String(c.id), {
        username: loc?.username,
        realName: loc?.realname ?? loc?.realName,
      });
    }
  }
  return map;
}

/** Scope targets and exclusions, as id + name only (limitations are dropped). */
function projectScope(scope?: PolicyScope): PolicyScope | undefined {
  if (!scope) return undefined;
  const refs = (list?: ClassicNamedRef[]) => list?.map((r) => ({ id: r.id, name: r.name }));
  const ex = scope.exclusions;
  return {
    all_computers: scope.all_computers,
    all_jss_users: scope.all_jss_users,
    computers: refs(scope.computers),
    computer_groups: refs(scope.computer_groups),
    buildings: refs(scope.buildings),
    departments: refs(scope.departments),
    jss_users: refs(scope.jss_users),
    jss_user_groups: refs(scope.jss_user_groups),
    exclusions: ex && {
      computers: refs(ex.computers),
      computer_groups: refs(ex.computer_groups),
      buildings: refs(ex.buildings),
      departments: refs(ex.departments),
      jss_users: refs(ex.jss_users),
      jss_user_groups: refs(ex.jss_user_groups),
    },
  };
}

/* ── Policies (Classic API, read-only catalog) ──────────────────────────────── */

/** List all policies (id + name). Classic returns the full array, no paging. */
export async function getPolicies(): Promise<ClassicListItem[]> {
  const res = await jamfGet<PoliciesResponse>("/JSSResource/policies");
  return (res.policies ?? []).map((p) => ({ id: p.id, name: p.name }));
}

/**
 * Policy detail, reduced to what the UI shows. The full record can hold script
 * parameters, run commands and account settings that often contain secrets, so
 * everything else is dropped before it reaches the UI or the cache.
 */
export async function getPolicyDetail(id: string): Promise<PolicyDetailResponse["policy"]> {
  const res = await jamfGet<PolicyDetailResponse>(`/JSSResource/policies/id/${pathId(id)}`);
  const p = res.policy ?? {};
  const g = p.general;
  return scrubSecrets({
    general: g && {
      name: g.name,
      enabled: g.enabled,
      frequency: g.frequency,
      category: g.category && { name: g.category.name },
      trigger_checkin: g.trigger_checkin,
      trigger_startup: g.trigger_startup,
      trigger_login: g.trigger_login,
      trigger_logout: g.trigger_logout,
      trigger_network_state_changed: g.trigger_network_state_changed,
      trigger_enrollment_complete: g.trigger_enrollment_complete,
      trigger_other: g.trigger_other,
    },
    scope: projectScope(p.scope),
    self_service: { use_for_self_service: p.self_service?.use_for_self_service },
    package_configuration: {
      packages: (p.package_configuration?.packages ?? []).map((pkg) => ({ name: pkg.name })),
    },
    scripts: (p.scripts ?? []).map((s) => ({ name: s.name })),
  });
}

/** Deep-link to a policy record in the console. */
export function policyConsoleUrl(id: string | number): string {
  return `${getBaseUrl()}/policies.html?id=${encodeURIComponent(String(id))}&o=r`;
}

/* ── macOS configuration profiles (Classic API, read-only catalog) ──────────── */

/** List all macOS configuration profiles (id + name). */
export async function getConfigurationProfiles(): Promise<ClassicListItem[]> {
  const res = await jamfGet<ConfigurationProfilesResponse>("/JSSResource/osxconfigurationprofiles");
  return (res.os_x_configuration_profiles ?? []).map((p) => ({ id: p.id, name: p.name }));
}

/**
 * Config-profile detail, reduced to what the UI shows. The raw `payloads`
 * plist can embed Wi-Fi or VPN passwords; it's dropped with everything else.
 */
export async function getConfigurationProfileDetail(
  id: string,
): Promise<ConfigurationProfileDetailResponse["os_x_configuration_profile"]> {
  const res = await jamfGet<ConfigurationProfileDetailResponse>(
    `/JSSResource/osxconfigurationprofiles/id/${pathId(id)}`,
  );
  const p = res.os_x_configuration_profile ?? {};
  const g = p.general;
  return scrubSecrets({
    general: g && {
      name: g.name,
      description: g.description,
      category: g.category && { name: g.category.name },
      distribution_method: g.distribution_method,
      user_removable: g.user_removable,
      level: g.level,
      uuid: g.uuid,
      redeploy_on_update: g.redeploy_on_update,
    },
    scope: projectScope(p.scope),
  });
}

/** Deep-link to a macOS configuration profile record (note the exact casing). */
export function configurationProfileConsoleUrl(id: string | number): string {
  return `${getBaseUrl()}/OSXConfigurationProfiles.html?id=${encodeURIComponent(String(id))}&o=r`;
}

/* ── Users (Classic catalog + inventory-filter device lookup) ────────────────── */

/** List inventory users (username + id). Classic returns the full array. */
export async function getUsers(): Promise<UserSummary[]> {
  const res = scrubSecrets(await jamfGet<UsersResponse>("/JSSResource/users"));
  return (res.users ?? [])
    .map((entry) => entry.user ?? entry) // normalize {user:{…}} vs {…}
    .map((u) => ({ id: String(u.id ?? ""), name: u.name ?? "" }))
    .filter((u) => u.id && u.name);
}

/** Computers assigned to a user (exact username match on live inventory). */
export async function getComputersForUser(username: string): Promise<ComputerInventory[]> {
  const u = rsqlSafe(username);
  if (!u) return [];
  const page = await jamfGet<ComputerInventoryPage>("/api/v1/computers-inventory", {
    section: LIST_SECTIONS,
    "page-size": 200,
    page: 0,
    sort: "general.name:asc",
    filter: `userAndLocation.username=="${u}"`,
  });
  // `*` is a wildcard in RSQL even inside quotes, so keep exact matches only.
  return scrubSecrets(page.results ?? [])
    .map(projectComputerRow)
    .filter((c) => sameUser(c.userAndLocation?.username, username));
}

/** Mobile devices assigned to a user (exact username match). */
export async function getMobileDevicesForUser(username: string): Promise<MobileDeviceInventory[]> {
  const u = rsqlSafe(username);
  if (!u) return [];
  const page = await jamfGet<MobileDeviceInventoryPage>("/api/v2/mobile-devices/detail", {
    section: MOBILE_LIST_SECTIONS,
    "page-size": 200,
    page: 0,
    sort: "displayName:asc",
    filter: `username=="${u}"`,
  });
  return scrubSecrets(page.results ?? [])
    .map(projectMobileRow)
    .filter((d) => sameUser(d.userAndLocation?.username, username));
}

/** Deep-link to a user record in the console (undocumented but standard pattern). */
export function userConsoleUrl(id: string | number): string {
  return `${getBaseUrl()}/users.html?id=${encodeURIComponent(String(id))}&o=r`;
}

/* ── Mobile device groups (list via /api/v1/groups, members via classic) ────── */

/** List mobile device groups (smart + static) with member counts. */
export async function getMobileDeviceGroups(): Promise<ComputerGroupSummary[]> {
  return (await getAllGroups())
    .filter((g) => (g.groupType ?? "").toUpperCase() === "MOBILE")
    .map((g) => ({
      id: String(g.groupJamfProId ?? ""),
      name: g.groupName ?? "",
      smart: !!g.smart,
      membershipCount: g.membershipCount,
    }))
    .filter((g) => g.id && g.name);
}

/** Member devices of a mobile group via the classic endpoint (smart AND static). */
export async function getMobileDeviceGroupMembers(id: string): Promise<ClassicMobileGroupMember[]> {
  const res = await jamfGet<ClassicMobileDeviceGroupResponse>(`/JSSResource/mobiledevicegroups/id/${pathId(id)}`);
  const raw = res.mobile_device_group?.mobile_devices ?? [];
  // Normalize {mobile_device:{…}} vs {…}.
  return scrubSecrets(raw.map((m) => m.mobile_device ?? m)).map((m) => ({
    id: m.id,
    name: m.name,
    serial_number: m.serial_number,
    udid: m.udid,
  }));
}

/** Deep-link to a mobile device group in the console (smart vs static differ). */
export function mobileDeviceGroupConsoleUrl(id: string, smart: boolean): string {
  const page = smart ? "smartMobileDeviceGroups.html" : "staticMobileDeviceGroups.html";
  return `${getBaseUrl()}/${page}?id=${encodeURIComponent(String(id))}&o=r`;
}

/* ── Mobile devices ─────────────────────────────────────────────────────────
 * Search + detail both use GET /api/v2/mobile-devices/detail (the sectioned,
 * RSQL-filterable endpoint). The plain /mobile-devices list has no filter.
 * RSQL selectors are FLAT (displayName/serialNumber/…), even though the
 * response body nests fields under general/hardware/userAndLocation.
 */

const MOBILE_LIST_SECTIONS = ["GENERAL", "HARDWARE", "USER_AND_LOCATION"];
const MOBILE_DETAIL_SECTIONS = [
  "GENERAL",
  "HARDWARE",
  "USER_AND_LOCATION",
  "SECURITY",
  "NETWORK",
  "EXTENSION_ATTRIBUTES",
];

/** Numeric id of a mobile device result (body uses mobileDeviceId; fall back to id). */
export function mobileDeviceId(d: MobileDeviceInventory): string {
  return String(d.mobileDeviceId ?? d.id ?? "");
}

/** RSQL OR-filter over the flat mobile selectors. */
export function buildMobileSearchFilter(query: string): string | undefined {
  const q = rsqlSafe(query);
  if (!q) return undefined;
  const wild = `*${q}*`;
  return [
    `displayName=="${wild}"`,
    `serialNumber=="${wild}"`,
    `assetTag=="${wild}"`,
    `udid=="${wild}"`,
    `username=="${wild}"`,
  ].join(",");
}

/** Search iPhones/iPads/Apple TVs. Returns up to pageSize rows, scrubbed. */
export async function searchMobileDevices(query: string): Promise<SearchResult<MobileDeviceInventory>> {
  const filter = buildMobileSearchFilter(query);
  if (!filter) return { items: [], capped: false };
  const page = await jamfGet<MobileDeviceInventoryPage>("/api/v2/mobile-devices/detail", {
    section: MOBILE_LIST_SECTIONS,
    "page-size": RESULT_LIMIT,
    page: 0,
    sort: "displayName:asc",
    filter,
  });
  const items = scrubSecrets(page.results ?? []).map(projectMobileRow);
  return { items, capped: (page.totalCount ?? items.length) > items.length };
}

/**
 * Full sectioned detail for one mobile device. There is no per-id sectioned
 * endpoint, so we filter the collection by mobileDeviceId and take the first.
 */
export async function getMobileDeviceDetail(id: string): Promise<MobileDeviceInventory | undefined> {
  const page = await jamfGet<MobileDeviceInventoryPage>("/api/v2/mobile-devices/detail", {
    section: MOBILE_DETAIL_SECTIONS,
    "page-size": 1,
    page: 0,
    filter: `mobileDeviceId==${numericId(id) ?? "0"}`,
  });
  const result = (page.results ?? [])[0];
  return result ? projectMobileDetail(scrubSecrets(result)) : undefined;
}

/** Most recently inventoried mobile devices (no query) — empty-search fallback. */
export async function getRecentMobileDevices(limit = 15): Promise<MobileDeviceInventory[]> {
  const page = await jamfGet<MobileDeviceInventoryPage>("/api/v2/mobile-devices/detail", {
    section: MOBILE_LIST_SECTIONS,
    "page-size": limit,
    page: 0,
    sort: "lastInventoryUpdateDate:desc", // flat selector — dotted form 400s
  });
  return scrubSecrets(page.results ?? []).map(projectMobileRow);
}

/** Deep-link to the mobile-device record in the Jamf Pro console. */
export function mobileDeviceConsoleUrl(id: string): string {
  return `${getBaseUrl()}/mobileDevices.html?id=${encodeURIComponent(String(id))}&o=r`;
}
