import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  attachmentDownloadArgs,
  authCheckArgs,
  logoutArgs,
  createPassCliAdapter,
  folderListArgs,
  itemListArgs,
  itemShareListArgs,
  itemSummaryListArgs,
  itemTotpArgs,
  itemViewArgs,
  vaultListArgs,
  vaultMemberListArgs,
  vaultShareListArgs,
} from "./adapter";
import { CommandDescriptor } from "./exec";
import { PassCliError } from "../types";

const fakeCli = resolve("src/lib/testing/fake-pass-cli.mjs");

function fakeCommand(mode: string): CommandDescriptor {
  return { file: process.execPath, args: [fakeCli, mode] };
}

test("generates a CLI 2.x passphrase with spaces", async () => {
  const adapter = createPassCliAdapter(fakeCommand("echo-args"));

  const output = await adapter.generatePassword({
    type: "passphrase",
    words: 4,
    separator: "spaces",
    capitalize: true,
  });

  assert.deepEqual(JSON.parse(output), [
    "password",
    "generate",
    "passphrase",
    "--count",
    "4",
    "--separator",
    "spaces",
    "--capitalise",
    "true",
  ]);
});

test("uses the CLI 2.x numbers-and-symbols separator literal", async () => {
  const adapter = createPassCliAdapter(fakeCommand("echo-args"));

  const output = await adapter.generatePassword({
    type: "passphrase",
    words: 6,
    separator: "numbers-and-symbols",
    capitalize: false,
    includeNumbers: true,
  });

  const args = JSON.parse(output);
  assert.deepEqual(args, [
    "password",
    "generate",
    "passphrase",
    "--count",
    "6",
    "--separator",
    "numbers-and-symbols",
    "--capitalise",
    "false",
    "--numbers",
    "true",
  ]);
  assert.equal(args.includes("memorable"), false);
  assert.equal(args.includes("--words"), false);
});

test("generates a random password with CLI 2.x arguments", async () => {
  const adapter = createPassCliAdapter(fakeCommand("echo-args"));

  const output = await adapter.generatePassword({ type: "random", length: 20, includeSymbols: false });

  assert.deepEqual(JSON.parse(output), ["password", "generate", "random", "--length", "20", "--symbols", "false"]);
});

test("checks authentication with info", async () => {
  const adapter = createPassCliAdapter(fakeCommand("auth-ok"));

  assert.equal(await adapter.checkAuth(), true);
  assert.deepEqual(authCheckArgs(), ["info"]);
  assert.deepEqual(logoutArgs(false), ["logout"]);
  assert.deepEqual(logoutArgs(true), ["logout", "--force"]);
});

test("returns false for the real unauthenticated CLI failure", async () => {
  const adapter = createPassCliAdapter(fakeCommand("auth-denied"));

  assert.equal(await adapter.checkAuth(), false);
});

test("a locked session isn't taken for a logged-out one, which would clear the saved items and show the login", async () => {
  const adapter = createPassCliAdapter(fakeCommand("locked"));

  for (const command of [() => adapter.checkAuth(), () => adapter.listVaults()]) {
    await assert.rejects(command, (error: unknown) => error instanceof PassCliError && error.type === "session_locked");
  }
});

test("a session ended by Proton, e.g. after too many wrong lock codes, counts as logged out", async () => {
  assert.equal(await createPassCliAdapter(fakeCommand("session-invalidated")).checkAuth(), false);
});

test("a session with a lock code is asked whether it's locked: info says only that it has one, and answers either way", async () => {
  const checkWith = async (mode: string) => {
    const dir = mkdtempSync(join(tmpdir(), "pass-session-"));
    const log = join(dir, "calls.log");
    try {
      const lockCodes: number[] = [];
      const adapter = createPassCliAdapter(fakeCommand(mode), { env: { ...process.env, FAKE_PASS_CLI_LOG: log } });
      const answer = await adapter.checkSession(() => lockCodes.push(1));
      const calls = readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line).args.join(" "));
      return { answer, calls, toldLockCode: lockCodes.length > 0 };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  assert.deepEqual(await checkWith("session:locked"), {
    answer: { state: "locked", hasLock: true },
    calls: ["info --output json", "session unlock"],
    toldLockCode: true,
  });
  assert.deepEqual(await checkWith("session:unlocked"), {
    answer: { state: "open", hasLock: true },
    calls: ["info --output json", "session unlock"],
    toldLockCode: true,
  });
  assert.deepEqual(await checkWith("session:lock-removed"), {
    answer: { state: "open", hasLock: false },
    calls: ["info --output json", "session unlock"],
    toldLockCode: true,
  });
  // Without a lock code, nothing more than before.
  assert.deepEqual(await checkWith("session:no-lock"), {
    answer: { state: "open", hasLock: false },
    calls: ["info --output json"],
    toldLockCode: false,
  });
});

