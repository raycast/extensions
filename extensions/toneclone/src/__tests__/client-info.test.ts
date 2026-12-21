import test from "node:test";
import assert from "node:assert/strict";
import { getClientInfo } from "../client-info.ts";

test("channel defaults to raycast and can be tagged as raycast-ai for AI tools", () => {
  assert.equal(getClientInfo("https://api.toneclone.ai").channel, "raycast");
  assert.equal(getClientInfo("https://api.toneclone.ai", "raycast-ai").channel, "raycast-ai");
});

test("detects prod environment for api.toneclone.ai", () => {
  const info = getClientInfo("https://api.toneclone.ai");
  assert.equal(info.env, "prod");
});

test("detects dev environment for localhost", () => {
  const info = getClientInfo("http://localhost:8080");
  assert.equal(info.env, "dev");
});

test("detects staging environment", () => {
  const info = getClientInfo("https://staging.toneclone.ai");
  assert.equal(info.env, "staging");
});

test("detects dev environment for dev-api.toneclone.ai", () => {
  // dev-api.toneclone.ai contains the substring "api.toneclone.ai", so a naive
  // substring check for prod would misclassify the documented dev API endpoint as prod.
  const info = getClientInfo("https://dev-api.toneclone.ai");
  assert.equal(info.env, "dev");
});

test("detects dev environment for api-dev.toneclone.ai (deployed dev host)", () => {
  const info = getClientInfo("https://api-dev.toneclone.ai");
  assert.equal(info.env, "dev");
});
