/**
 * Plans a macOS update the way SOFA's update planner does (https://sofa.macadmins.io/updates/): deferral
 * dates, the DDM declarations that enforce an update, and the AutoInstallProductKeys command that installs
 * it overnight. Pure functions without Raycast imports.
 */
import { compareVersions } from "./format";
import { productKeysFor, shortName, universalBuild } from "./normalize";
import { Dataset, Family, ProductKey, Release } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The deferrals shown as a timeline; DDM allows 1 to 90 days. */
export const STANDARD_DEFERRALS = [7, 14, 30, 60, 90];
export const MAX_DEFERRAL_DAYS = 90;

// ---------------------------------------------------------------------------------------------------------
// Deferrals
// ---------------------------------------------------------------------------------------------------------

/** "14", " 30 " → 14, 30; undefined for empty input or 0; throws for anything but a whole number from 1 to 90. */
export function parseDeferral(input: string | number | undefined): number | undefined {
  if (input === undefined || input === "") return undefined;
  const text = String(input).trim();
  if (text === "" || /^(none|no|0)$/i.test(text)) return undefined;
  // Only digits: reading the leading number of "1.9" or "14invalid" would plan with a value nobody typed.
  const days = /^\d+$/.test(text) ? Number(text) : 0;
  if (days < 1 || days > MAX_DEFERRAL_DAYS) {
    throw new Error(`A deferral is a whole number of days from 1 to ${MAX_DEFERRAL_DAYS}.`);
  }
  return days;
}

/** The day a device with that deferral is first offered a release, as ISO date (UTC, like the feed). */
export function deferredUntil(releaseDate: string | undefined, days: number): string | undefined {
  const time = Date.parse(releaseDate ?? "");
  if (Number.isNaN(time)) return undefined;
  return new Date(time + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from now until an ISO date; negative when it has passed. */
export function daysUntil(date: string | undefined, now: Date = new Date()): number | undefined {
  const time = Date.parse(date ?? "");
  if (Number.isNaN(time)) return undefined;
  return Math.ceil((time - now.getTime()) / DAY_MS);
}

export interface DeferralStep {
  days: number;
  /** ISO date */
  date: string;
  /** Days from now; 0 or negative when devices with that deferral already see the release */
  inDays: number;
}

/** When devices with the standard deferrals (and the user's own) see a release. */
export function deferralTimeline(
  release: Pick<Release, "releaseDate">,
  own?: number,
  now = new Date(),
): DeferralStep[] {
  const all = [...new Set([...STANDARD_DEFERRALS, ...(own ? [own] : [])])].sort((a, b) => a - b);
  const steps: DeferralStep[] = [];
  for (const days of all) {
    const date = deferredUntil(release.releaseDate, days);
    if (date) steps.push({ days, date, inDays: daysUntil(date, now) ?? 0 });
  }
  return steps;
}

// ---------------------------------------------------------------------------------------------------------
// Snippets
// ---------------------------------------------------------------------------------------------------------

/** A Date as local "YYYY-MM-DDTHH:MM:SS", the format of TargetLocalDateTime. */
export function localDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** Whether the parts are a real date and time: no 31 February, no hour 24, no second 99. */
function isDateTime([year, month, day, hour, minute, second]: number[]): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    hour < 24 &&
    minute < 60 &&
    second < 60
  );
}

/** "2026-12-20 18:00", "2026-12-20T18:00:00", "2026-12-20" → "2026-12-20T18:00:00"; throws otherwise. */
export function parseDeadline(input: string | undefined): string | undefined {
  const text = (input ?? "").trim();
  if (!text) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (!match || !isDateTime(match.slice(1).map((part) => Number(part ?? 0)))) {
    throw new Error(`"${text}" is not a deadline. Use YYYY-MM-DD or YYYY-MM-DDTHH:MM.`);
  }
  // Without a time the deadline is the evening, not midnight at the start of that day.
  return `${match[1]}-${match[2]}-${match[3]}T${match[4] ?? "18"}:${match[5] ?? "00"}:${match[6] ?? "00"}`;
}

/** The DDM declaration that enforces one version by a local deadline. The MDM adds Identifier and ServerToken. */
export function enforcementDeclaration(options: {
  version: string;
  /** Only for a hardware-specific build */
  build?: string;
  deadline: string;
  detailsUrl?: string;
}): string {
  return JSON.stringify(
    {
      Type: "com.apple.configuration.softwareupdate.enforcement.specific",
      Payload: {
        TargetOSVersion: options.version,
        ...(options.build ? { TargetBuildVersion: options.build } : {}),
        TargetLocalDateTime: options.deadline,
        ...(options.detailsUrl ? { DetailsURL: options.detailsUrl } : {}),
      },
    },
    null,
    2,
  );
}

