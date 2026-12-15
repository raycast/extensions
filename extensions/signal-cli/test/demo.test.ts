import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createDemo, DEMO_ACCOUNT } from "../src/signal/demo.ts";
import { SignalService } from "../src/signal/service.ts";

const tempDirs: string[] = [];
after(() => tempDirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const FAKE = join(import.meta.dirname, "fixtures", "fake-signal-cli");
const NOW = Date.UTC(2026, 11, 15, 12, 0);

function demo() {
  const root = mkdtempSync(join(tmpdir(), "signal-demo-"));
  tempDirs.push(root);
  const dir = join(root, "demo");
  createDemo(dir, FAKE, NOW);
  process.env.FAKE_LOG = join(root, "calls.log");
  const service = new SignalService(dir, join(dir, "config.json"), { offline: true });
  const calls = () => (existsSync(process.env.FAKE_LOG!) ? readFileSync(process.env.FAKE_LOG!, "utf8") : "");
  return { dir, service, calls };
}

test("createDemo writes the flag, the config and a store with the made-up chats", () => {
  const { dir, service } = demo();
  assert.ok(existsSync(join(dir, "enabled")));
  assert.equal(service.cfg.account, DEMO_ACCOUNT.number);
  assert.equal(service.store.selfUuid, DEMO_ACCOUNT.uuid);

  const chats = service.conversations() as { name: string; unread: number }[];
  assert.deepEqual(
    chats.map((c) => [c.name, c.unread]),
    [
      ["Priya Shah", 1],
      ["Climbing Crew", 2],
      ["Maya Fischer", 1],
      ["Note to Self", 0],
      ["Jonas Weber", 0],
    ],
  );
  assert.equal(service.health().unread, 4);
});

test("the demo chats use quotes, reactions, edits, receipts and an attachment", () => {
  const { service } = demo();
  const byName = new Map((service.conversations() as { id: string; name: string }[]).map((c) => [c.name, c.id]));
  const messages = (name: string) =>
    service.messages(byName.get(name)!) as {
      body: string | null;
      outgoing: number | boolean;
      status: string | null;
      editedAt: number | null;
      quote: { text: string | null } | null;
      attachments: { filename: string | null; path: string | null }[];
      reactions: { emoji: string }[];
    }[];

  const crew = messages("Climbing Crew");
  assert.ok(crew.some((m) => m.quote?.text?.includes("60 m")));
  assert.deepEqual(
    crew.find((m) => m.body?.startsWith("Weather"))?.reactions.map((r) => r.emoji),
    ["👍", "👍"],
  );
  const plan = crew.flatMap((m) => m.attachments).find((a) => a.filename === "Route plan.pdf");
  assert.ok(plan?.path && existsSync(plan.path));
  assert.equal(crew.find((m) => m.outgoing)?.status, "delivered");

  const maya = messages("Maya Fischer");
  const edited = maya.find((m) => m.editedAt);
  assert.equal(edited?.body, "Amazing, thank you so much!! 🎉");
  const tickets = maya.find((m) => m.outgoing);
  assert.equal(tickets?.status, "read");
  assert.deepEqual(
    tickets?.reactions.map((r) => r.emoji),
    ["❤️"],
  );
});

test("offline sync, send, react and markRead never start signal-cli", async () => {
  const { service, calls } = demo();
  assert.deepEqual(await service.sync(), { ran: true, received: 0 });
  await service.refreshContacts();

  const priya = (service.conversations() as { id: string; name: string }[]).find((c) => c.name === "Priya Shah")!;
  await service.send({ conversationId: priya.id, message: "Sure, sending them tonight!" });
  const sent = (service.messages(priya.id) as { body: string | null; outgoing: number | boolean }[]).find(
    (m) => m.body === "Sure, sending them tonight!",
  );
  assert.ok(sent?.outgoing);

  const incoming = (service.messages(priya.id) as { authorKey: string; sentAt: number; outgoing: number }[]).find(
    (m) => !m.outgoing,
  )!;
  await service.react({
    conversationId: priya.id,
    targetAuthorKey: incoming.authorKey,
    targetTimestamp: incoming.sentAt,
    emoji: "👍",
    remove: false,
  });
  assert.equal((await service.markRead(priya.id)).marked, 1);
  assert.equal(service.health().unread, 3);

  assert.equal(calls(), "");
});

test("offline device management lists made-up devices and refuses changes", async () => {
  const { service, calls } = demo();
  const devices = await service.listDevices();
  assert.equal(devices.length, 3);
  assert.equal(devices.filter((d) => d.isThisDevice).length, 1);
  await assert.rejects(service.renameDevice("x"), /demo mode/);
  await assert.rejects(service.unlink(), /demo mode/);
  assert.equal(calls(), "");
});
