import { execFileSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAtLeast, parseRccVersion, type RccVersion } from "./rcc-version.ts";

/**
 * The oldest rcc every screen works with: 1.0.0 added the launchd labels and
 * memory footprints the lists act on, 1.0.1 added `audit --export`.
 */
export const MIN_RCC_VERSION: RccVersion = [1, 0, 1];

const PROBE_TIMEOUT_MS = 5000;

/** The path chosen in preferences cannot be used. Never papered over with another rcc. */
export class RccPathError extends Error {
	constructor(path: string, reason: string) {
		super(`The Raccoon CLI path in preferences does not work: ${path} ${reason}.`);
		this.name = "RccPathError";
	}
}

export type FoundRcc = {
	path: string;
	/** Whether this is the copy the extension ships. */
	bundled: boolean;
	/** Why an installed rcc was passed over, when one was. */
	notice?: string;
};

type Probe = { state: "missing" } | { state: "broken" } | { state: "old"; version: string } | { state: "ok" };

function isExecutableFile(path: string): boolean {
	try {
		accessSync(path, constants.X_OK);
		return statSync(path).isFile();
	} catch {
		return false;
	}
}

/**
 * Ask the binary what it is.
 *
 * A Raccoon whose version cannot be read is let through, as everywhere else in
 * this extension: only a version that is known to be too old is refused.
 */
export function probeRcc(path: string, env: NodeJS.ProcessEnv = process.env): Probe {
	if (!isExecutableFile(path)) return { state: "missing" };
	let banner: string;
	try {
		banner = execFileSync(path, ["--version"], {
			encoding: "utf8",
			env,
			stdio: ["ignore", "pipe", "ignore"],
			timeout: PROBE_TIMEOUT_MS,
		});
	} catch {
		return { state: "broken" };
	}
	if (!/raccoon/i.test(banner)) return { state: "broken" };
	const version = parseRccVersion(banner);
	if (version && !isAtLeast(version, MIN_RCC_VERSION)) return { state: "old", version: version.join(".") };
	return { state: "ok" };
}

const needs = `Raccoon needs ${MIN_RCC_VERSION.join(".")} or newer`;

/**
 * Which rcc to run: the one chosen in preferences, then an installed one, then
 * the copy the extension ships.
 *
 * `bundled` is a function because preparing that copy writes to disk, and an
 * extension that found an installed rcc has no reason to.
 */
export function findRcc({
	preferred,
	installed,
	bundled,
	probe = probeRcc,
}: {
	preferred: string | undefined;
	installed: string[];
	bundled: () => string;
	probe?: (path: string) => Probe;
}): FoundRcc {
	const chosen = preferred?.trim().replace(/^~(?=\/)/, homedir());
	if (chosen) {
		const result = probe(chosen);
		if (result.state === "ok") return { path: chosen, bundled: false };
		if (result.state === "missing") throw new RccPathError(chosen, "is not an executable file");
		if (result.state === "broken") throw new RccPathError(chosen, "did not answer as rcc");
		return { path: bundled(), bundled: true, notice: `${chosen} is ${result.version}. ${needs}.` };
	}

	let notice: string | undefined;
	for (const path of installed) {
		const result = probe(path);
		if (result.state === "ok") return { path, bundled: false, notice };
		if (result.state === "old") notice ??= `${path} is ${result.version}. ${needs}.`;
		if (result.state === "broken") notice ??= `${path} did not run.`;
	}
	return { path: bundled(), bundled: true, notice };
}
