// Made-up chats for the demo mode used to take Store screenshots (see src/api.ts and
// scripts/demo.ts). Everything goes through the real Ingester, so the demo looks like real data.
// No Raycast imports, so it can be tested.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { authorKey, directConversationId, groupConversationId, Store } from "./db.ts";
import { Ingester, type JsonEnvelope } from "./ingest.ts";

export const DEMO_ACCOUNT = { number: "+15555550123", uuid: "d0000000-0000-4000-8000-000000000000" };

const MAYA = { number: "+15555550101", uuid: "d1000000-0000-4000-8000-000000000001", name: "Maya Fischer" };
const JONAS = { number: "+15555550102", uuid: "d2000000-0000-4000-8000-000000000002", name: "Jonas Weber" };
const PRIYA = { number: "+15555550103", uuid: "d3000000-0000-4000-8000-000000000003", name: "Priya Shah" };
const CREW = { groupId: "ZGVtby1jbGltYmluZy1jcmV3LWdyb3VwLWlkLTAwMDE=", groupName: "Climbing Crew", revision: 3 };
type Person = typeof MAYA;

const MIN = 60_000;
const ROUTE_PLAN = "demo-route-plan.pdf";

function from(p: Person, t: number, rest: Partial<JsonEnvelope>): JsonEnvelope {
  return { sourceNumber: p.number, sourceUuid: p.uuid, sourceName: p.name, sourceDevice: 1, timestamp: t, ...rest };
}

function text(p: Person, t: number, message: string, extra: object = {}): JsonEnvelope {
  return from(p, t, { dataMessage: { timestamp: t, message, ...extra } });
}

function sent(t: number, message: string, to: Person | null, extra: object = {}): JsonEnvelope {
  const destination = to
    ? { destinationNumber: to.number, destinationUuid: to.uuid }
    : { destinationNumber: DEMO_ACCOUNT.number, destinationUuid: DEMO_ACCOUNT.uuid };
  return {
    sourceNumber: DEMO_ACCOUNT.number,
    sourceUuid: DEMO_ACCOUNT.uuid,
    sourceDevice: 1,
    timestamp: t,
    syncMessage: { sentMessage: { timestamp: t, message, ...destination, ...extra } },
  };
}

function react(
  p: Person,
  t: number,
  emoji: string,
  target: { uuid: string; number: string },
  targetTs: number,
  extra: object = {},
) {
  return from(p, t, {
    dataMessage: {
      timestamp: t,
      ...extra,
      reaction: {
        emoji,
        targetAuthorUuid: target.uuid,
        targetAuthorNumber: target.number,
        targetSentTimestamp: targetTs,
        isRemove: false,
      },
    },
  });
}

/**
 * Fills an empty store with a few chats relative to `now`: a group with quotes, reactions and a file,
 * direct chats with read receipts and an edit, and Note to Self. Writes the demo attachment into
 * `<signalDataDir>/attachments`.
 */
