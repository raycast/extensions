import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	chmodSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { prepareBundledRcc } from "./bundled-rcc.ts";
import { MIN_RCC_VERSION, probeRcc } from "./find-rcc.ts";
import { isAtLeast, parseRccVersion } from "./rcc-version.ts";
import { fixCommand, terminalScript } from "./terminal.ts";

const SHIPPED = "assets/rcc";
const VERSION = readFileSync(join(SHIPPED, "VERSION"), "utf8").trim();

// A space in the path on purpose: the real one is under "Application Support".
const support = () => mkdtempSync(join(tmpdir(), "raycast support "));

/** The shipped scripts as a careless packager leaves them: nothing executable, nothing writable. */
function packaged(version = VERSION): string {
	const dir = join(mkdtempSync(join(tmpdir(), "raycast assets ")), "rcc");
	cpSync(SHIPPED, dir, { recursive: true });
	writeFileSync(join(dir, "VERSION"), `${version}\n`);
	execFileSync("/bin/chmod", ["-R", "a-wx,a+rX", dir]);
	execFileSync("/usr/bin/find", [dir, "-type", "f", "-exec", "/bin/chmod", "444", "{}", "+"]);
	return dir;
}

function fingerprint(dir: string): string {
	const hash = createHash("sha256");
	for (const name of (readdirSync(dir, { recursive: true }) as string[]).sort()) {
		const info = statSync(join(dir, name));
		hash.update(`${name} ${info.mode} ${info.mtimeMs}`);
		if (info.isFile()) hash.update(readFileSync(join(dir, name)));
	}
	return hash.digest("hex");
}

test("what is shipped is scripts only, from the tag it names, new enough for every screen", () => {
	const files = (readdirSync(SHIPPED, { recursive: true }) as string[]).filter((f) =>
		statSync(join(SHIPPED, f)).isFile(),
	);
	for (const file of files) {
		assert.ok(!readFileSync(join(SHIPPED, file)).includes(0), `${file} is not text`);
	}
	assert.match(readFileSync(join(SHIPPED, "SOURCE.md"), "utf8"), new RegExp(`^- Tag: v${VERSION}$`, "m"));
	assert.ok(readFileSync("README.md", "utf8").includes(`The included copy is **rcc ${VERSION}**`));
	const version = parseRccVersion(VERSION);
	assert.ok(version && isAtLeast(version, MIN_RCC_VERSION));
});

test("it runs even when packaging lost the executable bit, and leaves both folders as they were", async () => {
	const assets = packaged();
	const before = fingerprint(assets);
	const current = prepareBundledRcc(assets, support());
	const rcc = join(current, "rcc");
	assert.deepEqual(probeRcc(rcc), { state: "ok" });

	const copy = fingerprint(realpathSync(current));
	const { stdout } = await promisify(execFile)(rcc, ["disk", "--json"]);
	assert.ok(JSON.parse(stdout));
	assert.equal(fingerprint(assets), before, "something wrote into the extension's own folder");
	assert.equal(fingerprint(realpathSync(current)), copy, "running rcc changed its own files");
});

test("a second look at a finished copy rewrites nothing", () => {
	const assets = packaged();
	const dir = support();
	const current = prepareBundledRcc(assets, dir);
	const before = fingerprint(realpathSync(current));
	prepareBundledRcc(assets, dir);
	assert.equal(fingerprint(realpathSync(current)), before);
	assert.deepEqual(readdirSync(join(dir, "rcc")).sort(), [VERSION, "current"]);
});

test("a copy with a file missing, changed or not executable is replaced", () => {
	const assets = packaged();
	const dir = support();
	const current = prepareBundledRcc(assets, dir);
	const damage = [
		() => rmSync(join(current, "lib/core/common.sh")),
		() => writeFileSync(join(current, "bin/disk.sh"), "echo changed"),
		() => chmodSync(join(current, "bin/ports.sh"), 0o644),
	];
	for (const harm of damage) {
		harm();
		prepareBundledRcc(assets, dir);
		assert.ok(readFileSync(join(current, "lib/core/common.sh")).length > 0);
		assert.ok(readFileSync(join(current, "bin/disk.sh")).equals(readFileSync(join(SHIPPED, "bin/disk.sh"))));
		assert.ok(statSync(join(current, "bin/ports.sh")).mode & 0o100);
	}
});

test("what an interrupted run left behind is not used, and is cleaned up once it is old", () => {
	const assets = packaged();
	const dir = support();
	const abandoned = join(dir, "rcc", ".tmp-abandoned");
	const recent = join(dir, "rcc", ".tmp-recent");
	mkdirSync(abandoned, { recursive: true });
	mkdirSync(recent);
	utimesSync(abandoned, 0, 0);
	assert.deepEqual(probeRcc(join(prepareBundledRcc(assets, dir), "rcc")), { state: "ok" });
	assert.deepEqual(readdirSync(join(dir, "rcc")).sort(), [".tmp-recent", VERSION, "current"]);
});

