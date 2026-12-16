// Types for the slskd REST API (v0). slskd omits null properties from its JSON,
// so anything that can be null server-side is optional here.

export type Direction = "Download" | "Upload";

/** Terminal transfer states as used as keys in telemetry reports (the "Completed" flag is stripped). */
export type CompletedState = "Succeeded" | "Cancelled" | "TimedOut" | "Errored" | "Rejected" | "Aborted";

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export interface TokenResponse {
  expires: number; // unix seconds
  issued: number;
  name: string;
  notBefore: number;
  token: string;
  tokenType: string;
}

// ---------------------------------------------------------------------------
// Application
// ---------------------------------------------------------------------------

export interface ServerState {
  address?: string;
  state?: string;
  isConnected: boolean;
  isConnecting?: boolean;
  isLoggedIn: boolean;
  isLoggingIn?: boolean;
  isTransitioning?: boolean;
}

export interface ApplicationState {
  version?: {
    full?: string;
    current?: string;
    latest?: string;
    isUpdateAvailable?: boolean;
  };
  server: ServerState;
  user?: {
    username?: string;
    statistics?: {
      averageSpeed?: number;
      directoryCount?: number;
      fileCount?: number;
      uploadCount?: number;
    };
  };
  shares?: {
    scanning?: boolean;
    ready?: boolean;
    directories?: number;
    files?: number;
  };
}

// ---------------------------------------------------------------------------
// Telemetry reports
// ---------------------------------------------------------------------------

export interface TransferSummary {
  username?: string;
  totalBytes: number;
  count: number;
  distinctUsers: number;
  /** bytes per second */
  averageSpeed: number;
  /** seconds */
  averageWait: number;
  /** seconds */
  averageDuration: number;
}

export type StateSummaries = Partial<Record<CompletedState, TransferSummary>>;

export interface DirectionSummaries {
  Download?: StateSummaries;
  Upload?: StateSummaries;
}

/** Keys are ISO timestamps of bucket starts (UTC). */
export type Histogram = Record<string, DirectionSummaries>;

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------

export interface Transfer {
  id: string;
  batchId?: string;
  username: string;
  direction: Direction;
  filename: string;
  size: number;
  state: string;
  requestedAt?: string;
  enqueuedAt?: string;
  startedAt?: string;
  endedAt?: string;
  bytesTransferred: number;
  bytesRemaining?: number;
  averageSpeed: number;
  percentComplete: number;
  placeInQueue?: number;
  exception?: string;
  elapsedTime?: string;
  remainingTime?: string;
  removed?: boolean;
}

export interface TransferDirectory {
  directory: string;
  fileCount: number;
  files: Transfer[];
}

export interface UserTransfers {
  username: string;
  directories: TransferDirectory[];
}

export interface EnqueueFile {
  filename: string;
  size: number;
}

export interface EnqueueBatchResult {
  batch?: { id: string; transfers?: Transfer[] };
  failures?: { filename: string; message: string }[];
}

// ---------------------------------------------------------------------------
// Searches
// ---------------------------------------------------------------------------

export interface Search {
  id: string;
  searchText: string;
  state: string;
  isComplete: boolean;
  startedAt?: string;
  endedAt?: string;
  fileCount: number;
  lockedFileCount: number;
  responseCount: number;
  token?: number;
}

export interface SearchFile {
  filename: string;
  size: number;
  extension?: string;
  code?: number;
  bitRate?: number;
  bitDepth?: number;
  sampleRate?: number;
  /** seconds */
  length?: number;
  isVariableBitRate?: boolean;
  isLocked?: boolean;
}

export interface SearchResponse {
  username: string;
  fileCount: number;
  files: SearchFile[];
  hasFreeUploadSlot: boolean;
  lockedFileCount?: number;
  queueLength: number;
  token?: number;
  /** bytes per second */
  uploadSpeed: number;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface UserDirectory {
  name: string;
  fileCount: number;
  files: SearchFile[];
}
