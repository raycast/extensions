import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AuthError,
  buildCreateArgs,
  buildListArgs,
  buildOverviewArgs,
  buildToggleArgs,
  buildWriteToArgs,
  candidateBinaryPaths,
  CliError,
  composeAddress,
  describeError,
  INSTALL_COMMAND,
  LOGIN_COMMAND,
  NotInstalledError,
  parseEnvelope,
  resolveBinary,
  validateLocalPart,
  validateRecipient,
} from "../src/lib/cli.ts";
import type { AliasList, Overview } from "../src/lib/types.ts";

test("candidateBinaryPaths includes Homebrew, ~/.local/bin, and PATH entries without duplicates", () => {
  const paths = candidateBinaryPaths("/Users/user", "/opt/homebrew/bin:/custom/bin:/usr/local/bin");
  assert.deepEqual(paths, [
    "/opt/homebrew/bin/mail-alias",
    "/usr/local/bin/mail-alias",
    "/Users/user/.local/bin/mail-alias",
    "/custom/bin/mail-alias",
  ]);
});

test("resolveBinary returns the first executable path or throws NotInstalledError", () => {
  const found = resolveBinary((p) => p === "/Users/user/.local/bin/mail-alias", "/Users/user", "");
  assert.equal(found, "/Users/user/.local/bin/mail-alias");

  assert.throws(() => resolveBinary(() => false, "/Users/user", ""), NotInstalledError);
});

test("CLI argument builders produce expected flags and positional arguments", () => {
  assert.deepEqual(buildOverviewArgs(), ["overview", "--json"]);
  assert.deepEqual(buildListArgs(), ["list", "--json"]);
  assert.deepEqual(
    buildListArgs({ query: "shop", domain: "example.com", mailbox: "main@example.org", state: "on" }),
    ["list", "--on", "--domain", "example.com", "--mailbox", "main@example.org", "--json", "--", "shop"],
  );
  assert.deepEqual(buildListArgs({ state: "off" }), ["list", "--off", "--json"]);
  assert.deepEqual(buildToggleArgs("shop@example.com", false), ["off", "--json", "--", "shop@example.com"]);
  assert.deepEqual(buildToggleArgs("shop@example.com", true), ["on", "--json", "--", "shop@example.com"]);
  assert.deepEqual(
    buildCreateArgs({
      address: "news@example.com",
      note: "newsletters",
      name: "Reader",
      mailboxes: ["main@example.org", "second@example.org"],
    }),
    [
      "create",
      "--note",
      "newsletters",
      "--name",
      "Reader",
      "--mailbox",
      "main@example.org",
      "--mailbox",
      "second@example.org",
      "--json",
      "--",
      "news@example.com",
    ],
  );
  assert.deepEqual(buildWriteToArgs("shop@example.com", "support@example.net"), [
    "write-to",
    "--json",
    "--",
    "shop@example.com",
    "support@example.net",
  ]);
});

test("parseEnvelope parses successful list and overview responses", () => {
  const listJSON = JSON.stringify({
    ok: true,
    data: {
      aliases: [
        {
          address: "shop@example.com",
          on: true,
          forwards_to: ["main@example.org"],
          note: "orders",
          display_name: "",
          created_at: "2026-01-01T00:00:00Z",
          forwarded: 4,
          blocked: 0,
          replied: 1,
          last_activity: null,
        },
      ],
      complete: true,
    },
    error: null,
    warnings: [],
  });

  const listResult = parseEnvelope<AliasList>(listJSON);
  assert.equal(listResult.data.aliases.length, 1);
  assert.equal(listResult.data.aliases[0].address, "shop@example.com");
  assert.deepEqual(listResult.warnings, []);

  const overviewJSON = JSON.stringify({
    ok: true,
    data: {
      server: "https://app.simplelogin.io",
      account: { email: "main@example.org", plan: "paid", alias_limit: null },
      aliases_total: 1,
      aliases_on: 1,
      aliases_off: 0,
      domains: [{ domain: "example.com", mx_verified: true, catch_all: true, catch_all_forwards_to: ["main@example.org"], aliases: 1 }],
      mailboxes: [{ address: "main@example.org", default: true, verified: true, aliases: 1, aliases_on: 1 }],
      other_domains: [],
      complete: true,
    },
    error: null,
    warnings: ["heads up"],
  });

  const overviewResult = parseEnvelope<Overview>(overviewJSON);
  assert.equal(overviewResult.data.domains[0].domain, "example.com");
  assert.deepEqual(overviewResult.warnings, ["heads up"]);
});

test("parseEnvelope throws AuthError for key errors and CliError for other failures", () => {
  const noKey = JSON.stringify({
    ok: false,
    data: null,
    error: {
      code: "no_key",
      message: "there is no API key for https://app.simplelogin.io",
      next: "Run `mail-alias login` in a terminal.",
    },
    warnings: [],
  });

  assert.throws(
    () => parseEnvelope(noKey),
    (err: unknown) => err instanceof AuthError && err.code === "no_key",
  );

  const alreadyExists = JSON.stringify({
    ok: false,
    data: null,
    error: {
      code: "already_exists",
      message: "you already have the alias shop@example.com",
      next: "See it with `show shop@example.com`.",
    },
    warnings: [],
  });

  assert.throws(
    () => parseEnvelope(alreadyExists),
    (err: unknown) => err instanceof CliError && !(err instanceof AuthError) && err.code === "already_exists",
  );

  assert.throws(
    () => parseEnvelope("not json"),
    (err: unknown) => err instanceof CliError && err.code === "internal",
  );
});

test("validation and error descriptions give actionable guidance", () => {
  assert.equal(validateLocalPart("shop-1.orders"), undefined);
  assert.ok(validateLocalPart(""));
  assert.ok(validateLocalPart("shop@example.com"));
  assert.ok(validateLocalPart("a+b"));
  assert.ok(validateLocalPart("a".repeat(41)));
  assert.equal(composeAddress(" Shop ", "@Example.COM"), "shop@example.com");

  assert.equal(validateRecipient("support@example.net"), undefined);
  assert.ok(validateRecipient("not-an-email"));

  const missing = describeError(new NotInstalledError());
  assert.equal(missing.kind, "not_installed");
  assert.ok(missing.message.includes(INSTALL_COMMAND));

  const auth = describeError(new AuthError("no_key", "missing", "Run mail-alias login"));
  assert.equal(auth.kind, "auth");
  assert.ok(auth.message.includes(LOGIN_COMMAND));
});
