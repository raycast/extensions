/** Runs the extension's lookups against the live server, and the pixel reader on real files given as arguments. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as api from "../src/api.ts";
import { pixelSize } from "../src/image.ts";

const forms = await api.listForms();
assert(forms.length > 30);
assert.deepEqual(
  forms.filter((f) => api.startsWithWords(f.name, "ib")).map((f) => f.id),
  ["ibps-photo-signature-size"],
);
assert.equal(forms.filter((f) => api.startsWithWords(f.name, "ds-160")).length, 0);
assert.equal((await api.searchForms("ds-160"))[0].id, "us-visa-photo-size");
for (const f of forms) {
  const r = await api.getRequirements(f.id);
  assert(
    r.uploads.length && r.source && r.last_checked && r.free_resizer.startsWith("https://filesqueezery.com/"),
    f.id,
  );
  for (const u of r.uploads.filter((x) => !x.taken_live)) {
    const c = await api.checkFile(f.id, u.name, { size_kb: 90_000, format: "jpg", width: 10, height: 10 });
    assert.equal(c.upload, u.name, f.id);
    assert(c.checks.length === 3, f.id);
  }
}
const small = await api.checkFile("us-visa-photo-size", "Photo", {
  size_kb: 200,
  format: "jpg",
  width: 600,
  height: 600,
});
assert.equal(small.result, "fits");
await assert.rejects(api.getRequirements("nope"), /Unknown id/);

const limits = await api.listLimits();
assert(limits.length >= 10 && limits.every((l) => l.limits.length && l.free_tools.length));

for (const q of ["compress pdf to 200kb", "passport photo", "visa photo maker"]) {
  assert(!(await api.findTools(q)).some((t) => /£/.test(t.price)), q);
}
assert.match((await api.findTools("compress pdf to 200kb"))[0].url, /compress-pdf-to-200kb/);

for (const arg of process.argv.slice(2)) {
  const [path, want] = arg.split("=");
  const px = pixelSize(readFileSync(path));
  assert.equal(px && `${px.width}x${px.height}`, want === "none" ? undefined : want, path);
}
console.log(`ok: ${forms.length} forms, ${limits.length} services, ${process.argv.length - 2} image files`);
