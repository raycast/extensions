import { homedir } from "node:os";
import { join } from "node:path";
import { keyLevel, type SshKey } from "./ssh-json.ts";
import { appleScriptQuote, shellQuote } from "./terminal.ts";

/**
 * The shell command behind Enter and Cmd+Enter, one builder per command that
 * has something to put right.
 *
 * These are here, apart from the views, because this is the part that must be
 * correct: a wrong argument kills the wrong process or forgets the wrong
 * network. Every one is a pure function over the values the CLI reported, every
 * value goes through shellQuote, and every one has a test.
 *
 * Where a command needs administrator rights it is written with a plain attempt
 * first and sudo as the fallback, so nothing asks for a password it does not
 * need. Terminal is where these run, so sudo has somewhere to prompt.
 */

const q = shellQuote;

/** `kill 123 456` — asks the processes to quit. Not -9: that skips cleanup. */
export function killPids(pids: number[]): string {
	const valid = pids.filter((p) => Number.isInteger(p) && p > 1);
	if (valid.length === 0) throw new Error("No process to quit.");
	return `kill ${valid.join(" ")}`;
}

/**
 * Empty the Trash through Finder, so it behaves like emptying it by hand.
 *
 * Not Raycast's `trash()`: that API moves a path *into* the Trash and has no
 * counterpart for emptying it. Finder is the one thing on the system that
 * empties every volume's Trash at once and honours the reader's own settings
 * for it.
 */
export function emptyTrash(): string {
	return `osascript -e 'tell application "Finder" to empty trash'`;
}

/** Delete Xcode's build cache. The directory itself stays. */
export function clearDerivedData(): string {
	return `rm -rf ~/Library/Developer/Xcode/DerivedData/* && echo 'DerivedData cleared'`;
}

/** Shut every booted simulator down. simctl takes "all" for exactly this. */
export function shutdownSimulators(): string {
	return "xcrun simctl shutdown all";
}

/**
 * Remove a dangling symlink.
 *
 * A link the reader owns is deleted with a plain `rm`: asking for a password to
 * delete your own file is how a tool teaches people to type it without reading.
 * The scan covers every directory on PATH, though, so a link can also sit in a
 * root-owned one - and only then is sudo written into the command, as a
 * fallback after the plain attempt, with the screen saying it may be needed.
 */
export function removeSymlink(links: string[], home: string = homedir()): string {
	if (links.length === 0) throw new Error("No symlink to remove.");
	const args = links.map(q).join(" ");
	return needsRoot(links, home) ? `rm -f ${args} 2>/dev/null || sudo rm -f ${args}` : `rm -f ${args}`;
}

/**
 * Whether deleting these links may have to ask for a password.
 *
 * The links come from every directory on PATH, not from the home directory, so
 * one of them can sit in a place only root can write - and then the plain `rm`
 * is refused and the fallback runs as root. The screen says so before it is
 * agreed to rather than after.
 */
export function needsRoot(links: string[], home: string = homedir()): boolean {
	return links.some((link) => !link.startsWith(`${home}/`));
}

/** Forget a remembered Wi-Fi network. Needs admin rights, always. */
export function forgetNetworks(iface: string, ssids: string[]): string {
	if (ssids.length === 0) throw new Error("No network to forget.");
	return ssids.map((s) => `sudo networksetup -removepreferredwirelessnetwork ${q(iface)} ${q(s)}`).join(" && ");
}

/** Remove an item from Login Items, the same list System Settings shows. */
export function removeLoginItems(names: string[]): string {
	if (names.length === 0) throw new Error("No login item to remove.");
	// Quoted twice on purpose: once as an AppleScript string, then the whole
	// script as one shell argument. A name with an apostrophe in it used to end
	// the shell quote early and run whatever followed it.
	return names
		.map((n) => `osascript -e ${q(`tell application "System Events" to delete login item ${appleScriptQuote(n)}`)}`)
		.join("; ");
}

/**
 * Stop a launch agent for this login session.
 *
 * The CLI reports the agent's label, which is what bootout takes. If the label
 * is wrong the command says so in Terminal rather than failing silently, which
 * is the reason this runs where it can be read.
 */
export function bootoutAgents(labels: string[]): string {
	if (labels.length === 0) throw new Error("No agent to stop.");
	return labels.map((l) => `launchctl bootout gui/$(id -u)/${q(l)}`).join("; ");
}