/**
 * The DDM declaration for deferral and automatic downloads. Defers only the kind of update that is planned
 * (minor updates, or major upgrades): a system deferral would also hold back Safari and XProtect.
 * "Install tonight" needs downloads on.
 */
export function settingsDeclaration(options: { deferralDays?: number; isUpgrade?: boolean }): string {
  const period = options.isUpgrade ? "MajorPeriodInDays" : "MinorPeriodInDays";
  return JSON.stringify(
    {
      Type: "com.apple.configuration.softwareupdate.settings",
      Payload: {
        ...(options.deferralDays ? { Deferrals: { [period]: options.deferralDays } } : {}),
        AutomaticActions: { Download: "AlwaysOn" },
      },
    },
    null,
    2,
  );
}

/**
 * The commands, to run as root, that queue an update for tonight. `-array` replaces the list, which also
 * drops the keys of replaced releases.
 */
export function installTonightCommand(keys: string[]): string {
  return [
    "sudo defaults write /Library/Preferences/com.apple.SoftwareUpdate AutoInstallProductKeys -array \\",
    ...keys.map((key, index) => `  ${key}${index < keys.length - 1 ? " \\" : ""}`),
    "sudo notifyutil -p com.apple.SoftwareUpdate.TriggerBackgroundCheck",
  ].join("\n");
}

/** Commands to check on a Mac what is queued and whether it armed. */
export const CHECK_COMMANDS = [
  "# what's queued",
  "defaults read /Library/Preferences/com.apple.SoftwareUpdate AutoInstallProductKeys",
  "# a pin left by a removed declaration (should not exist without an active one)",
  "defaults read /Library/Preferences/com.apple.SoftwareUpdate ManagedProductMarketingVersion",
  "# did it arm, fire or get canceled?",
  `log show --last 1d --style compact --predicate 'process IN {"softwareupdated","SoftwareUpdateNotificationManager"}' | grep -E 'auto-install-tonight|ARMED|DISARMED|Tonight activity fired'`,
].join("\n");

// ---------------------------------------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------------------------------------

export type StartFrom = "update" | "upgrade";

export interface PlanOptions {
  /** Target version, e.g. "27.3" */
  version: string;
  /** Build to install; the universal build when left out */
  build?: string;
  /** "update": Macs are on the same major version; "upgrade": on the one before */
  startFrom?: StartFrom;
  deferralDays?: number;
  /** Local "YYYY-MM-DDTHH:MM:SS" */
  deadline?: string;
}

export interface UpdatePlan {
  release: Release;
  family: Family;
  build?: string;
  /** Builds of the release with the number of Macs each is for (0 when the feed does not say) */
  builds: { build: string; macs: number }[];
  startFrom: StartFrom;
  /** Which starting points have product keys for this build */
  available: StartFrom[];
  /** Major version the Macs are on, e.g. "27" for an update to 27.3 */
  fromMajor?: string;
  keys: ProductKey[];
  deferralDays?: number;
  /** ISO date on which deferred devices are offered the release */
  visibleOn?: string;
  /** ISO date; see Release.expirationDate */
  installableUntil?: string;
  /** Undefined without a deadline */
  enforcement?: string;
  settings: string;
  /** Undefined when the feed has no product keys for the release */
  installTonight?: string;
  checkCommands: string;
  warnings: string[];
}

/** macOS releases that can be planned, newest major version first. */
export function plannableReleases(dataset: Dataset): Release[] {
  return dataset.families.filter((family) => family.platform === "macos").flatMap((family) => family.releases);
}

function kindOf(startFrom: StartFrom): ProductKey["kind"] {
  return startFrom === "upgrade" ? "major" : "minor";
}

