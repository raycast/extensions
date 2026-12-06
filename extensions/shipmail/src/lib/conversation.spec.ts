import { describe, expect, test } from "bun:test";
import { ShipmailClient } from "shipmail";

import {
  moveMessages,
  organizeFailure,
  PartialWriteError,
  ReadStepError,
  readStateActions,
  updateAttention,
  writeEach,
  type ThreadTarget,
} from "./conversation";
import { isPermissionError } from "./permission";
import type { Session } from "./session";

function scopeRefusal(): Response {
  return Response.json(
    { error: { type: "authorization_error", code: "insufficient_scope", message: "Insufficient permissions." } },
    { status: 403 },
  );
}

function sessionWith(write: () => Response): Session {
  const client = new ShipmailClient({
    apiKey: "",
    baseUrl: "https://shipmail.test",
    maxRetries: 0,
    fetch: async (_input, init) => (init?.method === undefined || init.method === "GET" ? scopeRefusal() : write()),
  });
  return { client, userId: "usr_1", organization: { id: "org_1", name: "Acme" } };
}

const target: ThreadTarget = {
  mailbox: { id: "mbx_1", email: "support@acme.test" },
  conversationId: "thd_1",
  subject: "Hello",
  senderEmail: null,
  unread: true,
  inbox: "load",
  version: "load",
};

describe("organize actions", () => {
  test("a refused read before a move needs Read mail", async () => {
    const error = await moveMessages(
      sessionWith(() => Response.json({})),
      target,
      "archive",
    ).catch((caught: unknown) => caught);
    const failure = organizeFailure(error, "Could not archive");
    expect(failure.permission).toBe("mail_read");
    expect(isPermissionError(failure.reason)).toBe(true);
  });

  test("a refused read of the version before Mark Done needs Read mail", async () => {
    const error = await updateAttention(
      sessionWith(() => Response.json({})),
      target,
      { done: true },
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ReadStepError);
    expect(organizeFailure(error, "Could not mark it done").permission).toBe("mail_read");
  });

  test("a refused write needs Organize mail", async () => {
    const error = await updateAttention(sessionWith(scopeRefusal), { ...target, version: 3 }, { done: true }).catch(
      (caught: unknown) => caught,
    );
    const failure = organizeFailure(error, "Could not mark it done");
    expect(failure).toMatchObject({ title: "Could not mark it done", permission: "mail_organize", partial: false });
    expect(isPermissionError(failure.reason)).toBe(true);
  });

  test("a write refused partway keeps the count of messages moved", () => {
    const refusal = new Error("Insufficient permissions.");
    const partial = (done: number, total: number) => `Archived ${done} of ${total} messages`;
    expect(organizeFailure(new PartialWriteError(2, 5, refusal), "Could not archive", partial)).toEqual({
      title: "Archived 2 of 5 messages",
      reason: refusal,
      permission: "mail_organize",
      partial: true,
    });
    expect(organizeFailure(new PartialWriteError(0, 5, refusal), "Could not archive", partial)).toEqual({
      title: "Could not archive",
      reason: refusal,
      permission: "mail_organize",
      partial: false,
    });
  });
});

describe("writeEach", () => {
  test("writes every message, one at a time", async () => {
    const order: string[] = [];
    let running = 0;
    await writeEach(["eml_1", "eml_2", "eml_3"], async (id) => {
      running += 1;
      expect(running).toBe(1);
      await Promise.resolve();
      order.push(id);
      running -= 1;
    });
    expect(order).toEqual(["eml_1", "eml_2", "eml_3"]);
  });

  test("stops at the first failure and reports how many messages changed", async () => {
    const written: string[] = [];
    const limited = new Error("Rate limited");
    const result = writeEach(["eml_1", "eml_2", "eml_3", "eml_4"], async (id) => {
      if (id === "eml_3") throw limited;
      written.push(id);
    });
    const error = await result.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PartialWriteError);
    if (!(error instanceof PartialWriteError)) return;
    expect([error.done, error.total, error.reason]).toEqual([2, 4, limited]);
    expect(written).toEqual(["eml_1", "eml_2"]);
  });
});

describe("readStateActions", () => {
  test("offers the opposite of a known read state", () => {
    expect(readStateActions(true)).toEqual([true]);
    expect(readStateActions(false)).toEqual([false]);
  });

  test("offers both Mark Read and Mark Unread when the state is unknown", () => {
    expect(readStateActions(null)).toEqual([true, false]);
  });
});
