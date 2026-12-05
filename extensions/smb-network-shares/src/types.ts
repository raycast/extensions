export type SmbServer = {
  id: string;
  label: string;
  host: string;
  username: string;
  altHosts: string[];
  shares: string[];
};

export type SmbConfig = {
  servers: SmbServer[];
  updatedAt?: string;
};

export type ServerOrigin = "configured" | "discovered" | "manual";

export type DraftServer = {
  id: string;
  label: string;
  host: string;
  origin: ServerOrigin;
  /** Bonjour saw this identity on the LAN during this run */
  seenOnLan?: boolean;
};

export type DraftCreds = {
  username: string;
};

export type WizardDraft = {
  servers: DraftServer[];
  selectedIds: string[];
  /** Selected server currently being configured in the sequential Setup flow. */
  configureServerId: string;
  /** Configured servers the user explicitly removed — dropped on Complete */
  removedConfiguredIds: string[];
  /** Servers whose saved alternate address was explicitly cleared in Setup */
  clearedAlternateIds: string[];
  creds: Record<string, DraftCreds>;
  availableShares: Record<string, string[]>;
  selectedShares: Record<string, string[]>;
  altHosts: Record<string, string>;
};

export function emptyDraft(): WizardDraft {
  return {
    servers: [],
    selectedIds: [],
    configureServerId: "",
    removedConfiguredIds: [],
    clearedAlternateIds: [],
    creds: {},
    availableShares: {},
    selectedShares: {},
    altHosts: {},
  };
}

export function newServerId(): string {
  return `srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