test("four commands opened together all get a working rcc", async () => {
	const assets = packaged();
	const run = promisify(execFile);
	const script = `
		import { execFileSync } from "node:child_process";
		import { prepareBundledRcc } from ${JSON.stringify(join(process.cwd(), "src/bundled-rcc.ts"))};
		const dir = prepareBundledRcc(process.argv[1], process.argv[2]);
		process.stdout.write(execFileSync(dir + "/rcc", ["--version"], { encoding: "utf8" }));
	`;
	for (let round = 0; round < 5; round++) {
		const dir = support();
		const results = await Promise.all(
			[1, 2, 3, 4].map(() => run(process.execPath, ["--input-type=module", "-e", script, assets, dir])),
		);
		for (const { stdout } of results) assert.match(stdout, new RegExp(`Raccoon version ${VERSION}`));
		assert.deepEqual(readdirSync(join(dir, "rcc")).sort(), [VERSION, "current"]);
	}
});

test("a scheduled audit survives an update of the extension", () => {
	const dir = support();
	const home = support();
	// RACCOON_TEST: the agent is written, and the real launchd is left alone.
	const env = { ...process.env, HOME: home, RACCOON_TEST: "1" };
	const current = prepareBundledRcc(packaged(), dir);
	execFileSync(join(current, "bin/audit.sh"), ["--schedule", "weekly"], { env });

	// Read by macOS's own parser, as launchd will: one argument per string,
	// spaces included.
	const plist = join(home, "Library/LaunchAgents/com.raccoon.audit.plist");
	const [program, ...args] = JSON.parse(
		execFileSync("/usr/bin/plutil", ["-extract", "ProgramArguments", "json", "-o", "-", plist], {
			encoding: "utf8",
		}),
	) as string[];
	assert.equal(program, join(current, "bin/audit.sh"));
	assert.match(program, / /, "this test needs a space in the path");
	// Under RACCOON_TEST administrator rights are never asked for, so the deep
	// audit starts, says so and stops there.
	const started = spawnSync(program, args, { env, encoding: "utf8" });
	assert.equal(started.status, 0, started.stderr);
	assert.match(started.stderr, /Deep scan requires sudo/);

	prepareBundledRcc(packaged("99.0.0"), dir);
	assert.deepEqual(readdirSync(join(dir, "rcc")).sort(), ["99.0.0", "current"]);
	assert.match(execFileSync(program, ["--list-checks"], { env, encoding: "utf8" }), /core/);
	assert.match(execFileSync(join(current, "rcc"), ["--version"], { encoding: "utf8" }), /99\.0\.0/);
});

test("a fix opened in Terminal runs from a path with a space, and sudo is never given that path", () => {
	const dir = support();
	const rcc = join(prepareBundledRcc(packaged(), dir), "rcc");
	assert.match(rcc, / /, "this test needs a space in the path");

	// Stand-ins found before the real ones: nothing on this Mac is changed.
	const bin = support();
	const log = join(bin, "sudo.log");
	const stub = (name: string, body: string) =>
		writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
	stub("sudo", `echo "$*" >> '${log}'\ncase "$*" in *--getstealthmode*) echo "Stealth mode disabled" ;; esac`);
	for (const name of ["softwareupdate", "osascript", "system_profiler"]) stub(name, "exit 0");

	// The line as Terminal receives it: AppleScript undoes its own quoting, then
	// a shell reads the rest.
	const literal = terminalScript(fixCommand(rcc, ["Stealth Mode"])).match(/do script (".*")$/m)?.[1];
	const line = execFileSync("/usr/bin/osascript", ["-e", `return ${literal}`], { encoding: "utf8" }).trimEnd();
	const env: NodeJS.ProcessEnv = { ...process.env };
	delete env.RACCOON_TEST;
	const run = spawnSync("/bin/zsh", ["-fc", line], {
		encoding: "utf8",
		env: { ...env, HOME: support(), PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin` },
		timeout: 120_000,
	});

	assert.match(run.stdout, /Fixed Stealth Mode/, run.stderr);
	assert.equal(run.stdout.match(/Fixed /g)?.length, 1, "more than the one fix asked for was applied");
	const asRoot = readFileSync(log, "utf8");
	assert.match(asRoot, /socketfilterfw --setstealthmode on/);
	assert.ok(!asRoot.includes(dir), "sudo was given a path inside the support folder");
});
