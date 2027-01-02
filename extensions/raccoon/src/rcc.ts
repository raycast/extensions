import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { environment, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { prepareBundledRcc } from "./bundled-rcc.ts";
import type { RccExit } from "./exit";
import { findRcc, type FoundRcc, RccPathError } from "./find-rcc.ts";
import { cacheUntilRejected } from "./once.ts";
import { spawnTree, type Chunk as RccChunk } from "./spawn-tree.ts";

const execFileAsync = promisify(execFile);

/** Where rcc itself may be installed. Raycast does not inherit a login shell PATH. */
const RCC_SEARCH_PATHS = ["/opt/homebrew/bin", "/usr/local/bin", `${homedir()}/.local/bin`];

/**
 * PATH handed to rcc. The system directories are not optional: rcc's checks call
 * system_profiler, diskutil, lsof, networksetup and ifconfig, which live in
 * /usr/sbin and /sbin. Without them rcc silently reports zeroes.
 */
export const RUNTIME_PATH = [...RCC_SEARCH_PATHS, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":");

/**
 * Point past which a scripted run is assumed hung rather than slow.
 *
 * The same reasoning as the audit screen's: `rcc audit --export` shells out to
 * `softwareupdate -l`, whose pace belongs to Apple's servers rather than to
 * rcc. Far enough out that a slow one never reaches it.
 */
const RUN_TIMEOUT_MS = 5 * 60 * 1000;

function lookUp(preferred: string | undefined): FoundRcc {
	try {
		return findRcc({
			preferred,
			installed: RCC_SEARCH_PATHS.map((dir) => `${dir}/rcc`),
			bundled: () => join(prepareBundledRcc(join(environment.assetsPath, "rcc"), environment.supportPath), "rcc"),
		});
	} catch (error) {
		if (error instanceof RccPathError) refused = { preference: preferred, error };
		throw error;
	}
}

let resolved: { preference: string | undefined; rcc: FoundRcc } | undefined;
let refused: { preference: string | undefined; error: RccPathError } | undefined;

/**
 * The rcc this command runs: see findRcc for the order.
 *
 * Remembered for the life of the command, because looking means starting a
 * process and views ask on every render. Looked up again when the preference
 * changes or the binary goes away. A refused preference is remembered too: a
 * binary that hangs would otherwise be waited for on every render.
 */
function findOnce(): FoundRcc {
	const { rccPath } = getPreferenceValues<Preferences>();
	if (resolved && resolved.preference === rccPath && existsSync(resolved.rcc.path)) return resolved.rcc;
	if (refused && refused.preference === rccPath) throw refused.error;
	const rcc = lookUp(rccPath);
	resolved = { preference: rccPath, rcc };
	if (rcc.notice) {
		void showToast({
			style: Toast.Style.Failure,
			title: rcc.bundled ? "Using the rcc included in Raccoon" : `Using ${rcc.path}`,
			message: rcc.notice,
		});
	}
	return rcc;
}

/** Path of the rcc to run. Throws RccPathError when the one in preferences does not work. */
export function resolveRcc(): string {
	return findOnce().path;
}

/** One piece of a command's output, tagged with the pipe it came out of. */
export type { RccChunk };

/**
 * Stream a command's output, calling `onData` as it arrives with the pipe each
 * chunk came from.
 *
 * Streaming rather than buffering is what lets the privileged commands run
 * inside Raycast: `rcc upgrade` and `rcc audit --deep` take minutes and print
 * progress the whole way, and rcc raises its own Touch ID dialog for sudo
 * (pam_tid needs no controlling terminal), so nothing has to leave Raycast.
 *
 * The two pipes are reported separately but not reordered: rcc interleaves
 * progress on stderr with the report on stdout, and a view that split them
 * would show the report out of order.
 *
 * Resolves with how the command ended. A non-zero code is not an error by
 * itself — see `isFailure`.
 */
function stream(
	file: string,
	args: string[],
	onData: (chunk: RccChunk) => void,
	signal?: AbortSignal,
	path: string = RUNTIME_PATH,
): Promise<RccExit> {
	return spawnTree(file, args, {
		// RCC_PROGRESS_PROTOCOL asks rcc for the __RCC_PROGRESS__ lines
		// upgrade-progress.ts parses. Without it rcc stays quiet: it used to
		// emit them whenever stdout was not a terminal, which put the protocol
		// into every redirect and log a person ever made.
		env: {
			...process.env,
			NO_COLOR: "1",
			RCC_PROGRESS_PROTOCOL: "1",
			PATH: path,
		},
		onData,
		signal,
	});
}

/**
 * Commands whose subject is the reader's own PATH.
 *
 * Under RUNTIME_PATH they would audit this extension's seven directories
 * instead of the forty the reader's shell has — which is what the Environment
 * screen did: nothing missing, nothing duplicated, on a machine with fourteen
 * and eight.
 */
const PATH_COMMANDS = new Set(["env", "overlap"]);

const PATH_MARKER = "__RCC_PATH__";

/**
 * The PATH the reader's own terminal has: what their login shell builds from
 * its startup files. Read once per process, since it costs a shell start - but
 * a failed read is not kept, or a startup file that was slow once would leave
 * Environment and PATH Overlaps dead until Raycast is restarted, with their own
 * Run Again unable to reach the shell again. See cacheUntilRejected.
 */
export const loginShellPath = cacheUntilRejected(async (): Promise<string> => {
	const shell = process.env.SHELL || "/bin/zsh";
	let out = "";
	// Login and interactive, because PATH edits live in .zprofile and
	// .zshrc alike. The marker keeps a chatty startup file's output out of
	// the answer; stdin is closed so a prompt in one cannot wait forever.
	await stream(
		shell,
		["-lic", `printf "\\n${PATH_MARKER}%s\\n" "$PATH"`],
		(chunk) => {
			if (chunk.source === "stdout") out += chunk.text;
		},
		AbortSignal.timeout(20_000),
	);
	const line = out
		.split("\n")
		.reverse()
		.find((l) => l.startsWith(PATH_MARKER));
	if (!line) throw new Error(`${shell} did not report its PATH.`);
	return line.slice(PATH_MARKER.length);
});

/** The PATH `rcc <command>` should run under. */
export function pathFor(command: string): Promise<string> {
	return PATH_COMMANDS.has(command) ? loginShellPath() : Promise.resolve(RUNTIME_PATH);
}

/** Stream `rcc <args>`. */
export async function streamRcc(
	args: string[],
	onData: (chunk: RccChunk) => void,
	signal?: AbortSignal,
): Promise<RccExit> {
	return stream(resolveRcc(), args, onData, signal, await pathFor(args[0]));
}

/** Everything a finished run produced, in the shape the parsers already read. */
export type RccOutput = {
	stdout: string;
	stderr: string;
	exitCode: number | null;
	signal: NodeJS.Signals | null;
	timedOut?: boolean;
};

/**
 * Run a command to the end and hand back both pipes.
 *
 * What `useExec` does, except that the run is stoppable: it goes through
 * `stream`, so it has its own process group and closing the screen takes the
 * whole tree with it rather than the one process rcc happens to be.
 */
export async function collect(
	file: string,
	args: string[],
	{ path, timeoutMs, signal }: { path: string; timeoutMs: number; signal?: AbortSignal },
): Promise<RccOutput> {
	let stdout = "";
	let stderr = "";
	// The deadline is kept separately from the caller's signal so the result can
	// say which of the two ended the run; a timeout and a closed screen are not
	// the same news.
	const deadline = AbortSignal.timeout(timeoutMs);
	const either = signal ? AbortSignal.any([signal, deadline]) : deadline;
	const exit = await stream(
		file,
		args,
		(chunk) => {
			if (chunk.source === "stdout") stdout += chunk.text;
			else stderr += chunk.text;
		},
		either,
		path,
	);
	return {
		stdout,
		stderr,
		exitCode: exit.code,
		signal: exit.signal,
		timedOut: deadline.aborted,
	};
}

/** Run `rcc <args>` and return its stdout in one go (for short, scripted uses). */
export async function runRcc(args: string[]): Promise<string> {
	const { stdout } = await execFileAsync(resolveRcc(), args, {
		env: { ...process.env, NO_COLOR: "1", PATH: await pathFor(args[0]) },
		maxBuffer: 10 * 1024 * 1024,
		timeout: RUN_TIMEOUT_MS,
	});
	return stdout;
}

/**
 * Run `rcc audit schedule <args>`.
 *
 * rcc writes the path of its own audit script into the launchd agent. Reached
 * through `rcc` that path has its links resolved, and would name the one version
 * in use today. The included copy is therefore asked through its stable link,
 * which every later version keeps.
 */
export async function runAuditSchedule(args: string[]): Promise<void> {
	const rcc = findOnce();
	if (!rcc.bundled) {
		await runRcc(["audit", "schedule", ...args]);
		return;
	}
	await execFileAsync(join(dirname(rcc.path), "bin", "audit.sh"), ["--schedule", ...args], {
		env: { ...process.env, NO_COLOR: "1", PATH: RUNTIME_PATH },
		timeout: RUN_TIMEOUT_MS,
	});
}
