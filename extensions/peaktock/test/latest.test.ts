import { describe, expect, it } from "vitest";
import { createSerialQueue } from "../src/latest";

/** A promise the test resolves by hand, to control the order tasks finish in. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("createSerialQueue", () => {
  it("starts a task only after the previous one finished", async () => {
    const queue = createSerialQueue();
    const order: string[] = [];
    const slow = deferred<void>();

    const first = queue.run(async () => {
      order.push("connect start");
      await slow.promise;
      order.push("connect end");
    });
    const second = queue.run(async () => {
      order.push("disconnect");
    });
    slow.resolve();
    await Promise.all([first, second]);

    expect(order).toEqual(["connect start", "connect end", "disconnect"]);
  });

  it("keeps going after a task fails", async () => {
    const queue = createSerialQueue();
    await expect(queue.run(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await queue.run(async () => 2)).toBe(2);
  });
});