test("the session check gives the lock's delay, and only commands on the account count as using the session", async () => {
  const delays: (number | undefined)[] = [];
  await createPassCliAdapter(fakeCommand("session:locked")).checkSession((seconds) => delays.push(seconds));
  assert.deepEqual(delays, [300]);

  let uses = 0;
  const hooks = { onSessionUsed: () => void uses++ };
  await createPassCliAdapter(fakeCommand("json:vaults-array"), {}, hooks).listVaults();
  assert.equal(uses, 1);
  // Not info, nor the lock check, which say nothing of what the session did: Proton's delay may have passed.
  await createPassCliAdapter(fakeCommand("session:unlocked"), {}, hooks).checkSession();
  // Nor a command refused because the session is locked.
  await assert.rejects(createPassCliAdapter(fakeCommand("locked"), {}, hooks).listVaults());
  assert.equal(uses, 1);
});

test("the session check reports a logged-out session as ended, and a locked one refused by info as locked", async () => {
  assert.deepEqual(await createPassCliAdapter(fakeCommand("session:logged-out")).checkSession(), {
    state: "ended",
    hasLock: false,
  });
  await assert.rejects(
    createPassCliAdapter(fakeCommand("locked")).checkSession(),
    (error: unknown) => error instanceof PassCliError && error.type === "session_locked",
  );
});

test("uses exact list, view, and TOTP CLI arguments", () => {
  assert.deepEqual(vaultListArgs(), ["vault", "list", "--output", "json"]);
  assert.deepEqual(vaultShareListArgs(), ["share", "list", "--only-vaults", "true", "--output", "json"]);
  assert.deepEqual(itemShareListArgs(), ["share", "list", "--only-items", "true", "--output", "json"]);
  assert.deepEqual(vaultMemberListArgs("X"), ["vault", "member", "list", "--share-id=X", "--output", "json"]);
  assert.deepEqual(itemListArgs("X"), ["item", "list", "--share-id=X", "--output", "json", "--show-secrets"]);
  assert.deepEqual(itemSummaryListArgs("X"), ["item", "list", "--share-id=X", "--output", "json"]);
  assert.deepEqual(itemViewArgs("X", "Y"), ["item", "view", "--share-id=X", "--item-id=Y", "--output", "json"]);
  assert.deepEqual(folderListArgs("X"), ["folder", "list", "--share-id=X", "--output", "json"]);
  assert.deepEqual(itemTotpArgs("X", "Y"), ["item", "totp", "--share-id=X", "--item-id=Y", "--output", "json"]);
  // IDs starting with "-" must stay attached to their flag so pass-cli doesn't parse them as options.
  assert.deepEqual(itemViewArgs("-share", "-5item").slice(2, 4), ["--share-id=-share", "--item-id=-5item"]);
  assert.equal(itemViewArgs("X", "Y").includes("--show-secrets"), false);
  assert.equal(itemTotpArgs("X", "Y").includes("--show-secrets"), false);
});

test("accepts bare-array and wrapped vault lists", async () => {
  const bare = await createPassCliAdapter(fakeCommand("json:vaults-array")).listVaults();
  const wrapped = await createPassCliAdapter(fakeCommand("json:vaults-wrapper")).listVaults();

  assert.deepEqual(bare, [{ shareId: "vault-1", name: "Personal", itemCount: 3, role: "owner" }]);
  assert.deepEqual(wrapped, [{ shareId: "vault-2", name: "Work", itemCount: undefined, role: undefined }]);
});

test("reads the user's role on each vault from the share list", async () => {
  const roles = await createPassCliAdapter(fakeCommand("json:vault-shares")).listVaultRoles();

  // Custom roles are printed as objects and left out.
  assert.deepEqual(
    roles,
    new Map([
      ["vault-1", "owner"],
      ["vault-2", "viewer"],
    ]),
  );
});

test("lists the shares of the items shared with the user on their own", async () => {
  const shareIds = await createPassCliAdapter(fakeCommand("json:item-shares")).listItemShares();
  assert.deepEqual(shareIds, ["item-share-1", "item-share-2"]);
});

test("counts the members of a vault, the user included", async () => {
  const adapter = createPassCliAdapter(fakeCommand("json:vault-members"));

  assert.equal(await adapter.countVaultMembers("vault-1"), 2);
});

