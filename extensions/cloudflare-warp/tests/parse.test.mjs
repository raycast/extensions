import assert from "node:assert/strict";
import test from "node:test";
import { argumentsFrom, connectionAction, parseStatus, parseTrace, subcommands } from "../src/parse.ts";

test("nested reasons do not expose settings", () => {
  const reason = { SettingsChanged: { current: { auth_client_secret: "private" } } };
  assert.deepEqual(parseStatus({ status: "Disconnected", reason }), {
    status: "Disconnected",
    reason: "Settings Changed",
  });
  assert.equal(connectionAction("Disconnected"), "connect");
  assert.equal(connectionAction("Connected"), "disconnect");
  assert.equal(connectionAction("Unknown"), undefined);
});

test("trace accepts IPv4 and IPv6 and rejects portal pages", () => {
  assert.equal(parseTrace("ip=192.0.2.1\nwarp=off").ip, "192.0.2.1");
  const trace = parseTrace("ip=2001:db8::1\r\nwarp=on\r\ncolo=DAC\r\n");
  assert.equal(trace.ip, "2001:db8::1");
  assert.equal(trace.colo, "DAC");
  assert.equal(trace.warp, "on");
  assert.throws(() => parseTrace("<html>Sign in</html>"));
});

test("quoted, empty and escaped arguments remain literal", () => {
  assert.deepEqual(argumentsFrom(String.raw`"Office Wi-Fi" '' 'a;b' a\ b $HOME`), [
    "Office Wi-Fi",
    "",
    "a;b",
    "a b",
    "$HOME",
  ]);
  assert.throws(() => argumentsFrom('"unfinished'));
});

test("reads nested groups and expanded help without flattening child commands", () => {
  const help =
    "Commands:\n  tunnel  Configure tunnel\n  help  Print help\n\nOptions:\n  -h  Help\n\nSubcommands:\n\napi:\n  endpoint  Set endpoint\n\ntunnel:\n  stats  Show stats";
  assert.deepEqual(
    subcommands(help).map(({ name }) => name),
    ["tunnel", "api"],
  );
  assert.deepEqual(subcommands("Usage: warp-cli mode <MODE>"), []);
});
