#!/usr/bin/env node
// Build a made-up Atuin history for store screenshots, so no real commands,
// user name or computer name end up in them.
//
//   node scripts/demo-history.mjs <atuin-home>
//
// Creates <atuin-home> with a fresh Atuin database (via the real atuin binary,
// so the schema matches the installed version) and fills it with about two
// weeks of commands across a few projects, with exit codes, durations and
// folders. Uses a fixed seed, so every run gives the same history.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const home = process.argv[2];
if (!home) {
  console.error("usage: node scripts/demo-history.mjs <atuin-home>");
  process.exit(1);
}
if (existsSync(home) && readdirSync(home).length > 0) {
  console.error(`${home} is not empty; pick a new folder`);
  process.exit(1);
}
mkdirSync(home, { recursive: true });

const USER = "dev";
const HOST = `MacBook-Pro.local:${USER}`;
const code = (name) => join(homedir(), "Code", name);

// Small deterministic PRNG (mulberry32).
let seed = 20261202;
function random() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min, max) => min + random() * (max - min);
const pick = (items) => {
  const total = items.reduce((sum, item) => sum + (item.w ?? 1), 0);
  let r = random() * total;
  for (const item of items) {
    r -= item.w ?? 1;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
};

// w: weight; ms: duration range; fail: chance of failing; code: its exit code.
const sec = 1000;
const projects = [
  {
    dir: code("acme-web"),
    w: 4,
    commands: [
      { cmd: "git status", w: 10, ms: [20, 80] },
      { cmd: "git pull --rebase", w: 3, ms: [600, 2400] },
      { cmd: "git add -p", w: 3, ms: [8 * sec, 40 * sec] },
      { cmd: 'git commit -m "Fix hydration warning on the pricing page"', w: 1, ms: [100, 400] },
      { cmd: 'git commit -m "Add dark mode toggle to settings"', w: 1, ms: [100, 400] },
      { cmd: "git push", w: 3, ms: [900, 3000], fail: 0.15, code: 1 },
      { cmd: "git switch -c feat/checkout-redesign", w: 1, ms: [40, 120] },
      { cmd: "git log --oneline -15", w: 2, ms: [30, 90] },
      { cmd: "npm run dev", w: 6, ms: [5 * 60 * sec, 90 * 60 * sec] },
      { cmd: "npm test", w: 5, ms: [6 * sec, 25 * sec], fail: 0.3, code: 1 },
      { cmd: "npm run lint", w: 3, ms: [3 * sec, 9 * sec], fail: 0.2, code: 1 },
      { cmd: "npm run build", w: 2, ms: [25 * sec, 70 * sec], fail: 0.1, code: 1 },
      { cmd: "npm install", w: 2, ms: [4 * sec, 30 * sec] },
      { cmd: "npx playwright test --project=chromium", w: 2, ms: [40 * sec, 140 * sec], fail: 0.25, code: 1 },
      { cmd: "code .", w: 2, ms: [200, 600] },
    ],
  },
  {
    dir: code("payments-api"),
    w: 3,
    commands: [
      { cmd: "git status", w: 8, ms: [20, 80] },
      { cmd: "git diff --stat", w: 3, ms: [30, 120] },
      { cmd: "go test ./...", w: 6, ms: [4 * sec, 20 * sec], fail: 0.25, code: 1 },
      { cmd: "go build ./cmd/server", w: 4, ms: [2 * sec, 8 * sec], fail: 0.15, code: 1 },
      { cmd: "go run ./cmd/server", w: 3, ms: [60 * sec, 40 * 60 * sec] },
      { cmd: "docker compose up -d postgres redis", w: 3, ms: [2 * sec, 12 * sec], fail: 0.1, code: 1 },
      { cmd: "docker compose logs -f api", w: 2, ms: [30 * sec, 10 * 60 * sec] },
      { cmd: "docker ps", w: 2, ms: [80, 300] },
      { cmd: "make migrate", w: 2, ms: [1 * sec, 4 * sec], fail: 0.2, code: 2 },
      { cmd: 'curl -s localhost:8080/healthz | jq', w: 3, ms: [50, 300], fail: 0.15, code: 7 },
      { cmd: "git push", w: 2, ms: [900, 3000] },
    ],
  },
  {
    dir: code("cli-tool"),
    w: 2,
    commands: [
      { cmd: "jj st", w: 6, ms: [30, 120] },
      { cmd: "jj log", w: 4, ms: [40, 150] },
      { cmd: 'jj describe -m "Parse config from XDG_CONFIG_HOME"', w: 1, ms: [60, 200] },
      { cmd: "jj new", w: 3, ms: [50, 150] },
      { cmd: "jj git push", w: 2, ms: [1 * sec, 3 * sec] },
      { cmd: "cargo build --release", w: 3, ms: [20 * sec, 90 * sec], fail: 0.1, code: 101 },
      { cmd: "cargo test", w: 5, ms: [8 * sec, 40 * sec], fail: 0.3, code: 101 },
      { cmd: "cargo clippy --all-targets", w: 3, ms: [6 * sec, 25 * sec], fail: 0.2, code: 101 },
      { cmd: "./target/release/cli-tool --help", w: 2, ms: [10, 40] },
    ],
  },
  {
    dir: code("notebooks"),
    w: 1,
    commands: [
      { cmd: "uv sync", w: 3, ms: [800, 5 * sec] },
      { cmd: "uv run jupyter lab", w: 3, ms: [10 * 60 * sec, 120 * 60 * sec] },
      { cmd: "uv add polars", w: 1, ms: [1 * sec, 4 * sec] },
      { cmd: "uv run python scripts/clean_data.py", w: 3, ms: [3 * sec, 30 * sec], fail: 0.3, code: 1 },
      { cmd: "uv run pytest -q", w: 2, ms: [2 * sec, 10 * sec], fail: 0.2, code: 1 },
    ],
  },
  {
    dir: homedir(),
    w: 1,
    commands: [
      { cmd: "brew update && brew upgrade", w: 2, ms: [30 * sec, 4 * 60 * sec] },
      { cmd: "brew install atuin", w: 1, ms: [10 * sec, 30 * sec] },
      { cmd: "atuin stats", w: 1, ms: [100, 400] },
      { cmd: "ls -la", w: 3, ms: [10, 40] },
      { cmd: "htop", w: 1, ms: [20 * sec, 5 * 60 * sec] },
      { cmd: "ssh deploy@staging.example.com", w: 1, ms: [60 * sec, 20 * 60 * sec], fail: 0.2, code: 255 },
      { cmd: "pyhton3 --version", w: 0.25, ms: [5, 20], fail: 1, code: 127 },
      {
        cmd: 'for f in *.png; do\n  magick "$f" -resize 50% "small-$f"\ndone',
        w: 1,
        ms: [2 * sec, 10 * sec],
      },
      { cmd: "du -sh ~/Library/Caches/* | sort -h | tail -5", w: 1, ms: [2 * sec, 8 * sec] },
    ],
  },
];

// Atuin needs a session ID; any 32 hex characters will do.
const sessionId = () =>
  Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16)).join("");

