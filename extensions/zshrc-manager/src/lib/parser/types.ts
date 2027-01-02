/**
 * Shared types for the centralized zsh pattern registry.
 */

/** Position information every registry entry carries. */
export interface Positioned {
  /** 1-based line number within the parsed content */
  line: number;
  /**
   * Conditional branch path when the entry sits inside a shell `if`/`elif`/`else`
   * or `case` block (e.g. `"if-1:0"` vs `"if-1:1"`). Entries that share a
   * conditional ID with different branch indices are mutually exclusive.
   */
  conditionalBranch?: string | undefined;
}

export interface AliasMatch extends Positioned {
  name: string;
  command: string;
}

export interface ExportMatch extends Positioned {
  variable: string;
  value: string;
}

export interface EvalMatch extends Positioned {
  command: string;
}

export interface SetoptMatch extends Positioned {
  option: string;
}

export interface PluginMatch extends Positioned {
  name: string;
}

export interface FunctionMatch extends Positioned {
  name: string;
}

export interface SourceMatch extends Positioned {
  path: string;
  /** True when the source is protected by a file/directory existence guard (e.g. `[ -f x ] && source x`). */
  guarded?: boolean | undefined;
}

export interface AutoloadMatch extends Positioned {
  function: string;
}

export interface PathLikeMatch extends Positioned {
  entry: string;
  type: "export" | "append" | "prepend" | "set";
}

export interface ThemeMatch extends Positioned {
  name: string;
}

export interface CompletionMatch extends Positioned {
  command: string;
}

export interface HistoryMatch extends Positioned {
  variable: string;
  value: string;
}

export interface KeybindingMatch extends Positioned {
  key: string;
  command: string;
  widget?: string | undefined;
  keymap?: string | undefined;
}

/** Everything the registry extracted from one piece of content. */
export interface RegistryEntries {
  aliases: AliasMatch[];
  exports: ExportMatch[];
  evals: EvalMatch[];
  setopts: SetoptMatch[];
  plugins: PluginMatch[];
  functions: FunctionMatch[];
  sources: SourceMatch[];
  autoloads: AutoloadMatch[];
  fpathEntries: PathLikeMatch[];
  pathEntries: PathLikeMatch[];
  themes: ThemeMatch[];
  completions: CompletionMatch[];
  history: HistoryMatch[];
  keybindings: KeybindingMatch[];
}

/** Registry extraction plus which physical lines it consumed. */
export interface DetailedExtraction {
  entries: RegistryEntries;
  /**
   * 1-based numbers of every non-empty line the registry recognized,
   * including the opening, body, and closing lines of multi-line arrays.
   * Lines outside this set are what "Other" counts should count.
   */
  matchedLines: Set<number>;
  /** 1-based line numbers skipped because they exceeded `FILE_CONSTANTS.MAX_LINE_LENGTH`. */
  skippedLongLines: number[];
}
