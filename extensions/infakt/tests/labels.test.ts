import assert from "node:assert/strict";
import { test } from "node:test";

import { bankAccountLabel, clientLabel, matchesSearch, withCurrentOption } from "@/utils/labels";

test("clientLabel leaves out what the client does not have", () => {
  assert.equal(clientLabel({ company_name: "ACME", nip: "5260250274" }), "ACME [5260250274]");
  assert.equal(clientLabel({ company_name: "ACME", nip: null }), "ACME");
  assert.equal(clientLabel({ company_name: "", first_name: "Jan", last_name: null }), "Jan");
  assert.equal(clientLabel({}), "Unnamed Client");
});

test("bankAccountLabel leaves out a missing custom name", () => {
  assert.equal(bankAccountLabel({ bank_name: "mBank", custom_name: null }), "mBank");
  assert.equal(bankAccountLabel({ bank_name: "mBank", custom_name: "EUR" }), "mBank – EUR");
});

test("matchesSearch looks in every field and ignores case and surrounding spaces", () => {
  assert.ok(matchesSearch(" acme ", ["1/12/2026", "ACME sp. z o.o."]));
  assert.ok(matchesSearch("12/2026", ["1/12/2026", null]));
  assert.ok(matchesSearch("", [null, undefined]));
  assert.ok(!matchesSearch("other", ["1/12/2026", "ACME", null]));
});

test("withCurrentOption keeps the selected value in the list while the rest is loading", () => {
  const current = { value: "2", title: "Two" };

  assert.deepEqual(withCurrentOption([], current), [current]);
  assert.deepEqual(withCurrentOption([{ value: "2", title: "Loaded" }], current), [{ value: "2", title: "Loaded" }]);
  assert.deepEqual(withCurrentOption([{ value: "1", title: "One" }], { value: "", title: "" }), [
    { value: "1", title: "One" },
  ]);
});
