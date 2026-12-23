import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseResult, requestBody, spokenWord } from "../src/youdao.ts";
for (const [q, to] of [
  ["ice cream", "zh-CHS"],
  ["今天用 Raycast 查词", "en"],
  ["12345678901234567890123", "zh-CHS"],
]) {
  test(q, () => {
    const params = requestBody(q, { appKey: "key", appSecret: "secret" });
    assert.equal(params.get("q"), q);
    assert.equal(params.get("to"), to);
    assert.ok(!params.toString().includes("secret"));
    const input = q.length > 20 ? "1234567890234567890123" : q;
    assert.equal(
      params.get("sign"),
      createHash("sha256")
        .update(`key${input}${params.get("salt")}${params.get("curtime")}secret`)
        .digest("hex"),
    );
  });
}
test("dictionary and sentences", () => {
  const r = parseResult({
    errorCode: "0",
    translation: ["苹果"],
    basic: { "us-phonetic": "æpl", explains: ["n. 苹果"] },
  });
  assert.equal(r.phonetic, "US [æpl]");
  assert.deepEqual(r.explains, ["n. 苹果"]);
  assert.equal(parseResult({ errorCode: 0, translation: ["Good morning."] }).text, "Good morning.");
});
test("errors", () => {
  assert.throws(() => parseResult({ errorCode: "202" }), /AppSecret/);
  assert.throws(() => parseResult({ errorCode: 0, translation: [] }), /No translation/);
});
test("both accents, web meanings and empty rows", () => {
  const r = parseResult({
    errorCode: 0,
    translation: ["你好"],
    basic: { "uk-phonetic": "ə", "us-phonetic": "o" },
    web: [
      { key: "Say Hello", value: ["问好", "打招呼"] },
      { key: "empty", value: [] },
    ],
  });
  assert.equal(r.phonetic, "UK [ə]   US [o]");
  assert.deepEqual(r.web, [{ key: "Say Hello", meaning: "问好；打招呼" }]);
});
test("pronounce only the English word in either direction", () => {
  assert.equal(spokenWord("hello", "你好"), "hello");
  assert.equal(spokenWord("计算机", "computer"), "computer");
  assert.equal(spokenWord("how are you", "你好吗"), undefined);
  assert.equal(spokenWord("你好", "hello world"), undefined);
});
