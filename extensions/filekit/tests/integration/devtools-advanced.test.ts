import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { buildProjectContext, estimateTokens } from "../../src/lib/dev/context";
import { fileLink, gitStatus, mermaidStructure, projectHealth, remoteToWeb, repoInfo } from "../../src/lib/dev/git";
import {
  analyzeLog,
  codeStats,
  countLineKinds,
  diffEnv,
  infraKind,
  inspectInfra,
  jsonLinesToCsv,
  parseConfig,
  planProjectReplace,
  replaceInText,
  structuralDiff,
} from "../../src/lib/dev/projectdev";
import { buildMatcher } from "../../src/lib/dev/search";
import { realpath } from "node:fs/promises";
import { tempDir } from "../helpers";

const run = promisify(execFile);

async function project() {
  const root = await tempDir();
  await mkdir(join(root, "src"));
  await mkdir(join(root, "tests"));
  await mkdir(join(root, "node_modules", "x"), { recursive: true });
  await mkdir(join(root, "docs"));
  await writeFile(join(root, "README.md"), "# App\n");
  await writeFile(join(root, "package.json"), '{"name":"app"}\n');
  await writeFile(join(root, "package-lock.json"), "{}\n");
  await writeFile(join(root, ".gitignore"), "dist/\n*.log\n");
  await writeFile(join(root, ".env"), "API_KEY=abc\n");
  await writeFile(
    join(root, "src", "index.ts"),
    "// entry\nexport const a = 1;\n\n/* block\n comment */\nconsole.log(a);\n",
  );
  await writeFile(join(root, "src", "config.ts"), 'export const key = "AKIAIOSFODNN7EXAMPLE";\n');
  await writeFile(join(root, "src", "logo.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0]));
  await writeFile(join(root, "tests", "a.test.ts"), "test('x', () => {});\n");
  await writeFile(join(root, "docs", "guide.md"), "guide\n");
  await writeFile(join(root, "debug.log"), "noise\n");
  await writeFile(join(root, "node_modules", "x", "i.js"), "x\n");
  return root;
}

describe("project context for AI", () => {
  it("collects source, skips secrets, dependencies, tests and binaries", async () => {
    const root = await project();
    const r = await buildProjectContext(root, "md");
    expect(r.files).toEqual(["README.md", "package.json", "src/index.ts"]);
    // Hidden files such as .env are never collected; a secret inside a normal file excludes it.
    expect(r.excluded).toEqual([{ path: "src/config.ts", reason: "contains what looks like a secret" }]);
    expect(r.text).not.toContain("API_KEY");
    expect(r.text).toContain("## src/index.ts\n\n```typescript\n// entry");
    expect(r.text).toContain("```\nREADME.md\npackage.json\nsrc/\n  index.ts\n```");
    expect(r.text).not.toContain("AKIA");
    expect(r.tokens).toBe(estimateTokens(r.chars));
    const withTests = await buildProjectContext(root, "txt", { includeTests: true, includeDocs: true, tree: false });
    expect(withTests.files).toEqual(["README.md", "docs/guide.md", "package.json", "src/index.ts", "tests/a.test.ts"]);
    expect(withTests.text.startsWith("===== README.md =====")).toBe(true);
    const json = JSON.parse((await buildProjectContext(root, "json")).text);
    expect(json.files.map((f: { path: string }) => f.path)).toEqual(["README.md", "package.json", "src/index.ts"]);
    const xml = (await buildProjectContext(root, "xml")).text;
    expect(xml).toContain('<file path="src/index.ts"><![CDATA[');
    const small = await buildProjectContext(root, "md", { maxChars: 20 });
    expect(small.excluded.some((e) => e.reason === "over the size budget")).toBe(true);
  });
});

describe("project-wide replace", () => {
  it("previews replacements with regex groups and leaves files alone", async () => {
    const root = await project();
    expect(replaceInText("a1 b22", /([a-z])(\d+)/, "$2$1", true)).toEqual({ text: "1a 22b", count: 2 });
    expect(replaceInText("x.y x.y", buildMatcher("x.y", {}), "$1", false)).toEqual({ text: "$1 $1", count: 2 });
    const plan = await planProjectReplace([root], "console.log", "logger.info");
    expect(plan.map((p) => p.path)).toEqual([join(root, "src", "index.ts")]);
    expect(plan[0].lines).toEqual([{ line: 6, before: "console.log(a);", after: "logger.info(a);" }]);
    expect(await planProjectReplace([root], "", "x")).toEqual([]);
  });
});

describe("code statistics", () => {
  it("counts code, comments and blank lines per language", async () => {
    expect(countLineKinds("// a\ncode\n\n/* x\n y */\nmore\n", "TypeScript")).toEqual({
      code: 2,
      comment: 3,
      blank: 1,
    });
    expect(countLineKinds("#!/bin/sh\n# c\necho\n", "Shell")).toEqual({ code: 2, comment: 1, blank: 0 });
    const s = await codeStats(await project());
    expect(s.languages.find((l) => l.language === "TypeScript")).toMatchObject({ files: 3, comment: 3 });
    expect(s.largest[0]).toMatchObject({ path: "src/index.ts", lines: 6 });
  });
});

describe("config comparison", () => {
  it("compares .env files without revealing values", () => {
    expect(diffEnv("A=1\nB=2\nC=3\n", "B=2\nC=4\nD=5\n")).toEqual({
      onlyA: ["A"],
      onlyB: ["D"],
      different: ["C"],
      same: ["B"],
    });
  });

  it("finds drift between JSON and YAML configs", () => {
    const a = parseConfig('{"db":{"host":"a","port":5432},"flags":["x"]}');
    const b = parseConfig("db:\n  host: b\n  port: 5432\n  pool: 5\nflags: [x, y]\n");
    expect(structuralDiff(a, b)).toEqual([
      { path: "db.host", kind: "changed", from: "a", to: "b" },
      { path: "db.pool", kind: "added", to: "5" },
      { path: "flags[1]", kind: "added", to: "y" },
    ]);
    expect(structuralDiff({ a: 1 }, { a: 1 })).toEqual([]);
  });
});

describe("infrastructure files", () => {
  it("flags common Dockerfile, Compose, Kubernetes and Terraform issues", () => {
    const docker = inspectInfra(
      "Dockerfile",
      "FROM node:latest\nENV API_TOKEN=xyz\nEXPOSE 3000\nRUN apt-get install -y curl\n",
    );
    expect(docker.filter((f) => f.level === "warning").map((f) => f.title)).toEqual([
      "Unpinned base image",
      "Runs as root",
      "apt-get without --no-install-recommends",
      "Secret in ENV or ARG",
    ]);
    const compose = inspectInfra(
      "docker-compose.yml",
      "services:\n  web:\n    image: nginx\n    ports: ['80:80']\n    privileged: true\n    environment:\n      DB_PASSWORD: hunter22\n",
    );
    expect(compose.map((f) => f.title)).toEqual([
      "Service web",
      "web: unpinned image",
      "web: privileged",
      "web: secret in environment",
    ]);
    const k8s = inspectInfra(
      "deploy.yaml",
      "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 2\n  template:\n    spec:\n      containers:\n        - name: api\n          image: api:1.2\n",
    );
    expect(k8s.map((f) => f.title)).toEqual([
      "Deployment api",
      "api: no resource limits",
      "api: no probes",
      "api: replicas",
    ]);
    const tf = inspectInfra(
      "main.tf",
      'provider "aws" {}\nresource "aws_s3_bucket" "b" {}\nresource "aws_security_group" "g" {\n  cidr_blocks = ["0.0.0.0/0"]\n}\n',
    );
    expect(tf.map((f) => f.title)).toEqual([
      "Provider",
      "2 resources",
      "Open to the internet",
      "No version constraints",
    ]);
    expect(infraKind("notes.yaml", "a: 1")).toBeUndefined();
    expect(inspectInfra("notes.yaml", "a: 1")).toEqual([]);
  });
});

describe("logs", () => {
  it("counts levels, hours and repeated messages", () => {
    const text = [
      "2024-05-01 13:00:01 INFO Started in 120 ms",
      "2024-05-01 13:05:00 ERROR Failed to load user 4411",
      "2024-05-01 14:00:00 ERROR Failed to load user 98",
      '{"time":"2024-05-01T14:30:00Z","level":"warn","msg":"Slow query 300ms"}',
      "",
    ].join("\n");
    const r = analyzeLog(text);
    expect(r).toMatchObject({
      lines: 4,
      levels: { INFO: 1, ERROR: 2, WARN: 1 },
      jsonLines: 1,
      first: "2024-05-01 13:00:01",
      last: "2024-05-01T14:30:00",
    });
    expect(r.perHour).toEqual([
      ["2024-05-01 13", 2],
      ["2024-05-01 14", 2],
    ]);
    expect(r.top[0]).toEqual({ message: "Failed to load user <n>", count: 2, level: "ERROR" });
    expect(jsonLinesToCsv('{"a":1,"b":"x,y"}\nnot json\n{"a":2,"c":{"d":1}}\n')).toBe(
      'a,b,c\n1,"x,y",\n2,,"{""d"":1}"\n',
    );
  });
});

describe("git links and project health", () => {
  it("turns remotes into web links", () => {
    expect(remoteToWeb("git@github.com:me/app.git")).toBe("https://github.com/me/app");
    expect(remoteToWeb("https://token@gitlab.com/group/sub/app.git")).toBe("https://gitlab.com/group/sub/app");
    expect(remoteToWeb("ssh://git@bitbucket.org:7999/team/app.git")).toBe("https://bitbucket.org/team/app");
    expect(remoteToWeb("/local/path")).toBeUndefined();
    const info = {
      root: "/r",
      branch: "main",
      commit: "abc123",
      web: "https://gitlab.com/g/app",
      host: "gitlab" as const,
    };
    expect(fileLink(info, "/r/src/a b.ts", { line: 3, endLine: 5 })).toBe(
      "https://gitlab.com/g/app/-/blob/main/src/a%20b.ts#L3-5",
    );
    expect(
      fileLink({ ...info, web: "https://github.com/me/app", host: "github" }, "/r/x.ts", { line: 7, permalink: true }),
    ).toBe("https://github.com/me/app/blob/abc123/x.ts#L7");
    expect(() => fileLink({ ...info, web: undefined }, "/r/x")).toThrow(/web remote/);
  });

  it("reads a real repository: branch, commit, remote and changes", { timeout: 60_000 }, async () => {
    const root = await realpath(await project());
    const g = (...args: string[]) =>
      run("/usr/bin/git", ["-C", root, "-c", "user.name=T", "-c", "user.email=t@example.com", ...args]);
    await g("init", "-q", "-b", "main");
    await g("add", "README.md", "package.json", "src/index.ts");
    await g("commit", "-q", "-m", "init");
    await g("remote", "add", "origin", "git@github.com:me/app.git");
    await writeFile(join(root, "README.md"), "# App 2\n");
    const info = await repoInfo(join(root, "src", "index.ts"));
    expect(info).toMatchObject({ root, branch: "main", web: "https://github.com/me/app", host: "github" });
    expect(info.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(fileLink(info, join(root, "src", "index.ts"), { line: 2 })).toBe(
      "https://github.com/me/app/blob/main/src/index.ts#L2",
    );
    const status = await gitStatus(root);
    expect(status.get("README.md")).toBe("modified");
    expect(status.get("src/config.ts")).toBe("untracked");
    const health = await projectHealth(root);
    expect(Object.fromEntries(health.map((h) => [h.title, h.ok]))).toMatchObject({
      README: true,
      License: false,
      ".gitignore": true,
      Lockfile: true,
      Tests: true,
      "Continuous integration": false,
      ".env not committed": true,
    });
    const tmp = await tempDir();
    await expect(repoInfo(tmp)).rejects.toThrow(/isn't in a git repository/);
  });

  it("draws the folder structure as Mermaid", async () => {
    const root = await project();
    const m = await mermaidStructure(root, 1, (rel) => rel === "node_modules");
    expect(m.split("\n")[0]).toBe("graph LR");
    expect(m).toContain("-->");
    expect(m).toContain('["src/"]');
    expect(m).not.toContain("node_modules");
    expect(m).toMatch(/\(\["\d+ files"\]\)/);
  });
});
