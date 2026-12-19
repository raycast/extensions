import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { readOpencodeAuthToken } from "../agents/opencode-auth.ts";

/** The `auth.json` entry OpenCode stores an OpenRouter key under. */
export const OPENROUTER_OPENCODE_KEY = "openrouter";

/** The variables a key may be in, most specific first. */
const KEY_VARIABLES = ["OPENROUTER_API_KEY", "OPENROUTER_KEY"] as const;
/** A login shell sources the user's profile, which can be slow or hang; give up after this. */
const LOGIN_SHELL_TIMEOUT_MS = 3000;

const run = promisify(execFile);

/** How to ask a shell for the variables: which program, its arguments, and whether cmd.exe parses them. */
interface ShellInvocation {
  file: string;
  args: string[];
  verbatim: boolean;
}

/** Each variable's value is printed between markers, so profile noise around it can't be mistaken for it. */
const opening = (name: string): string => `__${name}_START__`;
const closing = (name: string): string => `__${name}_END__`;

function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function posixScript(): string {
  return KEY_VARIABLES.map((name) => `printf '${opening(name)}%s${closing(name)}\\n' "$${name}"`).join("; ");
}

/** cmd.exe with delayed expansion (`/v:on`) reads `!NAME!` after a wrapper script has set it. */
function cmdScript(): string {
  return KEY_VARIABLES.map((name) => `echo ${opening(name)}!${name}!${closing(name)}`).join(" & ");
}

/**
 * The login shell to ask: `$SHELL`, else cmd.exe on Windows or zsh elsewhere. A `.cmd`/`.bat` login wrapper
 * is `call`ed inside the same cmd.exe session as the lookup, or the variables it sets are gone before we echo.
 */
function planShellLookup(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): ShellInvocation {
  const comSpec = env.ComSpec || "cmd.exe";
  const shell = env.SHELL || (platform === "win32" ? comSpec : "/bin/zsh");
  const program = (shell.replaceAll("\\", "/").split("/").pop() ?? "").toLowerCase();
  const isWrapper = /\.(cmd|bat)$/.test(program);
  if (isWrapper) {
    return { file: comSpec, args: ["/d", "/v:on", "/c", `call "${shell}" & ${cmdScript()}`], verbatim: true };
  }
  if (program === "cmd.exe") {
    return { file: shell, args: ["/d", "/v:on", "/s", "/c", cmdScript()], verbatim: true };
  }
  return { file: shell, args: ["-ilc", posixScript()], verbatim: false };
}

/** The text between a variable's markers (the last pair, after any profile echo), or null. */
function valueBetweenMarkers(output: string, name: string): string | null {
  const start = output.lastIndexOf(opening(name));
  if (start === -1) return null;
  const from = start + opening(name).length;
  const end = output.indexOf(closing(name), from);
  if (end === -1) return null;
  const value = textOrNull(output.slice(from, end));
  // cmd.exe leaves an unset `!VAR!` (or `%VAR%`) as literal text; that isn't a key.
  return value !== null && /^[!%]\w+[!%]$/.test(value) ? null : value;
}

/** The first key found in a lookup's output, in `KEY_VARIABLES` order. */
function keyFromShellOutput(output: string): string | null {
  for (const name of KEY_VARIABLES) {
    const value = valueBetweenMarkers(output, name);
    if (value !== null) return value;
  }
  return null;
}

/** The key as the user's login shell sees it, for apps (like Raycast) launched without their profile. */
export async function readShellEnvToken(): Promise<string | null> {
  const { file, args, verbatim } = planShellLookup(process.env, process.platform);
  try {
    const { stdout } = await run(file, args, {
      encoding: "utf-8",
      timeout: LOGIN_SHELL_TIMEOUT_MS,
      maxBuffer: 64 * 1024,
      windowsHide: true,
      windowsVerbatimArguments: verbatim,
    });
    return keyFromShellOutput(stdout);
  } catch {
    return null;
  }
}

/**
 * The key from the preference, OpenCode, the environment, or else the login shell's environment.
 * Starting a login shell is slow, so callers can pass `shellLookup` to cache or skip that step.
 */
export async function resolveOpenRouterApiKey(
  preferenceKey?: string,
  shellLookup: () => Promise<string | null> = readShellEnvToken,
): Promise<string | null> {
  const fromEnvironment = (): string | null =>
    KEY_VARIABLES.map((name) => textOrNull(process.env[name])).find((value) => value !== null) ?? null;
  return (
    textOrNull(preferenceKey) ??
    readOpencodeAuthToken(OPENROUTER_OPENCODE_KEY) ??
    fromEnvironment() ??
    (await shellLookup())
  );
}
