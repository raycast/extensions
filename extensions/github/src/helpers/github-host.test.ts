import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

type HostModule = typeof import("./github-host.ts");

async function load(): Promise<HostModule> {
  return (await import(pathToFileURL(resolve("src/helpers/github-host.ts")).href)) as HostModule;
}

test("defaults to github.com when empty", async () => {
  const { resolveGitHubHost } = await load();
  for (const value of [undefined, "", "  ", "https://github.com/"]) {
    const host = resolveGitHubHost(value);
    assert.equal(host.webUrl, "https://github.com");
    assert.equal(host.restApiUrl, "https://api.github.com");
    assert.equal(host.graphqlUrl, "https://api.github.com/graphql");
    assert.equal(host.isEnterprise, false);
  }
});

test("derives GitHub Enterprise Server endpoints", async () => {
  const { resolveGitHubHost } = await load();
  for (const value of ["https://ghe.example.com", "ghe.example.com/", "https://ghe.example.com/some/path"]) {
    const host = resolveGitHubHost(value);
    assert.equal(host.webUrl, "https://ghe.example.com");
    assert.equal(host.restApiUrl, "https://ghe.example.com/api/v3");
    assert.equal(host.graphqlUrl, "https://ghe.example.com/api/graphql");
    assert.equal(host.isEnterprise, true);
  }
});

test("derives GitHub Enterprise Cloud data residency endpoints", async () => {
  const { resolveGitHubHost } = await load();
  const host = resolveGitHubHost("https://octocorp.ghe.com");
  assert.equal(host.webUrl, "https://octocorp.ghe.com");
  assert.equal(host.restApiUrl, "https://api.octocorp.ghe.com");
  assert.equal(host.graphqlUrl, "https://api.octocorp.ghe.com/graphql");
});

test("rejects non-https schemes so tokens are never sent in clear text", async () => {
  const { resolveGitHubHost } = await load();
  assert.throws(() => resolveGitHubHost("ftp://ghe.example.com"));
  assert.throws(() => resolveGitHubHost("http://ghe.example.com"));
});

test("rewrites notification API URLs to web URLs", async () => {
  const { resolveGitHubHost, toWebUrl } = await load();
  const ghe = resolveGitHubHost("ghe.example.com");
  assert.equal(
    toWebUrl(ghe, "https://ghe.example.com/api/v3/repos/o/r/pulls/3"),
    "https://ghe.example.com/o/r/pulls/3",
  );
  const dotcom = resolveGitHubHost();
  assert.equal(toWebUrl(dotcom, "https://api.github.com/repos/o/r/issues/3"), "https://github.com/o/r/issues/3");
});
