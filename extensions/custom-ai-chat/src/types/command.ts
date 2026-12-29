/** Fields shared by all managed commands. */
interface CommandBase {
  /** Stable identifier; never changes with title. */
  id: string;
  title: string;
  description: string;
  /** Command form: conversation = multi-turn chat; panel = shows results; quick = writes back in place. */
  kind: "conversation" | "panel" | "quick";
  modelMode: "auto" | "specific";
  /** Model key to use when modelMode is "specific". */
  modelKey?: string;
  /** Copy generated answers/results to the clipboard automatically (conversation and panel commands only). */
  autoCopyResult?: boolean;
}

/** How long Ask AI keeps conversations before pruning them on launch. */
export type ConversationRetention = "7d" | "30d" | "90d" | "never";

/** Ask AI: a multi-turn conversation whose launch/layout settings live with the commands. */
export interface ConversationCommand extends CommandBase {
  kind: "conversation";
  defaultView: "list" | "detail" | "last";
  launchMode: "last" | "new";
  promptMode: "new" | "last";
  /** Opt-in: read the current selection when Ask AI starts (off by default, F6). */
  includeSelection?: boolean;
  /** Delete conversations not updated within this period on launch; undefined/"never" keeps all. */
  retention?: ConversationRetention;
}

/** A command with a single editable prompt run on selected text (panel or in-place). */
export interface PromptCommand extends CommandBase {
  kind: "panel" | "quick";
  prompt: string;
  /** Command-specific defaults, e.g. Translate's first/second language. */
  defaults?: { firstLang?: string; secondLang?: string };
}

export type ManagedCommand = ConversationCommand | PromptCommand;

/** Persisted shape under supportPath/commands.json. */
export interface CommandsStore {
  version: 1;
  commands: ManagedCommand[];
}
