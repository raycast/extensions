/**
 * Types for the SOFA v2 feeds (https://sofa.macadmins.io) and for the normalized data the commands work with.
 * The raw types only list the fields the extension reads; everything is optional because the feeds differ
 * between platforms (Safari has no builds, only macOS has models and installers).
 */

export type PlatformId = "macos" | "ios" | "safari" | "tvos" | "watchos" | "visionos";

// ---------------------------------------------------------------------------------------------------------
// Raw feed
// ---------------------------------------------------------------------------------------------------------

export interface RawCveFlags {
  NISTURL?: string;
  ActivelyExploited?: boolean;
  InKEV?: boolean;
  AppleExploitationNotes?: string;
}

export interface RawRelease {
  UpdateName?: string;
  ProductName?: string;
  ProductVersion?: string;
  Build?: string;
  AllBuilds?: string[];
  ReleaseDate?: string;
  ExpirationDate?: string;
  SecurityInfo?: string;
  SecurityInfoContext?: string;
  Advisory?: { Severity?: string; URL?: string };
  SupportedDevices?: string[];
  CVEs?: Record<string, RawCveFlags | null>;
  ActivelyExploitedCVEs?: string[];
  UniqueCVEsCount?: number;
  DaysSincePreviousRelease?: number;
  DeviceScope?: string;
  UpdateSummary?: { Priority?: string; Summary?: string; Recommendation?: string };
  Builds?: { Build?: string; SupportedDevices?: string[] }[];
}

export interface RawFamily {
  /** OS feeds */
  OSVersion?: string;
  /** Safari feed */
  AppVersion?: string;
  Latest?: RawRelease;
  SecurityReleases?: RawRelease[];
}

export interface RawCveDetail {
  Exploited?: boolean;
  ExploitedSources?: string[];
  Apple?: {
    Advisory?: string;
    Component?: string;
    Impact?: string;
    Description?: string;
    AvailableFor?: string;
    ExploitedStatement?: string;
  };
  KEV?: {
    DateAdded?: string;
    DueDate?: string;
    KnownRansomwareCampaignUse?: string;
    VendorProject?: string;
    Product?: string;
  };
}

export interface RawInstaller {
  Title?: string;
  Version?: string;
  Build?: string;
  URL?: string;
  PostingDate?: string;
  Size?: number;
}

export interface RawFeed {
  UpdateHash?: string;
  LastCheck?: string;
  OSVersions?: RawFamily[];
  AppVersions?: RawFamily[];
  /** macOS only: model identifier → supported OS names */
  Models?: Record<string, { MarketingName?: string; SupportedOS?: string[] }>;
  /** macOS: board ID → model identifier. Other platforms: device identifier → name. */
  Devices?: Record<string, { DeviceID?: string; MarketingName?: string }>;
  CVEDetails?: Record<string, RawCveDetail>;
  XProtectPlistConfigData?: Record<string, string>;
  XProtectPayloads?: Record<string, string>;
  InstallationApps?: {
    LatestUMA?: RawInstaller;
    AllPreviousUMA?: RawInstaller[];
    LatestMacIPSW?: {
      MacOSIPSWURL?: string;
      MacOSIPSWBuild?: string;
      MacOSIPSWVersion?: string;
    };
  };
}

export type RawFeeds = Partial<Record<PlatformId, RawFeed>>;

// ---------------------------------------------------------------------------------------------------------
// Normalized data
// ---------------------------------------------------------------------------------------------------------

export interface CveRef {
  id: string;
  exploited: boolean;
  inKev: boolean;
}

export interface Release {
  /** Unique across all platforms */
  key: string;
  platform: PlatformId;
  /** Display name of the major version, e.g. "macOS Golden Gate 27" */
  family: string;
  /** "macOS Golden Gate 27.2.1" */
  name: string;
  version: string;
  build?: string;
  allBuilds: string[];
  /** Build → devices it is for; only filled where a release has device-specific builds */
  builds: { build: string; devices: string[] }[];
  releaseDate?: string;
  expirationDate?: string;
  securityInfo?: string;
  context?: string;
  severity?: string;
  priority?: string;
  summary?: string;
  recommendation?: string;
  cves: CveRef[];
  exploitedCount: number;
  daysSincePrevious?: number;
  deviceScope?: string;
  supportedDevices: string[];
  /** The newest release of its family */
  isLatest: boolean;
}

export interface Family {
  key: string;
  platform: PlatformId;
  /** "macOS Golden Gate 27" */
  label: string;
  /** "27" */
  major: string;
  latest: Release;
  /** Newest first */
  releases: Release[];
}

export interface CveEntry {
  id: string;
  exploited: boolean;
  inKev: boolean;
  component?: string;
  impact?: string;
  description?: string;
  availableFor?: string;
  exploitedStatement?: string;
  kev?: { dateAdded?: string; dueDate?: string; ransomware?: string; vendor?: string; product?: string };
  /** Releases that fix the CVE, newest first */
  fixedIn: Release[];
  /** Release date of the newest fix; used for sorting */
  lastFixDate: string;
}

export interface Model {
  key: string;
  platform: PlatformId;
  /** "Mac14,2" */
  id: string;
  /** "MacBook Air (M2, 2022)" */
  name: string;
  /** macOS only: board IDs such as "J413AP" */
  boardIds: string[];
  /** Keys of the supported families, newest first */
  familyKeys: string[];
}

export interface Installer {
  kind: "InstallAssistant" | "IPSW";
  title: string;
  version: string;
  build: string;
  url: string;
  size?: number;
  date?: string;
}

export interface XProtectInfo {
  config?: string;
  framework?: string;
  pluginService?: string;
  releaseDate?: string;
}

export interface Dataset {
  /** In platform order, newest major version first */
  families: Family[];
  releases: Release[];
  /** Newest fix first */
  cves: CveEntry[];
  models: Model[];
  /** macOS installers, newest first */
  installers: Installer[];
  xprotect?: XProtectInfo;
  /** When SOFA last checked Apple's sources, per platform */
  lastCheck: Partial<Record<PlatformId, string>>;
}
