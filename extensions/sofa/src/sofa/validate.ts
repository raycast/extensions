/**
 * Checks that a download has the shape the extension reads, so a malformed one is rejected before it replaces
 * the cached copy. Fields that are not read are not checked. Pure functions without Raycast imports.
 */
import { RawFeed, RawSummary } from "./types";

type Check = (value: unknown) => boolean;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const string: Check = (value) => typeof value === "string";
const number: Check = (value) => typeof value === "number";
/** Missing and null are fine: the code reads such fields with ?? and ?., and the real feeds contain nulls. */
const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || value === null || check(value);
const arrayOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const recordOf =
  (check: Check): Check =>
  (value) =>
    isObject(value) && Object.values(value).every(check);
/** An object whose listed fields are all optional. */
const object =
  (fields: Record<string, Check> = {}): Check =>
  (value) =>
    isObject(value) && Object.entries(fields).every(([name, check]) => optional(check)(value[name]));
const stringFields = (...names: string[]) => Object.fromEntries(names.map((name) => [name, string]));
const strings = arrayOf(string);

const release = object({
  ...stringFields("ProductVersion", "UpdateName", "ProductName", "Build", "ReleaseDate", "ExpirationDate"),
  ...stringFields("SecurityInfo", "SecurityInfoContext", "DeviceScope"),
  DaysSincePreviousRelease: number,
  AllBuilds: strings,
  SupportedDevices: strings,
  ActivelyExploitedCVEs: strings,
  Builds: arrayOf(object({ Build: string, SupportedDevices: strings })),
  CVEs: recordOf(optional(object())),
  Advisory: object(stringFields("Severity", "URL")),
  UpdateSummary: object(stringFields("Priority", "Summary", "Recommendation")),
});
const families = arrayOf(
  object({ ...stringFields("OSVersion", "AppVersion"), Latest: release, SecurityReleases: arrayOf(release) }),
);
const cveDetail = object({
  Apple: object(stringFields("Component", "Impact", "Description", "AvailableFor", "ExploitedStatement")),
  KEV: object(stringFields("DateAdded", "DueDate", "KnownRansomwareCampaignUse", "VendorProject", "Product")),
});
const installer = object({ ...stringFields("Title", "Version", "Build", "URL", "PostingDate"), Size: number });

const feedShape = object({
  LastCheck: string,
  OSVersions: families,
  AppVersions: families,
  Models: recordOf(object({ MarketingName: string, SupportedOS: strings })),
  Devices: recordOf(object(stringFields("DeviceID", "MarketingName"))),
  CVEDetails: recordOf(cveDetail),
  XProtectPlistConfigData: object(),
  XProtectPayloads: object(),
  ProductKeys: recordOf(object({ Update: strings, Upgrade: strings, BackgroundSecurityImprovement: strings })),
  InstallationApps: object({
    LatestUMA: installer,
    AllPreviousUMA: arrayOf(installer),
    LatestMacIPSW: object(stringFields("MacOSIPSWURL", "MacOSIPSWBuild", "MacOSIPSWVersion")),
  }),
});
const summaryShape = object({ Betas: recordOf(optional(object(stringFields("Version", "Build", "Released")))) });

export function isValidFeed(feed: unknown): feed is RawFeed {
  // Without a list of versions there is nothing to show.
  return isObject(feed) && Array.isArray(feed.OSVersions ?? feed.AppVersions) && feedShape(feed);
}

export function isValidSummary(summary: unknown): summary is RawSummary {
  return summaryShape(summary);
}
