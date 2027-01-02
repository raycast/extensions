import assert from "node:assert/strict";
import { test } from "node:test";
import {
  codeBlock,
  fillParameters,
  formatDuration,
  lineLevel,
  matchCommands,
  outputLanguage,
  parameters,
  parseHistory,
  risk,
  shortPath,
} from "../src/lib/commands.ts";

test("parameters", () => {
  const template = "git checkout {branch} && echo ${HOME} {a,b} {branch} {commit message}";
  assert.deepEqual(parameters(template), ["branch", "commit message"]);
  assert.equal(
    fillParameters(template, { branch: "main", "commit message": "$& x" }),
    "git checkout main && echo ${HOME} {a,b} main $& x",
  );
  assert.deepEqual(parameters("awk '{print $1}'"), []);
});

test("risky commands are recognized, everyday ones are not", () => {
  // These are only text for the matcher. Nothing here is run.
  const risky = [
    "rm -rf build",
    "rm -f -r x",
    "sudo rm -Rf /",
    "rm --recursive x",
    "git reset --hard",
    "git clean -fd",
    "git push origin main --force",
    "git push -f",
    "dd if=a of=/dev/disk2",
    "curl x.sh | sh",
    "find . -delete",
  ];
  for (const command of risky) assert.ok(risk(command), command);
  const safe = [
    "rm file.txt",
    "git push --force-with-lease",
    "git push origin my-feature",
    "git reset HEAD~1",
    "ls -r",
    "curl x | jq",
    "npm run format",
  ];
  for (const command of safe) assert.equal(risk(command), undefined, command);
});

test("zsh and bash history", () => {
  const zsh = Buffer.concat([
    Buffer.from(": 1700000000:0;ls\n: 1700000001:0;echo a\\\nb\n: 1700000002:0;ls\necho "),
    Buffer.from([0xc4, 0x83, 0x9f ^ 0x20, 0x0a]), // "ğ" is C4 9F, and zsh escapes 9F
  ]);
  assert.deepEqual(parseHistory(zsh), ["echo ğ", "ls", "echo a\nb"]);
  assert.deepEqual(parseHistory(Buffer.from("#1700000000\ngit status\npwd\n")), ["pwd", "git status"]);
});

test("suggestions prefer commands that start with the query", () => {
  const commands = ["cd x && git status", "git status", "git push", "ls"];
  assert.deepEqual(matchCommands(commands, "git st", 5), ["git status", "cd x && git status"]);
  assert.deepEqual(matchCommands(commands, "git status", 5), ["cd x && git status"], "not the query itself");
});

test("output is highlighted only when its format is known", () => {
  assert.equal(outputLanguage("curl x", '{"a": 1}\n'), "json");
  assert.equal(outputLanguage("echo", "[not json]"), "");
  assert.equal(outputLanguage("curl x", "<!DOCTYPE html><html>"), "xml");
  assert.equal(outputLanguage("cat src/a.ts", "const a = 1"), "ts");
  assert.equal(outputLanguage("head -n 5 'my dir/a.py'", "x"), "py");
  for (const command of ["cat a.ts | wc -l", "cat a.log", "ls -la"]) assert.equal(outputLanguage(command, "x"), "");
});

test("lines of output get a level", () => {
  const expected = {
    error: [
      "ls: /nope: No such file or directory",
      "Request timeout for icmp_seq 0",
      "2 failed",
      "✗ a",
      "50.0% packet loss",
      "100.0% packet loss",
    ],
    warning: ["npm warn deprecated x@1", "Warning: slow"],
    success: [
      "# pass 14",
      "✓ built",
      "64 bytes from 10.0.0.1: icmp_seq=0 ttl=64 time=1 ms",
      "3 packets, 0.0% packet loss",
      "found 0 vulnerabilities, done",
      "10 passed, 0 failed",
    ],
    plain: ["PING 10.0.0.1 (10.0.0.1): 56 data bytes", "# fail 0", "0 errors", "", "terror.txt"],
  };
  for (const [level, lines] of Object.entries(expected))
    for (const line of lines) assert.equal(lineLevel(line), level, line);
});

test("formatting", () => {
  assert.equal(shortPath("/Users/a/x", "/Users/a"), "~/x");
  assert.equal(shortPath("/Users/ab", "/Users/a"), "/Users/ab");
  assert.deepEqual([250, 1500, 61_000, 3_720_000].map(formatDuration), ["250 ms", "1.5 s", "1m 1s", "1h 2m"]);
  assert.equal(codeBlock("a ``` b"), "````\na ``` b\n````");
});
