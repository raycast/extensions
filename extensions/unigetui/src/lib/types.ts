export type ExtensionPreferences = Preferences;

export type ConnectionProtocol = "ipc-v1" | "legacy-widgets";
export type TransportKind = "named-pipe" | "tcp";
export type TransportModePreference = "auto" | "named-pipe" | "tcp" | "legacy";

export interface IpcEndpointRegistration {
  sessionId: string;
  sessionKind: string;
  token: string;
  processId: number;
  persistedAtUtc: string;
  transport: number | string;
  tcpPort: number;
  namedPipeName: string;
}

export interface ConnectionSummary {
  protocol: ConnectionProtocol;
  transport: TransportKind;
  endpointLabel: string;
  version: string;
  buildNumber?: number;
  sessionKind?: string;
}

export interface ResolvedConnection extends ConnectionSummary {
  socketPath?: string;
  host?: string;
  port?: number;
  token: string;
}

export interface IpcStatus {
  running: boolean;
  transport: string;
  tcpPort: number;
  namedPipeName: string;
  namedPipePath: string;
  baseAddress: string;
  version: string;
  buildNumber: number;
}

export interface IpcAppInfo {
  headless: boolean;
  windowAvailable: boolean;
  windowVisible: boolean;
  canShowWindow: boolean;
  canNavigate: boolean;
  canQuit: boolean;
  currentPage: string;
  supportedPages: string[];
  systemRestartPending: boolean;
  systemRestartPendingPackages: number;
}

export interface PackageRecord {
  name: string;
  id: string;
  version: string;
  newVersion: string;
  source: string;
  manager: string;
  reportedScope: string | null;
  isUpgradable: boolean;
  systemRestartPending: boolean;
}

export interface PackageDependencyInfo {
  name?: string;
  id?: string;
  version?: string;
}

export interface PackageDetailsInfo {
  name: string;
  id: string;
  version: string;
  newVersion: string;
  source: string;
  manager: string;
  description: string;
  publisher: string;
  author: string;
  homepageUrl: string;
  license: string;
  licenseUrl: string;
  installerUrl: string;
  installerHash: string;
  installerType: string;
  installerSize: number;
  manifestUrl: string;
  updateDate: string;
  releaseNotes: string;
  releaseNotesUrl: string;
  iconUrl: string;
  installLocation: string;
  ignoredVersion: string;
  tags: string[];
  versions: string[];
  screenshots: string[];
  dependencies: (string | PackageDependencyInfo)[];
}

export interface IgnoredUpdateInfo {
  ignoredId: string;
  manager: string;
  packageId: string;
  version: string;
  ignoreAllVersions: boolean;
  isPauseUntilDate: boolean;
  pauseUntil: string;
}

export interface PackageOperationOptions {
  version?: string;
  scope?: string;
  preRelease?: boolean;
  elevated?: boolean;
  interactive?: boolean;
  skipHash?: boolean;
  removeData?: boolean;
  architecture?: string;
  location?: string;
  outputPath?: string;
}

export interface PackageOperationResult {
  status?: string;
  command?: string;
  operationId?: string;
  operationStatus?: string;
  completed?: boolean;
  message?: string;
  systemRestartRequired?: boolean;
}

export interface PackageBulkOperationResult {
  status?: string;
  command?: string;
  completed?: boolean;
  message?: string;
  queuedCount?: number;
  succeededCount?: number;
  failedCount?: number;
  results?: PackageOperationResult[];
}

export interface OperationInfo {
  id: string;
  kind: string;
  title: string;
  status: string;
  started: boolean;
  liveLine: string;
  liveLineType: string;
  queuePosition: number | null;
  outputLineCount: number;
  canCancel: boolean;
  canForget: boolean;
  availableQueueActions: string[];
  availableRetryModes: string[];
  updateRefusedByPublisher: boolean;
  package: PackageRecord | null;
  managerName: string;
  sourceName: string;
  systemRestartRequired: boolean;
}

export interface OperationOutputLine {
  text: string;
  type: string;
}

export interface OperationOutputResult {
  operationId: string;
  lineCount: number;
  output: OperationOutputLine[];
}

export interface OperationHistoryEntry {
  id: string;
  kind: string;
  role: number;
  packageId: string;
  packageName: string;
  managerName: string;
  sourceName: string;
  versionBefore: string;
  versionAfter: string;
  status: string;
  timestamp: string;
  outputLineCount: number;
  exitCode: number | null;
  failureSummary: string;
  systemRestartRequired: boolean;
  content: string;
}

export interface ManagerCapabilities {
  canRunAsAdmin: boolean;
  canSkipIntegrityChecks: boolean;
  canRunInteractively: boolean;
  canRemoveDataOnUninstall: boolean;
  canDownloadInstaller: boolean;
  supportsCustomVersions: boolean;
  supportsCustomArchitectures: boolean;
  supportsCustomScopes: boolean;
  supportsPreRelease: boolean;
  supportsCustomLocations: boolean;
  supportsCustomSources: boolean;
  mustInstallSourcesAsAdmin: boolean;
}

export interface ManagerListingHealth {
  lastSuccessUtc: string | null;
  lastFailureUtc: string | null;
  lastFailureReason: string | null;
  lastFailureWasTimeout: boolean;
  consecutiveFailures: number;
  failureStreakStartUtc: string | null;
  lastPackageCount: number | null;
  lastFastRepairUtc: string | null;
  lastFastRepairReason: string | null;
  lastIncompleteUtc: string | null;
  lastIncompleteReason: string | null;
  recentDurationsMs: number[];
}

export interface ManagerHealth {
  state: string;
  needsAttention: boolean;
  failingListing: string | null;
  reason: string | null;
  consecutiveFailures: number;
  search: ManagerListingHealth;
  installed: ManagerListingHealth;
  updates: ManagerListingHealth;
}

export interface ManagerInfo {
  name: string;
  displayName: string;
  enabled: boolean;
  ready: boolean;
  notificationsSuppressed: boolean;
  executablePath: string;
  executableArguments: string;
  capabilities: ManagerCapabilities;
  health: ManagerHealth;
}

export interface ManagerMaintenanceInfo {
  manager: string;
  displayName: string;
  enabled: boolean;
  ready: boolean;
  customExecutablePathsAllowed: boolean;
  configuredExecutablePath: string | null;
  effectiveExecutablePath: string | null;
  candidateExecutablePaths: string[];
  supportedActions: string[];
  health: ManagerHealth;
}

export interface SourceInfo {
  manager: string;
  name: string;
  displayName: string;
  url: string;
  packageCount: number | null;
  updateDate: string;
  isKnown: boolean;
  isConfigured: boolean;
}

export interface CommandResult {
  status?: string;
  command?: string;
  message?: string;
  completed?: boolean;
}

export interface UpdatesSnapshot {
  connection: ConnectionSummary;
  app: IpcAppInfo | null;
  updates: PackageRecord[];
  ignoredCount: number | null;
  activeOperationCount: number | null;
}

export interface InstalledSnapshot {
  connection: ConnectionSummary;
  app: IpcAppInfo | null;
  packages: PackageRecord[];
}

export interface OperationsSnapshot {
  connection: ConnectionSummary;
  app: IpcAppInfo | null;
  operations: OperationInfo[];
  history: OperationHistoryEntry[];
  historyError: string | null;
}

export interface ManagersSourcesSnapshot {
  connection: ConnectionSummary;
  app: IpcAppInfo | null;
  managers: ManagerInfo[];
  sources: SourceInfo[];
  sourcesError: string | null;
}