test("lists active items and strips full-list secrets", async () => {
  const items = await createPassCliAdapter(fakeCommand("json:items-full")).listItems("vault-1", "Personal");

  assert.equal(items.length, 1);
  assert.deepEqual(items[0], {
    shareId: "vault-1",
    itemId: "item-login",
    title: "Example Login",
    type: "login",
    vaultName: "Personal",
    urls: ["https://example.com/login"],
    username: "alice",
    email: "alice@example.com",
    hasTotp: true,
    hasPassword: true,
    modifiedAt: "2025-06-01T12:34:56.000Z",
    createdAt: "2025-01-15T08:00:00.000Z",
    hasNote: false,
    folderId: "folder-cards",
  });
});

test("a vault whose policy hides its contents lists its items' names, types and folders, refused only once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pass-policy-"));
  const log = join(dir, "commands.log");
  try {
    const listed = () =>
      createPassCliAdapter(fakeCommand("policy-hidden"), {
        env: { ...process.env, FAKE_PASS_CLI_LOG: log },
      }).listItems("vault-9", "Team");

    const items = await listed();
    assert.deepEqual(items, [
      {
        shareId: "vault-9",
        itemId: "item-login",
        title: "Team Login",
        type: "login",
        vaultName: "Team",
        urls: undefined,
        username: undefined,
        email: undefined,
        hasTotp: false,
        hasPassword: undefined,
        modifiedAt: "2026-06-01T12:34:56.000Z",
        createdAt: "2026-01-15T08:00:00.000Z",
        hasNote: false,
        folderId: "folder-team",
      },
      {
        shareId: "vault-9",
        itemId: "item-card",
        title: "Company Card",
        type: "credit_card",
        vaultName: "Team",
        urls: undefined,
        username: undefined,
        email: undefined,
        hasTotp: false,
        hasPassword: undefined,
        modifiedAt: "2026-01-15T08:00:00.000Z",
        createdAt: "2026-01-15T08:00:00.000Z",
        hasNote: false,
        folderId: undefined,
        lastUsedAt: "2026-02-03T04:05:06.000Z",
      },
    ]);

    // Next time, the items without their contents straight away.
    assert.equal((await listed()).length, 2);
    assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), [
      "item list --share-id=vault-9 --output json --show-secrets",
      "item list --share-id=vault-9 --output json",
      "item list --share-id=vault-9 --output json",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an item whose contents a policy hides says so, in place of pass-cli's error", async () => {
  await assert.rejects(
    createPassCliAdapter(fakeCommand("policy-hidden")).getItem("vault-9", "item-login"),
    (error: unknown) => {
      assert.ok(error instanceof PassCliError);
      assert.equal(error.type, "hidden_by_policy");
      assert.equal(error.message, "You're not allowed to view this item.");
      return true;
    },
  );
});

test("lists a vault's folders with their parent", async () => {
  const folders = await createPassCliAdapter(fakeCommand("json:folders")).listFolders("vault-1");
  assert.deepEqual(folders, [
    { folderId: "folder-banking", name: "Banking", parentId: undefined },
    { folderId: "folder-cards", name: "Cards", parentId: "folder-banking" },
  ]);
  // The shape of the folder list that `item list` prints too, from pass-cli 2.6.0.
  const wrapped = await createPassCliAdapter(fakeCommand("json:folders-wrapper")).listFolders("vault-1");
  assert.deepEqual(wrapped, [{ folderId: "folder-banking", name: "Banking", parentId: undefined }]);
});

test("hands each login's otpauth URI over apart from the item, which never holds it", async () => {
  const uris: string[] = [];
  const items = await createPassCliAdapter(fakeCommand("json:items-full")).listItems("vault-1", "Personal", {
    onTotpUri: (itemId, uri) => uris.push(`${itemId} ${uri}`),
  });
  assert.deepEqual(uris, ["item-login otpauth://totp/Example?secret=MUST_NEVER_BE_CACHED"]);
  assert.equal(JSON.stringify(items).includes("otpauth"), false);
});

test("gets item details without adding list-only show-secrets flag", async () => {
  const detail = await createPassCliAdapter(fakeCommand("json:item-view")).getItem("vault-1", "item-login");

  assert.equal(detail.password, "detail-password");
  assert.equal(detail.shareId, "vault-1");
});

test("an item's details come with its attachments, which pass-cli prints beside the item", async () => {
  const detail = await createPassCliAdapter(fakeCommand("json:item-view-attachments")).getItem("vault-1", "item-login");
  assert.deepEqual(detail.attachments, [
    { id: "attachment-1", name: "passport.pdf", size: 1258291 },
    { id: "attachment-2", name: "contract.pdf", size: 86016 },
  ]);
  assert.equal(detail.password, "detail-password");
  assert.equal(detail.hasAttachments, true);
  const without = await createPassCliAdapter(fakeCommand("json:item-view")).getItem("vault-1", "item-login");
  assert.deepEqual(without.attachments, []);
});

