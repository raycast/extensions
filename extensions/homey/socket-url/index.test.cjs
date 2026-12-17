const assert = require("node:assert/strict");
const test = require("node:test");
const parse = require("./index.cjs");

test("preserves the socket namespace, query and source URL", () => {
  const source = "https://homey.local:8443/events?room=kitchen";
  assert.deepEqual(parse(source), {
    source,
    protocol: "https",
    host: "homey.local",
    port: "8443",
    path: "/events",
    query: "room=kitchen",
  });
});

test("returns a bare IPv6 hostname for Engine.IO", () => {
  assert.equal(parse("wss://[::1]:9443").host, "::1");
  assert.equal(parse("homey.local:8080").host, "homey.local");
});

test("Socket.IO can use the parser for a secure connection", () => {
  const socketUrl = require("socket.io-client/lib/url");
  const socket = socketUrl("https://[::1]/events?room=kitchen");
  assert.equal(socket.id, "https://[::1]:443");
  assert.equal(socket.path, "/events");
  assert.equal(socket.query, "room=kitchen");
});
