import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const CANDIDATE_BINS = [
  "/opt/homebrew/bin/pulsebar",
  "/usr/local/bin/pulsebar",
  "/Applications/PulseBar.app/Contents/MacOS/PulseBar",
];

export const INSTALL_GUIDE_MD = `# PulseBar Not Found

PulseBar is a pure-Swift, local-first macOS menu bar cockpit (~16 MB RAM, 0.0% idle CPU, zero telemetry).

Install it first via Homebrew or the one-line installer:

\`\`\`bash
brew install --cask gaecoli/tap/pulsebar
\`\`\`

or:

\`\`\`bash
curl -fsSL https://raw.githubusercontent.com/gaecoli/pulsebar/main/scripts/install.sh | bash
\`\`\`

Once installed, press **⌘R** in Raycast to refresh.`;

export function findPulseBarBin(): string | null {
  for (const p of CANDIDATE_BINS) {
    if (existsSync(p)) return p;
  }
  return null;
}

export async function runPulseBar(
  args: string[],
): Promise<{ ok: boolean; markdown: string; raw: string }> {
  const bin = findPulseBarBin();
  if (!bin) {
    return { ok: false, markdown: INSTALL_GUIDE_MD, raw: "" };
  }
  try {
    const { stdout } = await execFileAsync(bin, args, {
      timeout: 10_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const raw = stdout.trim();
    return {
      ok: true,
      raw,
      markdown: "```text\n" + (raw || "No output") + "\n```",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      raw: msg,
      markdown: `### Failed to run PulseBar\n\n\`\`\`text\n${msg}\n\`\`\``,
    };
  }
}
