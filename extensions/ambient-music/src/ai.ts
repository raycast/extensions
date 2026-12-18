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
const BINS: Record<string, string[]> = {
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

const find = (name: string) => BINS[name].find((p) => existsSync(p));

function cli(bin: string, args: string[]) {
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
      bin,
      args,
      {
        timeout: 120000,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, PATH: path },
        cwd: environment.supportPath,
      },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
    if (child.stdin) child.stdin.end();
  });
}

export function provider(): "raycast" | "claude" | "codex" | null {
  const want = getPreferenceValues<Preferences>().aiProvider;
  if (want === "claude" || want === "codex") return find(want) ? want : null;
  if (environment.canAccess(AI)) return "raycast";
  if (find("claude")) return "claude";
  if (find("codex")) return "codex";
  return null;
}

export const PROVIDER_NAME = { raycast: "Raycast AI", claude: "Claude Code", codex: "Codex" };

export async function writeStyle(description: string): Promise<Record<string, unknown>> {
  const who = provider();
  if (!who)
    throw new Error(
      "No AI found. Use Raycast Pro, or install Claude Code or Codex and pick it in the extension preferences.",
    );
  const prompt = SPEC + description.trim();
  let text = "";
  if (who === "raycast") text = await AI.ask(prompt, { creativity: "medium" });
  else if (who === "claude") text = await cli(find("claude") as string, ["-p", prompt, "--output-format", "text"]);
  else text = await cli(find("codex") as string, ["exec", "--skip-git-repo-check", prompt]);
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error(PROVIDER_NAME[who] + " did not return a style. Try again.");
  let style: unknown = null;
  try {
    style = JSON.parse(text.slice(a, b + 1));
  } catch {
    throw new Error(PROVIDER_NAME[who] + " returned a style that could not be read. Try again.");
  }
  if (!style || typeof style !== "object" || Array.isArray(style))
    throw new Error("The style came back empty. Try again.");
  return style as Record<string, unknown>;
}
