import { homedir } from "node:os";

/** Names in braces, as in `git checkout {branch}`. Shell syntax such as `${HOME}` and `{a,b}` is left alone. */
const PARAMETER = /(?<!\$)\{([A-Za-z][\w -]*)\}/g;

export function parameters(template: string): string[] {
  return [...new Set([...template.matchAll(PARAMETER)].map(([, name]) => name))];
}

export function fillParameters(template: string, values: Record<string, string>): string {
  return template.replace(PARAMETER, (match, name: string) => values[name] ?? match);
}

const RISKY: [RegExp, string][] = [
  [/\brm\s+(?:-\S+\s+)*-(?:[a-z]*r|-recursive)/i, "deletes folders with everything in them"],
  [/\bfind\b.*\s-delete\b/, "deletes every file it finds"],
  [/\bgit\s+(?:reset\s+(?:\S+\s+)*--hard|clean\s+(?:\S+\s+)*-\w*f)/, "discards uncommitted work"],
  [/\bgit\s+push\s.*(?:--force\b(?!-with-lease)|-f\b)/, "overwrites the remote branch"],
  [/\b(?:mkfs|newfs)\w*\b|\bdiskutil\s+(?:erase|partition|apfs\s+delete)|\bdd\b.*\bof=/i, "can erase a disk"],
  [/\b(?:shutdown|reboot|halt)\b/, "turns off or restarts your Mac"],
  [/\b(?:curl|wget)\b[^|;&]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/, "runs a script straight from the internet"],
  [/\bdrop\s+(?:table|database|schema)\b/i, "deletes database data"],
];

/** Why a command deserves a second look. This catches common slips; it is not a security boundary. */
export function risk(command: string): string | undefined {
  return RISKY.find(([pattern]) => pattern.test(command))?.[1];
}

/** zsh stores some bytes of non-ASCII text as 0x83 followed by the byte XOR 0x20. */
function unmetafy(data: Buffer): string {
  const bytes: number[] = [];
  for (let i = 0; i < data.length; i++) {
    bytes.push(data[i] === 0x83 && i + 1 < data.length ? data[++i] ^ 0x20 : data[i]);
  }
  return Buffer.from(bytes).toString("utf8");
}

/** Commands from a zsh or bash history file, newest first and without duplicates. */
export function parseHistory(data: Buffer): string[] {
  const commands: string[] = [];
  let pending = "";
  for (const line of unmetafy(data).split("\n")) {
    if (!pending && /^#\d+$/.test(line)) continue; // bash timestamps
    const text = pending ? pending + line : line.replace(/^: \d+:\d+;/, "");
    // zsh writes the line breaks of a multi-line command as a backslash and a newline.
    if (text.endsWith("\\")) {
      pending = `${text.slice(0, -1)}\n`;
    } else {
      pending = "";
      if (text.trim()) commands.push(text.trim());
    }
  }
  return [...new Set(commands.reverse())];
}

/** Commands that contain every word. The ones that start with the query come first. */
export function matchCommands(commands: string[], query: string, limit: number): string[] {
  const text = query.trim().toLowerCase();
  const words = text.split(/\s+/).filter(Boolean);
  const matches = commands.filter((command) => {
    const lower = command.toLowerCase();
    return lower !== text && words.every((word) => lower.includes(word));
  });
  const startsWith = (command: string) => Number(command.toLowerCase().startsWith(text));
  return matches.sort((a, b) => startsWith(b) - startsWith(a)).slice(0, limit);
}

export function shortPath(folder: string, home = homedir()): string {
  return folder === home || folder.startsWith(`${home}/`) ? `~${folder.slice(home.length)}` : folder;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m ${Math.floor(seconds % 60)}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/**
 * The language to highlight output as. Raycast shows neither terminal colors nor colored HTML in selectable text,
 * so output only gets colors when its format is known: JSON, markup, diffs and printed files.
 */
export function outputLanguage(command: string, output: string): string {
  const text = output.trim();
  if (/^[[{]/.test(text)) {
    try {
      JSON.parse(text);
      return "json";
    } catch {
      // Not JSON, or only a part of it.
    }
  }
  if (/^<(?:\?xml|!doctype|html|svg)\b/i.test(text)) return "xml";
  if (/^diff --git /m.test(text)) return "diff";
  // `cat file.ts`, also as `head -n 20 src/file.ts`, but not when the output goes on through a pipe.
  const file = /^(?:cat|bat|head|tail)\s(?:[^|;&<>]*[/\s])?[^|;&<>/\s]*\.(\w+)["']?$/.exec(command.trim());
  return file && !/^(?:txt|log|out|csv)$/i.test(file[1]) ? file[1].toLowerCase() : "";
}

export type LineLevel = "error" | "warning" | "success" | "plain";

/** Guesses what a line of output reports, to give it a color. Counts of zero, as in "0 errors", are not a problem. */
export function lineLevel(line: string): LineLevel {
  // Replies from ping, and a summary without losses.
  if (/^\d+ bytes from .*\btime=|(?<![\d.])0(?:\.0+)?% packet loss/.test(line)) return "success";
  const text = line.replace(
    /\b(?:0|no)\s+(?:errors?|fail(?:ed|ures?)?|warnings?|vulnerabilities)\b|\b(?:errors?|fail(?:ed|ures?)?|warnings?)[:=\s]+0\b/gi,
    "",
  );
  if (
    /[✗✘✖❌]|\b(?:error|errors|fail|failed|failure|failures|fatal|panic|exception|denied|refused|unreachable|timeout|timed out|not found|no such|not ok|packet loss)\b/i.test(
      text,
    )
  ) {
    return "error";
  }
  if (/⚠|\b(?:warn|warning|warnings|deprecated)\b/i.test(text)) return "warning";
  if (/[✓✔✅]|\b(?:ok|pass|passed|success|successful|successfully|succeeded|completed?|done|ready)\b/i.test(text))
    return "success";
  return "plain";
}

/** A Markdown code block whose fence is longer than any run of backticks inside it. */
export function codeBlock(text: string, language = ""): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map(([run]) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}${language}\n${text}\n${fence}`;
}
