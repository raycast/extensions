import { describe, expect, test } from "bun:test";
import { ShipmailClient } from "shipmail";

import { inboxFolderId } from "./inbox";
import type { Session } from "./session";

function countingSession(responses: (() => Response)[]): { session: Session; calls: () => number } {
  let calls = 0;
  const client = new ShipmailClient({
    apiKey: "",
    baseUrl: "https://shipmail.test",
    maxRetries: 0,
    fetch: async () => {
      const respond = responses[calls] ?? responses[responses.length - 1];
      calls += 1;
      if (!respond) throw new Error("No response");
      return respond();
    },
  });
  return { session: { client, userId: "usr_1", organization: { id: "org_1", name: "Acme" } }, calls: () => calls };
}

const folders = () =>
  Response.json({
    object: "list",
    data: [
      { id: "fld_sent", role: "sent" },
      { id: "fld_inbox", role: "inbox" },
    ],
  });

describe("inboxFolderId", () => {
  test("reads a mailbox's folders once per client", async () => {
    const { session, calls } = countingSession([folders]);
    expect(await inboxFolderId(session, "mbx_1")).toBe("fld_inbox");
    expect(await inboxFolderId({ ...session }, "mbx_1")).toBe("fld_inbox");
    expect(calls()).toBe(1);
    await inboxFolderId(session, "mbx_2");
    expect(calls()).toBe(2);
  });

  test("reads the folders again after a failure", async () => {
    const failure = () => Response.json({ error: { message: "Down" } }, { status: 500 });
    const { session, calls } = countingSession([failure, folders]);
    await expect(inboxFolderId(session, "mbx_1")).rejects.toThrow();
    expect(await inboxFolderId(session, "mbx_1")).toBe("fld_inbox");
    expect(calls()).toBe(2);
  });
});
