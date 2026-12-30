export interface SyncFolders {
  id?: string;
  icon?: string;
  name?: string;
  source_folder?: string;
  dest_folder?: string;
  delete_dest?: boolean;
  exclude_patterns?: string;
  last_sync?: Date;
}

export interface SyncFoldersFormValues extends Omit<SyncFolders, "source_folder" | "dest_folder"> {
  icon: string;
  name: string;
  source_folder: string[];
  dest_folder: string[];
  delete_dest: boolean;
  exclude_patterns?: string;
}

/** What the Sync Presets widget hands My Sync Folders: the preset to select and whether to sync it, which runs only if the widget recorded the user's confirmation. */
export type MySyncFoldersContext = { select?: string; sync?: boolean };

export interface SyncHistoryEntry {
  id: string;
  name: string;
  source_folder: string;
  dest_folder: string;
  delete_dest: boolean;
  success: boolean;
  error?: string;
  fileCount?: number;
  duration: number;
  timestamp: string;
}
