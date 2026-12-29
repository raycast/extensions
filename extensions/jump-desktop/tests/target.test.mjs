import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidPort, jumpUrl, parseTarget } from "../src/target.ts";

const parsed = (text) => {
  const target = parseTarget(text);
  return target && Object.fromEntries(Object.entries(target).filter(([, value]) => value !== undefined));
};

test("parses hosts, ports, users and schemes", () => {
  assert.deepEqual(parsed(" office-pc "), { host: "office-pc" });
  assert.deepEqual(parsed("10.0.0.1:3390"), { host: "10.0.0.1", port: "3390" });
  assert.deepEqual(parsed("VNC://bob@mac.local:5901/"), {
    host: "mac.local",
    port: "5901",
    username: "bob",
    protocol: "vnc",
  });
  assert.deepEqual(parsed("CORP\\bob@pc"), { host: "pc", username: "CORP\\bob" });
  assert.deepEqual(parsed("bob@corp.com@pc"), { host: "pc", username: "bob@corp.com" });
});

test("parses IPv6 hosts", () => {
  assert.deepEqual(parsed("2001:db8::1"), { host: "2001:db8::1" });
  assert.deepEqual(parsed("[2001:db8::1]:5900"), { host: "2001:db8::1", port: "5900" });
  assert.deepEqual(parsed("fe80::1%en0"), { host: "fe80::1%en0" });
});

test("rejects what is not a host", () => {
  for (const text of [
    "",
    "my mac",
    "host:",
    "host:0",
    "host:65536",
    "http://host",
    "::::",
    "[host]:1",
    "user:pw@host",
  ]) {
    assert.equal(parseTarget(text), undefined, text);
  }
});

test("validates ports", () => {
  assert.ok(isValidPort("1") && isValidPort("65535"));
  assert.ok(!isValidPort("0") && !isValidPort("65536") && !isValidPort("1e3"));
});

test("builds encoded launch links", () => {
  assert.equal(jumpUrl({ host: "pc" }), "jump://?host=pc&protocol=rdp");
  assert.equal(
    jumpUrl({ host: "2001:db8::1", port: "5901", username: "CORP\\bob", protocol: "vnc" }),
    "jump://?host=%5B2001%3Adb8%3A%3A1%5D&protocol=vnc&port=5901&username=CORP%5Cbob",
  );
});