test("the list of a vault's items says which ones have attachments, with no other command", async () => {
  const items = await createPassCliAdapter(fakeCommand("json:items-attachments")).listItems("vault-1", "Personal");
  assert.deepEqual(
    items.map((item) => [item.title, item.hasAttachments]),
    [
      ["Passport", true],
      ["Example Login", undefined],
    ],
  );
});

test("downloads an attachment into the file it's given, with IDs that stay attached to their flags", async () => {
  assert.deepEqual(attachmentDownloadArgs("-share", "-5item", "-attachment", "/tmp/passport.pdf"), [
    "item",
    "attachment",
    "download",
    "--share-id=-share",
    "--item-id=-5item",
    "--attachment-id=-attachment",
    "--output=/tmp/passport.pdf",
  ]);
  const dir = mkdtempSync(join(tmpdir(), "proton-pass-attachment-"));
  try {
    const path = join(dir, "passport.pdf");
    const used: string[] = [];
    const adapter = createPassCliAdapter(
      fakeCommand("attachment-download"),
      {},
      { onSessionUsed: () => used.push("used") },
    );
    await adapter.downloadAttachment("vault-1", "item-login", "attachment-1", path);
    assert.equal(readFileSync(path, "utf8"), "FAKE ATTACHMENT");
    assert.deepEqual(used, ["used"]);

    await assert.rejects(
      createPassCliAdapter(fakeCommand("attachment-download-fail")).downloadAttachment(
        "vault-1",
        "item-login",
        "attachment-1",
        path,
      ),
      (error: unknown) =>
        error instanceof PassCliError && error.message === "Error: The attachment couldn't be downloaded",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a download gets more time than the other commands: a large file takes a while", async () => {
  const dir = mkdtempSync(join(tmpdir(), "proton-pass-attachment-"));
  try {
    const path = join(dir, "passport.pdf");
    // Every other command of this adapter is stopped after 100 ms.
    const adapter = createPassCliAdapter(fakeCommand("attachment-download-slow"), { timeout: 100 });
    await adapter.downloadAttachment("vault-1", "item-login", "attachment-1", path);
    assert.equal(readFileSync(path, "utf8"), "FAKE ATTACHMENT");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("accepts wrapped and flat TOTP maps", async () => {
  const wrapped = await createPassCliAdapter(fakeCommand("json:totps-wrapper")).getTotpCodes("vault-1", "item-1");
  const flat = await createPassCliAdapter(fakeCommand("json:totps-flat")).getTotpCodes("vault-1", "item-1");

  assert.deepEqual(wrapped, { totp: "123456", recovery: "654321" });
  assert.deepEqual(flat, { primary: "111222", secondary: "333444" });
});

test("rejects malformed JSON as invalid CLI output", async () => {
  const adapter = createPassCliAdapter(fakeCommand("malformed-json"));

  await assert.rejects(adapter.listVaults(), (error: unknown) => {
    assert.equal(error instanceof PassCliError && error.type, "invalid_output");
    return true;
  });
});

test("items have their last use by Proton Pass from pass-cli 2.7.1, and whether they're pinned from 2.8.1", async () => {
  const items = await createPassCliAdapter(fakeCommand("json:items-2.8.1")).listItems("vault-1", "Personal");
  assert.equal(
    items.map((entry) => `${entry.itemId} ${entry.lastUsedAt ?? "-"} ${entry.pinned === true}`).join(),
    "item-login 2026-11-30T18:45:00.000Z true,item-note - false",
  );
  // pass-cli 2.5.1 prints neither: nothing is said rather than false dates or flags.
  const [old] = await createPassCliAdapter(fakeCommand("json:items-full")).listItems("vault-1", "Personal");
  assert.equal("lastUsedAt" in old || "pinned" in old, false);
});

test("hands over the folders that `item list` prints with the items from pass-cli 2.6.0, which 2.5.1 doesn't", async () => {
  const foldersListed = async (mode: string, shareId: string) => {
    const listed: unknown[] = [];
    await createPassCliAdapter(fakeCommand(mode)).listItems(shareId, "Personal", {
      onFolders: (folders) => listed.push(folders),
    });
    return listed;
  };
  assert.deepEqual(await foldersListed("json:items-2.8.1", "vault-1"), [
    [
      { folderId: "folder-banking", name: "Banking", parentId: undefined },
      { folderId: "folder-cards", name: "Cards", parentId: "folder-banking" },
    ],
  ]);
  assert.deepEqual(await foldersListed("json:items-full", "vault-1"), []);
  // Also listed without their contents, for a vault whose policy hides them.
  assert.deepEqual(await foldersListed("policy-hidden", "vault-9"), [
    [{ folderId: "folder-team", name: "Team", parentId: undefined }],
  ]);
});
