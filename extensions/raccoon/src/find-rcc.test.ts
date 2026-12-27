import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findRcc, probeRcc, RccPathError } from "./find-rcc.ts";

const dir = mkdtempSync(join(tmpdir(), "find rcc "));

function fake(name: string, body: string, mode = 0o755): string {
	const path = join(dir, name);
	writeFileSync(path, `#!/bin/bash\n${body}\n`);
	chmodSync(path, mode);
	return path;
}

const good = fake("good", 'echo "Raccoon version 1.0.4"');
const newest = fake("newest", 'echo "Raccoon version 2.3.0"');
const old = fake("old", 'echo "Raccoon version 0.16.0"');
const unreadable = fake("unreadable", 'echo "Raccoon, somehow"');
const crashes = fake("crashes", "exit 1");
const other = fake("other", 'echo "something else 9.9.9"');
const notExecutable = fake("plain", 'echo "Raccoon version 1.0.4"', 0o644);
const missing = join(dir, "nowhere");

const find = (preferred: string | undefined, installed: string[] = []) =>
	findRcc({ preferred, installed, bundled: () => "/included/rcc" });

test("a Mac with no rcc gets the included copy, and nothing to be warned about", () => {
	assert.deepEqual(find("", [missing]), { path: "/included/rcc", bundled: true, notice: undefined });
});

test("an installed rcc is used in order, and the included copy is not even prepared", () => {
	const bundled = () => assert.fail("prepared a copy nobody needs");
	assert.equal(findRcc({ preferred: undefined, installed: [missing, good, newest], bundled }).path, good);
});

test("the preference wins over an installed rcc", () => {
	assert.deepEqual(find(newest, [good]), { path: newest, bundled: false });
	assert.equal(find(`  ${newest} `, [good]).path, newest);
});

test("an rcc that is too old gives way to the included copy, and says so", () => {
	for (const found of [find("", [old]), find(old, [good])]) {
		assert.equal(found.path, "/included/rcc");
		assert.match(found.notice ?? "", /old is 0\.16\.0\. Raccoon needs 1\.0\.1 or newer/);
	}
});

test("an old rcc does not hide a good one further down", () => {
	assert.equal(find("", [old, good]).path, good);
});

test("an installed rcc that does not run gives way too", () => {
	const found = find("", [crashes]);
	assert.ok(found.bundled);
	assert.match(found.notice ?? "", /did not run/);
});

test("a preference that does not work is an error, never a silent fallback", () => {
	for (const path of [missing, dir, notExecutable]) {
		assert.throws(() => find(path, [good]), { name: "RccPathError", message: /is not an executable file/ });
	}
	for (const path of [crashes, other]) {
		assert.throws(() => find(path, [good]), { name: "RccPathError", message: /did not answer as rcc/ });
	}
	assert.throws(() => find(missing, [good]), RccPathError);
});

test("a tilde in the preference means the home folder", () => {
	const seen: string[] = [];
	findRcc({
		preferred: "~/bin/rcc",
		installed: [],
		bundled: () => "",
		probe: (path) => {
			seen.push(path);
			return { state: "ok" };
		},
	});
	assert.deepEqual(seen, [join(homedir(), "bin/rcc")]);
});

test("a Raccoon whose version cannot be read is let through", () => {
	assert.deepEqual(probeRcc(unreadable), { state: "ok" });
});
