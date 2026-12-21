import { AI, environment, getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SPEC = `Write one ambient music style as a single JSON object and nothing else. No prose, no code fence.
Fields:
- id: kebab-case, unique
- label: at most 20 characters
- desc: one sentence on how it sounds
- root: MIDI note 30-64 of the low pad
- scale: semitone offsets separated by spaces, e.g. "0 2 3 5 7 8 10"
- prog: scale-degree indexes the chords walk through, e.g. "0 5 3 6"
- chord: seconds per chord, 3-20
- cutoff: pad brightness in Hz, 500-3500
- pad: pad level 0-1
- wave: sine, triangle, sawtooth or square
- ping: 0-0.4, chance of a high echoing ping each beat
- pingOct: 1-3, octaves above root for pings
- pluck: 0-0.6
- bell: 0-0.3
- bass: 0-1
- noise: 0-0.6, a wind or sea bed
- noiseCut: Hz 300-4000, low sounds like sea, high like hiss
- drum: 0-0.4, a soft hand drum
- wet: reverb 0-1
- delay: echo seconds 0.2-1.2
- fb: echo feedback 0-0.7
- beat: seconds per beat 0.3-1.5
- ncol: noise color: white for bright hiss, pink for rain or rushing air, brown for a deep roar or surf, mix for the default blend
Pick values that match this description:
`;

const home = homedir();
type Cli = "claude" | "codex";

const BINS: Record<Cli, readonly string[]> = {
  claude: [
    join(home, ".local/bin/claude"),
    join(home, ".claude/local/claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
    join(home, ".bun/bin/claude"),
  ],
  codex: [
    join(home, ".bun/bin/codex"),
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
    join(home, ".local/bin/codex"),
  ],
};

const find = (name: Cli) => BINS[name].find((p) => existsSync(p));

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const KEEP = ["HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "SHELL"];
const OWN_KEEP: Record<Cli, readonly string[]> = {
  claude: ["CLAUDE_CONFIG_DIR", "ANTHROPIC_API_KEY"],
  codex: ["CODEX_HOME", "OPENAI_API_KEY"],
};
const CODEX_OFF = ["shell_tool", "unified_exec", "apps", "plugins", "multi_agent", "hooks"];
const cleanEnv = (name: Cli, path: string) => {
  const env: Record<string, string> = { PATH: path };
  for (const k of [...KEEP, ...OWN_KEEP[name]]) {
    const v = process.env[k];
    if (v) env[k] = v;
  }
  return env;
};

function cli(name: Cli, args: string[]) {
  const path = [
    join(home, ".local/bin"),
    join(home, ".bun/bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    process.env.PATH,
  ]
    .filter(Boolean)
    .join(":");
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      find(name) as string,
      args,
      {
        timeout: 120000,
        maxBuffer: 4 * 1024 * 1024,
        env: cleanEnv(name, path),
        cwd: environment.supportPath,
      },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
    if (child.stdin) {
      child.stdin.on("error", () => {});
      child.stdin.end();
    }
  });
}

export function provider(): "raycast" | Cli | null {
  const want = getPreferenceValues<Preferences>().aiProvider;
  if (want === "claude" || want === "codex") return find(want) ? want : null;
  return environment.canAccess(AI) ? "raycast" : null;
}

export const PROVIDER_NAME = { raycast: "Raycast AI", claude: "Claude Code", codex: "Codex" };

export async function writeStyle(description: string): Promise<Record<string, unknown>> {
  const who = provider();
  if (!who) throw new Error("No AI found. Use Raycast Pro, or pick Claude Code or Codex in the extension preferences.");
  const prompt = SPEC + description.trim();
  let text = "";
  if (who === "raycast") text = await AI.ask(prompt, { creativity: "medium" });
  else if (who === "claude")
    text = await cli("claude", [
      "-p",
      prompt,
      "--output-format",
      "text",
      "--tools",
      "",
      "--safe-mode",
      "--strict-mcp-config",
      "--no-session-persistence",
      "--permission-mode",
      "dontAsk",
    ]);
  else
    text = await cli("codex", [
      "exec",
      "--skip-git-repo-check",
      "--ephemeral",
      "--sandbox",
      "read-only",
      "--ignore-user-config",
      "--ignore-rules",
      "-c",
      'web_search="disabled"',
      ...CODEX_OFF.flatMap((name) => ["--disable", name]),
      prompt,
    ]);
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error(PROVIDER_NAME[who] + " did not return a style. Try again.");
  let style: unknown = null;
  try {
    style = JSON.parse(text.slice(a, b + 1));
  } catch {
    throw new Error(PROVIDER_NAME[who] + " returned a style that could not be read. Try again.");
  }
  if (!isRecord(style)) throw new Error("The style came back empty. Try again.");
  return style;
}
