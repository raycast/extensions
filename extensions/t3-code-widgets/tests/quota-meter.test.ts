import assert from "node:assert/strict";
import { test } from "node:test";
import { meterColor, quotaMeters, QuotaStyle, quotaWarning } from "../src/quota-meter";

function graphics(style: QuotaStyle, values: number[]) {
  return quotaMeters(style, values, "dark").map((icon) => {
    assert.match(icon, /^data:image\/svg\+xml;base64,/);
    return Buffer.from(icon.split(",")[1], "base64").toString();
  });
}

test("twin rings track each period and preserve empty, partial and full readings", () => {
  const [empty, full] = graphics("rings", [0, 100]);
  assert.ok(!empty.includes(meterColor(0, 0, "dark")));
  assert.ok(full.includes(meterColor(100, 1, "dark")));
  const partial = graphics("rings", [50]);
  assert.equal(partial.length, 1);
  assert.match(partial[0], /stroke-dasharray=/);
  assert.deepEqual(graphics("rings", []), []);
});

test("nested rings keep the first period outside and omit missing rings", () => {
  const icons = graphics("nested", [80, 20]);
  assert.equal(icons.length, 1);
  const [outer, inner] = [...icons[0].matchAll(/ r="([\d.]+)"[^>]*stroke="(#[\da-f]+)"[^>]*stroke-dasharray/g)];
  assert.ok(Number(outer[1]) > Number(inner[1]));
  assert.equal(outer[2], meterColor(80, 0, "dark"));
  assert.equal(inner[2], meterColor(20, 1, "dark"));
  assert.equal(graphics("nested", [80])[0].match(/stroke-dasharray/g)?.length, 1);
  assert.deepEqual(graphics("nested", []), []);
});

test("warnings override both period colors at the existing thresholds in either theme", () => {
  assert.deepEqual([0, 10, 10.1, 25, 25.1].map(quotaWarning), ["red", "red", "orange", "orange", undefined]);
  for (const theme of ["light", "dark"] as const) {
    assert.notEqual(meterColor(50, 0, theme), meterColor(50, 1, theme));
    assert.equal(meterColor(10, 0, theme), meterColor(10, 1, theme));
    assert.notEqual(meterColor(10, 0, theme), meterColor(25, 0, theme));
  }
});
