import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

type RemoteUrlModule = {
  gitHubRemoteProtocolFor: (remoteUrl: string, nameWithOwner: string) => "https" | "ssh" | undefined;
};

async function loadRemoteUrl(): Promise<RemoteUrlModule> {
  const moduleUrl = pathToFileURL(resolve("src/helpers/remote-url.ts")).href;
  return (await import(moduleUrl)) as RemoteUrlModule;
}

test("reports ssh for the base repository over scp-style or ssh:// URLs", async () => {
  const { gitHubRemoteProtocolFor } = await loadRemoteUrl();
  for (const url of [
    "git@github.com:acme/widgets.git",
    "git@github.com:acme/widgets",
    "ssh://git@github.com/acme/widgets.git",
    "ssh://git@github.com:22/acme/widgets.git",
    "  git@github.com:Acme/Widgets.git\n",
  ]) {
    assert.equal(gitHubRemoteProtocolFor(url, "acme/widgets"), "ssh", url);
  }
});

test("reports https for the base repository over HTTPS, with or without .git or credentials", async () => {
  const { gitHubRemoteProtocolFor } = await loadRemoteUrl();
  for (const url of [
    "https://github.com/acme/widgets.git",
    "https://github.com/acme/widgets",
    "https://github.com/acme/widgets/",
    "https://user:example-token@github.com/acme/widgets.git",
  ]) {
    assert.equal(gitHubRemoteProtocolFor(url, "acme/widgets"), "https", url);
  }
});

test("reports nothing for a fork, another repository, another host or an unparseable URL", async () => {
  const { gitHubRemoteProtocolFor } = await loadRemoteUrl();
  for (const url of [
    "git@github.com:someone-else/widgets.git",
    "https://github.com/acme/widgets-fork.git",
    "https://github.com/acme/widgets/extra.git",
    "git@gitlab.com:acme/widgets.git",
    "git@github-work:acme/widgets.git",
    "https://github.example.com/acme/widgets.git",
    "http://github.com/acme/widgets.git",
    "/Users/example/widgets",
    "",
  ]) {
    assert.equal(gitHubRemoteProtocolFor(url, "acme/widgets"), undefined, url);
  }
});