// Let atuin create the database so the schema matches the installed version.
const env = { ...process.env, ATUIN_HOME: home, ATUIN_SESSION: "0".repeat(32) };
const id = execFileSync("atuin", ["history", "start", "--", "init"], { env }).toString().trim();
execFileSync("atuin", ["history", "end", "--exit", "0", id], { env });
const db = join(home, "data", "history.db");

const rows = [];
const now = Date.now();
const DAYS = 14;
for (let day = DAYS; day >= 0; day--) {
  const date = new Date(now - day * 24 * 3600 * 1000);
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  const sessions = weekend ? (random() < 0.5 ? 1 : 0) : Math.round(between(2, 5));
  for (let s = 0; s < sessions; s++) {
    const project = pick(projects);
    const session = sessionId();
    // Sessions start between 08:30 and 20:00 local time.
    const start = new Date(date);
    start.setHours(8, 30, 0, 0);
    let t = start.getTime() + between(0, 11.5 * 3600 * 1000);
    const count = Math.round(between(8, 30));
    for (let i = 0; i < count; i++) {
      // Now and then, a command in the home folder in between.
      const p = random() < 0.08 ? projects[projects.length - 1] : project;
      const c = pick(p.commands);
      const ms = Math.round(between(c.ms[0], c.ms[1]));
      const exit = c.fail && random() < c.fail ? c.code : 0;
      if (t + ms > now - 60_000) break;
      rows.push({ t, ms, exit, cmd: c.cmd, cwd: p.dir, session });
      t += ms + between(5, 240) * 1000;
    }
  }
}

const q = (value) => `'${String(value).replace(/'/g, "''")}'`;
const ns = (ms) => BigInt(Math.round(ms)) * 1_000_000n;
const sql = [
  "BEGIN;",
  "DELETE FROM history;",
  ...rows.map(
    (r, i) =>
      `INSERT INTO history (id, timestamp, duration, exit, command, cwd, session, hostname, author, shell) VALUES (` +
      [
        q(`d${String(i).padStart(31, "0")}`),
        ns(r.t) + BigInt(i),
        ns(r.ms),
        r.exit,
        q(r.cmd),
        q(r.cwd),
        q(r.session),
        q(HOST),
        q(USER),
        q("zsh"),
      ].join(", ") +
      ");",
  ),
  "COMMIT;",
].join("\n");
execFileSync("sqlite3", [db], { input: sql });

const failed = rows.filter((r) => r.exit !== 0).length;
console.log(`Wrote ${rows.length} commands (${failed} failed) over ${DAYS + 1} days to ${db}`);
