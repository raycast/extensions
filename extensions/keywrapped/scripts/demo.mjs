// Invented data for store screenshots, so nobody's real typing is ever shown.
//   npm run demo          show the invented year while `npm run dev` is running
//   npm run demo -- off   go back to your own counts
import { mkdirSync, rmSync } from "fs";
import { DatabaseSync } from "node:sqlite";
import { homedir } from "os";
import { join } from "path";

const file = join(homedir(), ".local/share/keywrapped/demo.db");
rmSync(file, { force: true });
if (process.argv[2] === "off") {
  console.log("Showing your own counts again.");
  process.exit();
}
mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });

// prettier-ignore
const WEIGHT = {
  spacebar: 128, e: 95, delete_or_backspace: 83, t: 70, a: 66, o: 60, s: 58, i: 57, n: 56, r: 50, h: 44, left_shift: 44,
  l: 38, left_command: 38, d: 36, down_arrow: 36, up_arrow: 31, escape: 31, c: 27, return_or_enter: 26, u: 24, f: 24,
  right_arrow: 24, m: 22, p: 22, left_arrow: 22, left_control: 21, g: 17, w: 17, tab: 17, y: 16, k: 16, b: 14, j: 14,
  hyper: 14, period: 13, v: 11, comma: 11, right_command: 11, 1: 8, 2: 7, 0: 7, slash: 7, hyphen: 7, x: 6, left_option: 6,
  right_shift: 6, quote: 5, equal_sign: 5, ":": 5, q: 4, 3: 4, backslash: 4, "(": 4, ")": 4, _: 4, z: 3, 4: 3, 5: 3, 9: 3,
  semicolon: 3, '"': 3, open_bracket: 3, 6: 2, 7: 2, 8: 2, close_bracket: 2, "*": 1.2, "#": 1.1, "{": 1.1, "?": 1, "}": 1,
  "!": 0.9, "+": 0.8, "$": 0.8, "|": 0.7, "@": 0.6, f11: 0.3, f12: 0.3, f3: 0.3, delete_forward: 0.3,
};
const HOURS = [1, 0.5, 0.2, 0, 0, 0, 0, 0.3, 2, 6, 9, 10, 7, 5, 8, 10, 11, 9, 6, 4, 4, 5, 4, 2];

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + (b - a) * random();
const all = Object.values(WEIGHT).reduce((a, b) => a + b, 0);

const db = new DatabaseSync(file);
db.exec(`CREATE TABLE keys (day TEXT, key TEXT, n INTEGER, PRIMARY KEY (day, key)) WITHOUT ROWID;
         CREATE TABLE hours (day TEXT, hour INTEGER, n INTEGER, PRIMARY KEY (day, hour)) WITHOUT ROWID; BEGIN`);
const key = db.prepare("INSERT INTO keys VALUES (?, ?, ?)");
const hour = db.prepare("INSERT INTO hours VALUES (?, ?, ?)");
const now = new Date();
for (let d = new Date(now.getFullYear() - 1, 0, 1); d <= now; d.setDate(d.getDate() + 1)) {
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, "0")).join("-");
  if (random() < 0.05 && d.toDateString() !== now.toDateString()) continue;
  const presses = between(9000, 26000) * (d.getDay() % 6 ? 1 : 0.25);
  let sum = 0;
  for (const [k, w] of Object.entries(WEIGHT)) {
    const n = Math.round((presses * w * between(0.7, 1.3)) / all);
    if (n) key.run(day, k, n);
    sum += n;
  }
  const shape = HOURS.map((w) => w * between(0.5, 1.5));
  const area = shape.reduce((a, b) => a + b, 0);
  shape.forEach((w, h) => w && hour.run(day, h, Math.round((sum * w) / area)));
}
db.exec("COMMIT");
console.log("Showing invented data while `npm run dev` is running. Undo with: npm run demo -- off");
