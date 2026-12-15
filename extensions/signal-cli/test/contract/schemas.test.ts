// Checks the hand-written test data against signal-cli's own JSON schemas, so the fixtures and the
// fake signal-cli stay true to what the real one prints. Needs SIGNAL_CLI_SCHEMAS: a folder with the
// unpacked signal-cli-<version>-json-schemas.tar.gz from a signal-cli release (CI downloads it).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import Ajv2020 from "ajv/dist/2020.js";
import { rpc } from "../../src/signal/cli.ts";
import { ENVELOPES } from "../fixtures/envelopes.ts";

const dir = process.env.SIGNAL_CLI_SCHEMAS;
if (process.env.CONTRACT_REQUIRED && !process.env.SIGNAL_CLI_SCHEMAS) throw new Error("SIGNAL_CLI_SCHEMAS is not set");
const skip = dir ? false : "set SIGNAL_CLI_SCHEMAS to an unpacked signal-cli json-schemas release";
const FAKE = { bin: join(import.meta.dirname, "..", "fixtures", "fake-signal-cli"), account: "+4900000000" };

function validator() {
  // Ajv's CommonJS default export arrives as the module object under Node's type stripping.
  const Ajv = ((Ajv2020 as unknown as { default?: typeof Ajv2020 }).default ?? Ajv2020) as typeof Ajv2020;
  const ajv = new Ajv({ strict: false, allErrors: true });
  for (const file of readdirSync(dir!).filter((f) => f.endsWith(".schema.json"))) {
    ajv.addSchema(JSON.parse(readFileSync(join(dir!, file), "utf8")));
  }
  return (schema: string, value: unknown, label: string) => {
    const validate = ajv.getSchema(schema);
    assert.ok(validate, `schema ${schema} not found in ${dir}`);
    const ok = validate(value);
    assert.ok(ok, `${label} does not match ${schema}: ${ajv.errorsText(validate.errors)}`);
  };
}

test("every envelope fixture matches message-envelope.schema.json", { skip }, () => {
  const check = validator();
  for (const [name, env] of Object.entries(ENVELOPES)) check("message-envelope.schema.json", env, `fixture "${name}"`);
});

test("the fake signal-cli's send and listContacts results match the schemas", { skip }, async () => {
  const check = validator();
  for (const failed of [false, true]) {
    if (failed) process.env.FAKE_SEND_FAILED = "1";
    const [send, contacts] = await rpc(FAKE, [{ method: "send" }, { method: "listContacts" }]);
    delete process.env.FAKE_SEND_FAILED;
    assert.ok(send.ok && contacts.ok);
    for (const r of (send.result as { results: unknown[] }).results) {
      check("send-message-result.schema.json", r, "send result");
    }
    for (const c of contacts.result as unknown[]) check("contact.schema.json", c, "listContacts entry");
  }
});