export function seedDemo(store: Store, signalDataDir: string, now = Date.now()): void {
  const ingest = new Ingester(store, signalDataDir);
  const at = (minutesAgo: number) => now - minutesAgo * MIN;
  const group = { groupInfo: CREW };

  mkdirSync(join(signalDataDir, "attachments"), { recursive: true });
  writeFileSync(join(signalDataDir, "attachments", ROUTE_PLAN), "%PDF-1.4\n% demo route plan\n");

  store.replaceContacts(
    [MAYA, JONAS, PRIYA].map((p) => ({
      key: authorKey(p.uuid, p.number),
      uuid: p.uuid,
      number: p.number,
      username: null,
      name: p.name,
      isContact: true,
    })),
  );
  store.replaceGroups([
    {
      id: CREW.groupId,
      name: CREW.groupName,
      isMember: true,
      members: [MAYA, JONAS, PRIYA, DEMO_ACCOUNT].map((p) => ({ uuid: p.uuid, number: p.number })),
    },
  ]);

  const envelopes: JsonEnvelope[] = [
    // Yesterday, with Jonas: answered and read.
    text(JONAS, at(26 * 60), "Are we still on for bouldering on Saturday?"),
    sent(at(26 * 60 - 4), "Yes! 10 am at the usual place 🧗", JONAS),

    // This morning, with Maya: tickets, a heart on our reply, then an edited thank-you (unread).
    text(MAYA, at(190), "Did you get the tickets for Friday?"),
    sent(at(186), "Got them! Row 7, seats 12 and 13", MAYA),
    react(MAYA, at(185), "❤️", DEMO_ACCOUNT, at(186)),
    text(MAYA, at(184), "Amazing, thank you!"),
    from(MAYA, at(183), {
      editMessage: {
        targetSentTimestamp: at(184),
        dataMessage: { timestamp: at(183), message: "Amazing, thank you so much!! 🎉" },
      },
    }),

    // The group: a plan coming together; the last two messages are unread.
    text(MAYA, at(95), "Who's bringing the rope for Sunday?", group),
    text(JONAS, at(92), "I can bring mine, it's the 60 m one", group),
    sent(at(88), "Perfect, I'll bring snacks and the first-aid kit", null, group),
    text(PRIYA, at(70), "Weather looks great: 18 °C and sunny ☀️", group),
    react(MAYA, at(69), "👍", PRIYA, at(70), group),
    react(JONAS, at(68), "👍", PRIYA, at(70), group),
    text(MAYA, at(21), "Great, then we can do the long routes", {
      ...group,
      quote: {
        id: at(92),
        authorUuid: JONAS.uuid,
        authorNumber: JONAS.number,
        text: "I can bring mine, it's the 60 m one",
      },
    }),
    text(PRIYA, at(12), "Here's the route plan for the crag", {
      ...group,
      attachments: [{ contentType: "application/pdf", filename: "Route plan.pdf", id: ROUTE_PLAN, size: 245_760 }],
    }),

    // Priya, a few minutes ago (unread).
    text(PRIYA, at(4), "Could you send me the photos from last weekend?"),

    // Note to Self.
    sent(at(300), "Buy chalk and new climbing tape", null),
  ];
  // The sent message without a group and with ourselves as destination lands in Note to Self.
  for (const env of envelopes) ingest.handle(env);

  // Receipts for our messages, and what we've already read.
  store.applyReceipt([at(26 * 60 - 4), at(186)], "read");
  store.applyReceipt([at(88)], "delivered");
  store.markConversationRead(directConversationId(JONAS.uuid, JONAS.number));
  store.markConversationRead(directConversationId(MAYA.uuid, MAYA.number), at(190));
  store.markConversationRead(groupConversationId(CREW.groupId), at(70));

  for (const key of ["initialSyncRequested", "contactsRefreshedAt", "lastSyncAt", "lastEventAt"]) {
    store.setMeta(key, String(now));
  }
}

/**
 * Builds a complete demo folder: `config.json` for the demo account, a fake signal-cli data dir
 * (accounts.json, so the service knows its own UUID, plus the demo attachment), a seeded
 * `signal.db` and the `enabled` flag that src/api.ts looks for. Replaces an earlier demo folder.
 */
export function createDemo(dir: string, signalCli: string, now = Date.now()): void {
  rmSync(dir, { recursive: true, force: true });
  const signalDataDir = join(dir, "signal-cli");
  mkdirSync(join(signalDataDir, "data"), { recursive: true, mode: 0o700 });
  writeFileSync(
    join(signalDataDir, "data", "accounts.json"),
    JSON.stringify({ accounts: [{ number: DEMO_ACCOUNT.number, uuid: DEMO_ACCOUNT.uuid, path: "demo" }] }),
  );
  writeFileSync(join(signalDataDir, "data", "demo"), JSON.stringify({ deviceId: 3 }));
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({ account: DEMO_ACCOUNT.number, signalCli, signalDataDir }, null, 2) + "\n",
  );
  const store = new Store(join(dir, "signal.db"), DEMO_ACCOUNT.number, DEMO_ACCOUNT.uuid);
  try {
    seedDemo(store, signalDataDir, now);
  } finally {
    store.close();
  }
  writeFileSync(join(dir, "enabled"), "");
}