export function buildPlan(dataset: Dataset, options: PlanOptions, now: Date = new Date()): UpdatePlan {
  const families = dataset.families.filter((entry) => entry.platform === "macos");
  const family = families.find((entry) =>
    entry.releases.some((release) => compareVersions(release.version, options.version) === 0),
  );
  const release = family?.releases.find((entry) => compareVersions(entry.version, options.version) === 0);
  if (!family || !release) {
    throw new Error(
      `macOS ${options.version} is not in the SOFA feed. Newest releases: ${families
        .map((entry) => entry.latest.version)
        .join(", ")}.`,
    );
  }

  const builds = (release.allBuilds.length > 0 ? release.allBuilds : release.build ? [release.build] : []).map(
    (build) => ({ build, macs: release.builds.find((entry) => entry.build === build)?.devices.length ?? 0 }),
  );
  builds.sort((a, b) => b.macs - a.macs);
  const build = options.build?.trim() || universalBuild(release);
  if (build && builds.length > 0 && !builds.some((entry) => entry.build === build)) {
    throw new Error(
      `Build ${build} does not belong to macOS ${release.version}. Its builds: ${builds.map((b) => b.build).join(", ")}.`,
    );
  }

  const allKeys = productKeysFor(dataset.productKeys, release.version, build);
  const available = (["update", "upgrade"] as StartFrom[]).filter((start) =>
    allKeys.some((key) => key.kind === kindOf(start)),
  );
  // The request stands when it has keys, and when there are no keys at all to say what is possible.
  const requested = options.startFrom;
  const startFrom =
    requested && (available.length === 0 || available.includes(requested)) ? requested : (available[0] ?? "update");
  // The deferral follows the request, even where only the keys of the other kind can be shown.
  const isUpgrade = (requested ?? startFrom) === "upgrade";
  const keys = allKeys.filter((key) => key.kind === kindOf(startFrom));
  const warnings: string[] = [];

  if (requested && available.length > 0 && !available.includes(requested)) {
    const deferral = options.deferralDays ? ` The deferral settings still apply to ${requested}s.` : "";
    warnings.push(`The feed has no ${requested} keys for this build; showing the ${startFrom} keys.${deferral}`);
  }
  if (!release.isLatest) {
    warnings.push(
      `${shortName(release)} has been replaced by ${family.latest.version}. Product keys of a replaced release never arm; plan ${family.latest.version} instead.`,
    );
  }
  if (keys.length === 0) {
    warnings.push(
      "The feed has no product keys for this release, so there is no install-tonight command. The DDM declarations still apply.",
    );
  }
  const selected = builds.find((entry) => entry.build === build);
  if (builds.length > 1 && selected && selected.macs > 0) {
    warnings.push(
      `Build ${build} is for ${selected.macs} Mac models. Other builds of this release: ${builds
        .filter((entry) => entry.build !== build)
        .map((entry) => `${entry.build} (${entry.macs || "?"})`)
        .join(", ")}.`,
    );
  }

  const visibleOn = options.deferralDays ? deferredUntil(release.releaseDate, options.deferralDays) : undefined;
  if (options.deadline && visibleOn && options.deadline.slice(0, 10) < visibleOn) {
    warnings.push(`The deadline is before the deferral ends (${visibleOn}). A deadline overrides the deferral.`);
  }
  if (
    options.deadline &&
    release.expirationDate &&
    !release.isLatest &&
    options.deadline.slice(0, 10) > release.expirationDate
  ) {
    warnings.push(`The deadline is after ${release.expirationDate}, the last day this release can be installed.`);
  }
  if (options.deadline && Date.parse(options.deadline) < now.getTime()) {
    warnings.push("The deadline is in the past: Macs would install as soon as they receive the declaration.");
  }

  // A build is only named in the declaration when it is not the one most Macs get.
  const isSpecificBuild = build !== undefined && build !== universalBuild(release);
  return {
    release,
    family,
    build,
    builds,
    startFrom,
    available,
    fromMajor: keys[0]?.fromMajor,
    keys,
    deferralDays: options.deferralDays,
    visibleOn,
    installableUntil: release.expirationDate,
    enforcement: options.deadline
      ? enforcementDeclaration({
          version: release.version,
          build: isSpecificBuild ? build : undefined,
          deadline: options.deadline,
          detailsUrl: release.securityInfo,
        })
      : undefined,
    settings: settingsDeclaration({ deferralDays: options.deferralDays, isUpgrade }),
    installTonight: keys.length > 0 ? installTonightCommand(keys.map((key) => key.key)) : undefined,
    checkCommands: CHECK_COMMANDS,
    warnings,
  };
}

/** The whole plan as Markdown, for the detail view and for copying into a ticket. */
export function planMarkdown(plan: UpdatePlan): string {
  const { release } = plan;
  const parts = [`# Update to ${shortName(release)}`];
  if (plan.warnings.length > 0) parts.push(plan.warnings.map((warning) => `> ${warning}`).join("\n>\n"));
  if (plan.enforcement) {
    parts.push("## 1 · DDM: enforce the update", "```json\n" + plan.enforcement + "\n```");
  } else {
    parts.push("## 1 · DDM: enforce the update", "_Set a deadline to get the enforcement declaration._");
  }
  parts.push("## 2 · DDM: deferral and downloads", "```json\n" + plan.settings + "\n```");
  if (plan.installTonight) {
    parts.push("## 3 · Install tonight (run as root)", "```bash\n" + plan.installTonight + "\n```");
  }
  parts.push(`## ${plan.installTonight ? 4 : 3} · Check a Mac`, "```bash\n" + plan.checkCommands + "\n```");
  return parts.join("\n\n");
}
