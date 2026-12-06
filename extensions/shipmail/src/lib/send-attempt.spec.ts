import { describe, expect, test } from "bun:test";

import { sendAttempt, type SendAttempt } from "./send-attempt";

function counters() {
  let prepared = 0;
  let keys = 0;
  return {
    prepare: async () => ++prepared,
    newKey: () => `key_${++keys}`,
    prepared: () => prepared,
  };
}

describe("sendAttempt", () => {
  test("a second submission made before the first finishes preparing shares it", async () => {
    const holder: { current: SendAttempt<number> | undefined } = { current: undefined };
    const { prepare, newKey, prepared } = counters();
    const first = sendAttempt(holder, "a", prepare, newKey);
    const second = sendAttempt(holder, "a", prepare, newKey);
    expect(holder.current).toBe(first);
    expect(second).toBe(first);
    expect(prepared()).toBe(1);
    expect(await second.prepared).toBe(1);
  });

  test("an edited message gets a new key and a new preparation", async () => {
    const holder: { current: SendAttempt<number> | undefined } = { current: undefined };
    const { prepare, newKey } = counters();
    sendAttempt(holder, "a", prepare, newKey);
    const edited = sendAttempt(holder, "b", prepare, newKey);
    expect(edited.idempotencyKey).toBe("key_2");
    expect(await edited.prepared).toBe(2);
  });

  test("a failed preparation is forgotten, so a retry prepares again", async () => {
    const holder: { current: SendAttempt<number> | undefined } = { current: undefined };
    let calls = 0;
    const prepare = async () => {
      calls += 1;
      if (calls === 1) throw new Error("upload failed");
      return calls;
    };
    const failed = sendAttempt(holder, "a", prepare, () => `key_${calls}`);
    await expect(failed.prepared).rejects.toThrow("upload failed");
    expect(holder.current).toBeUndefined();
    const retry = sendAttempt(holder, "a", prepare, () => "key_retry");
    expect(retry.idempotencyKey).toBe("key_retry");
    expect(await retry.prepared).toBe(2);
  });
});
