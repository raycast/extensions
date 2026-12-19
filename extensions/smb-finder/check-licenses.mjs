// Fails if any production dependency (what `ray build` can bundle) has a GPL-family license.
//   npm run check-licenses
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const dirs = execFileSync("npm", ["ls", "--omit=dev", "--all", "--parseable"], { encoding: "utf8" })
  .trim()
  .split("\n")
  .slice(1);
const offenders = [];
for (const dir of dirs) {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const license = typeof pkg.license === "string" ? pkg.license : JSON.stringify(pkg.license ?? pkg.licenses);
  if (!license || /GPL|GNU/i.test(license)) offenders.push(`${pkg.name}@${pkg.version}: ${license}`);
}
if (offenders.length) {
  console.error(`License problems:\n  ${offenders.join("\n  ")}`);
  process.exit(1);
}
console.log(`${dirs.length} production packages, none GPL-family or unlicensed.`);
