export type FileEntry = {
  fileUri: string;
};

export type FolderEntry = {
  folderUri: string;
};

export type WorkspaceEntry = {
  workspace: {
    configPath: string;
  };
};

export type RemoteEntry = {
  folderUri: string;
  remoteAuthority: string;
  label: string;
};

export type RemoteWorkspaceEntry = {
  workspace: {
    configPath: string;
  };
  remoteAuthority: string;
  label?: string;
};

export type EntryLike = FolderEntry | FileEntry | WorkspaceEntry | RemoteEntry | RemoteWorkspaceEntry;

export enum VSCodeBuild {
  AntigravityIDE = "Antigravity IDE",
  Code = "Code",
  CodeInsiders = "Code - Insiders",
  Cursor = "Cursor",
  GrokBuild = "Grok Build",
  IBMBob = "IBM Bob",
  Kiro = "Kiro",
  Positron = "Positron",
  Trae = "Trae",
  TraeCN = "Trae CN",
  VSCodium = "VSCodium",
  VSCodiumInsiders = "VSCodium - Insiders",
  Devin = "Devin",
  Windsurf = "Windsurf",
  Lingma = "Lingma",
}

export type RecentEntries = {
  entries: string;
};

export enum EntryType {
  Workspaces = "Workspaces",
  Folders = "Folders",
  RemoteFolders = "Remote Folders",
  RemoteWorkspace = "Remote Workspace",
  Files = "Files",
  AllTypes = "All Types",
}

export type PinnedMovement = "up" | "right" | "down" | "left";

export type PinMethods = {
  pin: (entry: EntryLike) => void;
  moveUp: (entry: EntryLike) => void;
  moveDown: (entry: EntryLike) => void;
  unpin: (entry: EntryLike) => void;
  unpinAll: () => void;
  getAllowedMovements: (entry: EntryLike) => PinnedMovement[];
};
