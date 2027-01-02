import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { decodeBase32, encodeBase32 } from "../src/lib/base32";
import { cacheFileName, readLocalGrokBots } from "../src/lib/local-data";

const SLICE_PREFIX = "sand.client.slice.";

test("base32 round-trips the RFC 4648 vectors in lowercase", () => {
  assert.equal(encodeBase32("f"), "my");
  assert.equal(encodeBase32("fo"), "mzxq");
  assert.equal(encodeBase32("foo"), "mzxw6");
  assert.equal(encodeBase32("foob"), "mzxw6yq");
  assert.equal(encodeBase32("fooba"), "mzxw6ytb");
  assert.equal(encodeBase32("foobar"), "mzxw6ytboi");
  assert.equal(
    decodeBase32(encodeBase32("sand.client.slice.account.grok%7Cuser.roster.last-roster")),
    "sand.client.slice.account.grok%7Cuser.roster.last-roster"
  );
});

test("reads only the bots stored for the signed-in account", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "grok-bot-chat-"));
  try {
    const persistence = path.join(root, "sand-client-persistence");
    await mkdir(persistence);
    const slot = "grok|user_test";
    const account = `${SLICE_PREFIX}account.${encodeURIComponent(slot)}.`;
    await writeSlice(persistence, `${SLICE_PREFIX}client-meta.account-slot`, slot);
    await writeSlice(persistence, `${account}roster.last-roster`, {
      rows: [
        { id: "ada-id", name: "🤖 Ada", unreadCount: 2, lastEntry: { text: "old preview" } },
        { id: "bob-id", name: "Bob", lastEntry: { text: "Bob says hi" } },
        { id: "gone-id", name: "Gone", isRemovedFromSidebar: true },
        { id: 4, name: "Not a string id" },
      ],
    });
    await writeSlice(persistence, `${account}ui-agent-refs`, { pinnedAgentIds: ["ada-id"] });
    await writeSlice(persistence, `${account}transcript.replicas.ada-id`, {
      entries: [
        { kind: "message", role: "user", content: "Ship the notes", timestampMs: 1_700_000_000_000 },
        { kind: "send-message", message: { type: "text", content: "On it" }, timestampMs: 1_700_000_000_500 },
        { kind: "event", event: { type: "automation-changed" } },
      ],
    });
    await writeSlice(persistence, `${SLICE_PREFIX}account.other-user.roster.last-roster`, {
      rows: [{ id: "other-id", name: "Other account" }],
    });

    const result = await readLocalGrokBots(root);
    assert.equal(result.status, "ok");
    if (result.status !== "ok") return;
    assert.deepEqual(
      result.bots.map((bot) => bot.id),
      ["ada-id", "bob-id"]
    );
    const ada = result.bots[0];
    assert.equal(ada?.name, "🤖 Ada");
    assert.equal(ada?.unreadCount, 2);
    assert.equal(ada?.pinned, true);
    assert.equal(ada?.lastMessagePreview, "On it");
    assert.deepEqual(
      ada?.messages.map((message) => message.role),
      ["user", "bot"]
    );
    assert.equal(ada?.messages[0]?.text, "Ship the notes");
    assert.equal(result.bots[1]?.pinned, false);
    assert.equal(result.bots[1]?.lastMessagePreview, "Bob says hi");
    assert.equal(result.bots[1]?.unreadCount, undefined);
    assert.equal(JSON.stringify(result).includes("Other account"), false);
    assert.equal(JSON.stringify(result).includes("Gone"), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("returns missing or unreadable instead of an empty invented list", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "grok-bot-chat-"));
  try {
    assert.equal((await readLocalGrokBots(path.join(root, "absent"))).status, "missing");

    const persistence = path.join(root, "sand-client-persistence");
    await mkdir(persistence);
    await writeFile(path.join(persistence, cacheFileName(`${SLICE_PREFIX}client-meta.account-slot`)), "{");
    assert.equal((await readLocalGrokBots(root)).status, "unreadable");

    await writeSlice(persistence, `${SLICE_PREFIX}client-meta.account-slot`, "grok|user_test");
    const account = `${SLICE_PREFIX}account.${encodeURIComponent("grok|user_test")}.`;
    await writeSlice(persistence, `${account}roster.last-roster`, { rows: [] });
    const empty = await readLocalGrokBots(root);
    assert.deepEqual(empty, { status: "ok", bots: [] });

    await writeSlice(persistence, `${account}roster.last-roster`, { rows: [{ nope: true }] });
    assert.equal((await readLocalGrokBots(root)).status, "unreadable");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

async function writeSlice(dir: string, key: string, value: unknown) {
  await writeFile(path.join(dir, cacheFileName(key)), JSON.stringify({ schemaVersion: 1, value }), "utf8");
}
