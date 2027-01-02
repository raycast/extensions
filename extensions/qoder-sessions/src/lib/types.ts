export type SessionSource = "cli" | "desktop" | "ide";

export interface SessionItem {
  id: string;
  title: string;
  projectPath: string;
  projectName: string;
  source: SessionSource;
  sources: SessionSource[];
  updatedAt: number;
  lastPrompt?: string;
  snippet?: string;
  /** Absolute path to the CLI JSONL transcript. */
  transcriptPath?: string;
  /** Session id in the desktop app database. */
  desktopId?: string;
  /** IDE session. Transcript content is encrypted at rest. */
  ide?: boolean;
  resumable: boolean;
  titleOnly?: boolean;
  kind?: string;
}

export interface LoadOptions {
  includeSubagents: boolean;
}
