import assert from "node:assert/strict";
import test from "node:test";
import { webAddress } from "../src/address.ts";

test("only http and https addresses are taken, a bare host gets https, and anything else is refused", () => {
  assert.equal(webAddress(" example.com/a?b=1 "), "https://example.com/a?b=1");
  assert.equal(webAddress("http://localhost:3000"), "http://localhost:3000/");
  assert.equal(webAddress("localhost:3000/x"), "https://localhost:3000/x");
  assert.match(webAddress("--remote-debugging-port=1") ?? "", /^https:\/\//, "a switch can only ever arrive as an address");
  for (const refused of ["file:///etc/passwd", "javascript:alert(1)", "chrome://settings", "data:text/html,x", ""]) {
    assert.equal(webAddress(refused), undefined, refused);
  }
});
