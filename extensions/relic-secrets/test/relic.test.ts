import { expect, test } from "bun:test";
import type { RunOptions } from "../src/lib/cli";
import { Relic, type SecretRef } from "../src/lib/relic";

function fake(response: unknown) {
  const calls: { args: string[]; options?: RunOptions }[] = [];
  const relic = new Relic(async (args, options) => {
    calls.push({ args, options });
    return { exitCode: 0, stdout: JSON.stringify(response), stderr: "" };
  });
  return { relic, calls };
}

const REF: SecretRef = {
  projectId: "p1",
  environment: "-odd name",
  folder: "api",
  key: "TOKEN",
  scope: "server",
};

test("keeps a new value out of the arguments and preserves its last newline", async () => {
  const { relic, calls } = fake({ status: "created" });
  expect(await relic.setSecret(REF, "line\n")).toBe("created");
  expect(calls).toEqual([
    {
      args: [
        "secrets",
        "set",
        "--project=p1",
        "--environment=-odd name",
        "--folder=api",
        "--scope=server",
        "--json",
        "--",
        "TOKEN",
      ],
      options: { input: "line\n\n" },
    },
  ]);
});

test("reads a value from JSON", async () => {
  const { relic } = fake({ value: " exact value\n" });
  expect(await relic.secretValue(REF)).toBe(" exact value\n");
});

test("hides archived projects", async () => {
  const { relic } = fake([
    { id: "a", isArchived: true },
    { id: "b", isArchived: false },
  ]);
  expect((await relic.projects()).map((project) => project.id)).toEqual(["b"]);
});

test("sends a vault item over stdin only", async () => {
  const { relic, calls } = fake({});
  const input = { kind: "secret", name: "Test", fields: { value: "s3cret" } };
  await relic.addVaultItem(input);
  expect(calls[0]?.args.join(" ")).toBe("vault add --stdin --json");
  expect(JSON.parse(calls[0]?.options?.input ?? "")).toEqual(input);
});
