import { randomUUID } from "node:crypto";
import {
	chmodSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

/**
 * The copy of rcc this extension ships, made runnable.
 *
 * The scripts in `assets/rcc` are only ever read. They are run from a copy in
 * the extension's support folder instead, for two reasons:
 *
 * - `rcc` execs its own scripts, so they need the executable bit, and nothing
 *   promises that packaging keeps it. Setting it in place would mean writing
 *   into the extension's own folder.
 * - A scheduled audit outlives the screen that asked for it. launchd keeps the
 *   path it was given, and the extension's folder moves when it is updated.
 *
 * Layout: `<support>/rcc/<version>/` holds a copy, and `<support>/rcc/current`
 * is a link to the one in use. Callers go through the link, so its path never
 * changes.
 */

const CURRENT = "current";
/** Prefix of folders being built or thrown away. */
const TEMPORARY = ".tmp-";
/** A temporary folder older than this belongs to a run that was interrupted. */
const ABANDONED_AFTER_MS = 60 * 60 * 1000;

function filesIn(dir: string): string[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1));
}

function isScript(file: string): boolean {
	return file === "rcc" || file.startsWith("bin/");
}

/** Whether `copy` holds every file of `source`, unchanged and runnable. */
function isComplete(source: string, copy: string): boolean {
	try {
		return filesIn(source).every((file) => {
			const path = join(copy, file);
			const runnable = !isScript(file) || (statSync(path).mode & 0o100) !== 0;
			return runnable && readFileSync(path).equals(readFileSync(join(source, file)));
		});
	} catch {
		return false;
	}
}

/** Write the files out rather than copy them, so no permission or attribute of the packaged ones comes along. */
function writeCopy(source: string, target: string): void {
	for (const file of filesIn(source)) {
		const path = join(target, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, readFileSync(join(source, file)));
		chmodSync(path, isScript(file) ? 0o755 : 0o644);
	}
}

function renameIfThere(from: string, to: string): void {
	try {
		renameSync(from, to);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
}

/** Rename a folder, unless one with something in it is already there. */
function renamed(from: string, to: string): boolean {
	try {
		renameSync(from, to);
		return true;
	} catch (error) {
		const { code } = error as NodeJS.ErrnoException;
		if (code === "ENOTEMPTY" || code === "EEXIST") return false;
		throw error;
	}
}

/**
 * Put a finished copy at `target`.
 *
 * Built next to it and renamed, so `target` is either absent or whole. No lock:
 * commands opened together each build their own, the first rename wins, and the
 * others find the winner's copy complete and drop theirs. The rename is tried
 * before anything is moved aside: a copy that was missing a moment ago may be
 * the winner's by now, and must not be taken from under a command running it.
 */
function place(source: string, root: string, target: string): void {
	const staging = join(root, `${TEMPORARY}${randomUUID()}`);
	try {
		writeCopy(source, staging);
		if (renamed(staging, target) || isComplete(source, target)) return;
		// What is there is not whole: a file was deleted or changed.
		renameIfThere(target, join(root, `${TEMPORARY}${randomUUID()}`));
		if (renamed(staging, target) || isComplete(source, target)) return;
		throw new Error(`Could not prepare the included rcc in ${target}.`);
	} finally {
		rmSync(staging, { recursive: true, force: true });
	}
}

/** Point `current` at `version`, in one step: the link is never missing. */
function pointCurrentAt(root: string, version: string): void {
	const link = join(root, CURRENT);
	try {
		if (readlinkSync(link) === version) return;
	} catch {
		// Not there yet.
	}
	const next = join(root, `${TEMPORARY}${randomUUID()}`);
	symlinkSync(version, next);
	renameSync(next, link);
}

/** Drop other versions, and what an interrupted run left behind. */
function tidy(root: string, version: string): void {
	for (const name of readdirSync(root)) {
		if (name === CURRENT || name === version) continue;
		const path = join(root, name);
		try {
			if (name.startsWith(TEMPORARY) && Date.now() - statSync(path).mtimeMs < ABANDONED_AFTER_MS) continue;
			rmSync(path, { recursive: true, force: true });
		} catch {
			// Another command is tidying the same folder.
		}
	}
}

/**
 * Make sure the shipped rcc is ready to run, and return its stable folder.
 *
 * `source` is `assets/rcc`; `support` is the extension's support folder. Only
 * ever touches `<support>/rcc`.
 */
export function prepareBundledRcc(source: string, support: string): string {
	const version = readFileSync(join(source, "VERSION"), "utf8").trim();
	const root = join(support, "rcc");
	const target = join(root, version);
	mkdirSync(root, { recursive: true });
	if (!isComplete(source, target)) place(source, root, target);
	pointCurrentAt(root, version);
	tidy(root, version);
	return join(root, CURRENT);
}
