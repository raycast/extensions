import assert from "node:assert/strict";
import test from "node:test";
import { connectionMode, modes } from "../src/modes.ts";

test("each connected mode has a distinct color and label", () => {
  const argumentsList = ["warp", "warp+doh", "warp+dot", "doh", "dot", "proxy", "tunnel_only"];
  assert.deepEqual([...modes.keys()], argumentsList);
  for (const argument of argumentsList) assert.equal(connectionMode(argument), modes.get(argument));
  const options = [...modes.values()];
  assert.ok(options.every((mode) => mode.color && mode.label));
  assert.equal(new Set(options.map((mode) => mode.color)).size, options.length);
  assert.equal(new Set(options.map((mode) => mode.label)).size, options.length);
});

test("mode aliases preserve DNS transport and unknown settings stay neutral", () => {
  assert.equal(connectionMode("WarpWithDoh"), connectionMode("warp+doh"));
  assert.equal(connectionMode("warp_dot"), connectionMode("warp+dot"));
  assert.equal(connectionMode("warp").label, "Traffic & DNS · UDP");
  assert.equal(connectionMode("new_mode").color, undefined);
  assert.equal(connectionMode(), undefined);
});