/**
 * Delete an expired certificate from the login keychain, by SHA-256.
 *
 * Scoped to login.keychain-db on purpose: the System keychain holds roots that
 * other software depends on, and an expired one there is not the reader's to
 * clean up from a list. By hash, not by name: `-c NAME` deletes the first
 * certificate with that name, and names repeat — the expired WWDR root on one
 * Mac shares its name with a valid one.
 */
export function deleteCertificates(sha256s: string[]): string {
	const valid = sha256s.filter((h) => /^[0-9A-Fa-f]{64}$/.test(h));
	if (valid.length === 0) throw new Error("No certificate to delete.");
	return valid.map((h) => `security delete-certificate -Z ${q(h)} ~/Library/Keychains/login.keychain-db`).join("; ");
}

/** Reclaim Docker's disk: stopped containers, dangling images, unused volumes. */
export function dockerPrune(): string {
	return "docker system prune --volumes -f";
}

/** Start a Time Machine backup now. */
export function startBackup(): string {
	return "tmutil startbackup --auto";
}

/**
 * Every user's ports. lsof shows a non-root caller only its own sockets and
 * does not say so: sshd on 22 is invisible from the list a port check exists to
 * produce. This is the one screen whose answer needs the other half, and the
 * other half needs a terminal to ask for the password.
 *
 * Only Apple's lsof runs as root, by absolute path and with fixed arguments.
 * Never rcc: its scripts sit in folders this user can write to, so running them
 * as root would hand root to anything able to edit them.
 */
export function everyUsersPorts(): string {
	return "sudo /usr/sbin/lsof -nP -iTCP -iUDP";
}

/** Show every place a name resolves from, in PATH order. */
export function whichAll(name: string): string {
	return `which -a ${q(name)}`;
}

/**
 * Push a repository whose commits exist only on this disk.
 *
 * `--` is not needed here and no branch is named on purpose: pushing the
 * current branch to its own upstream is what the row is about, and naming a
 * branch would be this extension deciding where the work belongs.
 */
export function gitPush(path: string): string {
	return `cd ${q(path)} && git push`;
}

/** Push several repositories, stopping at the first that refuses. */
export function gitPushAll(paths: string[]): string {
	if (paths.length === 0) throw new Error("No repository to push.");
	return paths.map((p) => `(${gitPush(p)})`).join(" && ");
}

/** Open a repository in Terminal with its state already printed. */
export function repoStatus(path: string): string {
	return `cd ${q(path)} && git status`;
}

/** One settings pane, opened at the section that owns the setting. */
export const SETTINGS = {
	battery: "x-apple.systempreferences:com.apple.preference.battery",
	storage: "x-apple.systempreferences:com.apple.settings.Storage",
	network: "x-apple.systempreferences:com.apple.Network-Settings.extension",
	timeMachine: "x-apple.systempreferences:com.apple.settings.TimeMachine",
	loginItems: "x-apple.systempreferences:com.apple.LoginItems-Settings.extension",
} as const;

export function openSettings(pane: string): string {
	return `open ${q(pane)}`;
}

/** Reveal a path in Finder. */
export function reveal(path: string): string {
	return `open -R ${q(path)}`;
}

/** Open an application by name. */
export function openApp(app: string): string {
	return `open -a ${q(app)}`;
}

/** Where a key by that name lives. The CLI reports the name, not the path. */
export const sshKeyPath = (name: string) => join(homedir(), ".ssh", name);

/**
 * What to do about one SSH key, or nothing when it is already right.
 *
 * Here rather than in the view for the reason every other builder is: the key
 * name comes from the CLI's report, so it is quoted rather than trusted, and
 * that is the part worth a test.
 */
export function sshFix(key: SshKey): { title: string; command: string } | undefined {
	const path = q(sshKeyPath(key.name));
	switch (keyLevel(key)) {
		case "unprotected":
			return { title: "Add a Passphrase", command: `ssh-keygen -p -f ${path}` };
		case "loose-perms":
			return { title: "Set Mode to 600", command: `chmod 600 ${path} && ls -l ${path}` };
		case "orphan":
			return {
				title: "Regenerate the Public Key",
				command: `ssh-keygen -y -f ${path} | tee ${q(`${sshKeyPath(key.name)}.pub`)}`,
			};
		case "ok":
			return undefined;
	}
}
