const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const { runDefinition } = require("../src/lib/execute.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const {
  ENCODE_COMMANDS,
  base64Command,
  escapeQuotesCommand,
  hashTextCommand,
  htmlXmlEntitiesCommand,
  jsonEscapeCommand,
  jwtCommand,
  parseUrlCommand,
  unicodeEscapesCommand,
  urlEncodeDecodeCommand,
} = require("../src/lib/registry/encode.ts");
const { JSON_YAML_COMMANDS, jsonYamlCommand } = require("../src/lib/registry/jsonYaml.ts");

function runResult(def, input, params = {}) {
  return runDefinition(def, {
    input,
    clipboard: "",
    params,
    settings: DEFAULT_SETTINGS,
  });
}

function run(def, input, params = {}) {
  return runResult(def, input, params).output;
}

describe("ENCODE_COMMANDS and JSON_YAML_COMMANDS registry contract", () => {
  it("exports all 9 encode commands and 1 jsonYaml command with explicit unique cliName and EncodeDecode category", () => {
    assert.equal(ENCODE_COMMANDS.length, 9);
    assert.equal(JSON_YAML_COMMANDS.length, 1);
    assert.ok(ENCODE_COMMANDS.includes(parseUrlCommand));
    const cliNames = new Set();
    const ids = new Set();
    for (const cmd of [...ENCODE_COMMANDS, ...JSON_YAML_COMMANDS]) {
      assert.equal(cmd.category, "EncodeDecode");
      assert.match(cmd.cliName, /^cmd-[a-z0-9-]+$/);
      assert.ok(!cliNames.has(cmd.cliName), `duplicate cliName: ${cmd.cliName}`);
      assert.ok(!ids.has(cmd.id), `duplicate id: ${cmd.id}`);
      cliNames.add(cmd.cliName);
      ids.add(cmd.id);
    }
  });
});

describe("base64Command", () => {
  it("encodes and decodes whole text and eachLine preserving CRLF and trailing newline", () => {
    assert.equal(run(base64Command, "hello world", { direction: "encode", scope: "whole" }), "aGVsbG8gd29ybGQ=");
    assert.equal(run(base64Command, "aGVsbG8gd29ybGQ=", { direction: "decode", scope: "whole" }), "hello world");
    assert.equal(run(base64Command, "hi\r\nthere\r\n", { direction: "encode", scope: "eachLine" }), "aGk=\r\ndGhlcmU=\r\n");
    assert.equal(run(base64Command, "aGk=\r\ndGhlcmU=\r\n", { direction: "decode", scope: "eachLine" }), "hi\r\nthere\r\n");
    assert.equal(run(base64Command, "", { direction: "decode", scope: "whole" }), "");
  });

  it("tolerates base64url (- and _) and missing padding on decode", () => {
    const raw = "subjects?_d=1&x=>>??";
    const base64url = Buffer.from(raw, "utf8").toString("base64url");
    assert.ok(base64url.includes("-") || base64url.includes("_") || !base64url.includes("="));
    assert.equal(run(base64Command, base64url, { direction: "decode", scope: "whole" }), raw);
    assert.equal(run(base64Command, "aGVsbG8gd29ybGQ", { direction: "decode", scope: "whole" }), "hello world");
    assert.equal(run(base64Command, "YW", { direction: "decode", scope: "whole" }), "a");
  });

  it("rejects invalid base64 input", () => {
    assert.throws(() => run(base64Command, "not!valid@base64", { direction: "decode" }), /Invalid Base64/i);
    assert.throws(() => run(base64Command, "YWJj=", { direction: "decode" }), /Invalid Base64/i);
  });

  it("wraps encoded output with lineWidth and ignores whitespace/newlines on decode", () => {
    const wrapped = run(base64Command, "abcdef", { direction: "encode", scope: "whole", lineWidth: "4" });
    assert.equal(wrapped, "YWJj\nZGVm");
    assert.equal(run(base64Command, wrapped, { direction: "decode", scope: "whole" }), "abcdef");
    assert.equal(run(base64Command, "YWJj \r\n ZGVm\n", { direction: "decode", scope: "whole" }), "abcdef");
    assert.equal(run(base64Command, "abcdef", { direction: "encode", scope: "whole", lineWidth: "0" }), "YWJjZGVm");
    assert.throws(
      () => run(base64Command, "abcdef", { direction: "encode", scope: "whole", lineWidth: "-1" }),
      /Line width/i,
    );
    const param = base64Command.parameters.find((p) => p.name === "lineWidth");
    assert.equal(param?.inline, false);
  });
});

describe("urlEncodeDecodeCommand", () => {
  it("handles url (encodeURIComponent) and urlFull (encodeURI) modes", () => {
    assert.equal(
      run(urlEncodeDecodeCommand, "https://example.com/a b?k=1&v=2", { direction: "encode", mode: "url" }),
      "https%3A%2F%2Fexample.com%2Fa%20b%3Fk%3D1%26v%3D2",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "https%3A%2F%2Fexample.com%2Fa%20b%3Fk%3D1%26v%3D2", {
        direction: "decode",
        mode: "url",
      }),
      "https://example.com/a b?k=1&v=2",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "https://example.com/a b?k=1&v=2", { direction: "encode", mode: "urlFull" }),
      "https://example.com/a%20b?k=1&v=2",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "https://example.com/a%20b?k=1&v=2", { direction: "decode", mode: "urlFull" }),
      "https://example.com/a b?k=1&v=2",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "a b\nc d\n", { direction: "encode", mode: "url", scope: "eachLine" }),
      "a%20b\nc%20d\n",
    );
  });

  it("handles formUrlEncoded mode for JSON objects, k=v lines, plain text, and decode", () => {
    assert.equal(
      run(urlEncodeDecodeCommand, '{"name":"John Doe","note":"1&2","tag":["a","b c"]}', {
        direction: "encode",
        mode: "formUrlEncoded",
      }),
      "name=John+Doe&note=1%262&tag=a&tag=b+c",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "name=John Doe\nnote=1&2", {
        direction: "encode",
        mode: "formUrlEncoded",
      }),
      "name=John+Doe&note=1%262",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "hello world & friends", {
        direction: "encode",
        mode: "formUrlEncoded",
      }),
      "hello+world+%26+friends",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "hello+world+%26+friends", {
        direction: "decode",
        mode: "formUrlEncoded",
      }),
      "hello world & friends",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "name=John+Doe&note=1%262", {
        direction: "decode",
        mode: "formUrlEncoded",
      }),
      "name=John Doe\nnote=1&2",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "name=John+Doe", {
        direction: "decode",
        mode: "formUrlEncoded",
      }),
      "name=John Doe",
    );
  });

  it("throws on malformed percent-encoding", () => {
    assert.throws(() => run(urlEncodeDecodeCommand, "%E0%A4%A", { direction: "decode", mode: "url" }), /Invalid URL/i);
    assert.throws(
      () => run(urlEncodeDecodeCommand, "%E0%A4%A", { direction: "decode", mode: "urlFull" }),
      /Invalid URI/i,
    );
    assert.throws(
      () => run(urlEncodeDecodeCommand, "a=%E0%A4%A", { direction: "decode", mode: "formUrlEncoded" }),
      /Invalid URL/i,
    );
  });

  it("handles urlPathAndQuery preserving structural delimiters", () => {
    assert.equal(
      run(urlEncodeDecodeCommand, "https://example.com/my path/file name?a=1&b=2", {
        direction: "encode",
        mode: "urlPathAndQuery",
      }),
      "https://example.com/my%20path/file%20name?a=1&b=2",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "https://example.com/my%20path/a%2Fb?k=v%26w&b=2#sec%201", {
        direction: "decode",
        mode: "urlPathAndQuery",
      }),
      "https://example.com/my path/a/b?k=v&w&b=2#sec 1",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "/a b?hello world=1 2&b=2#top part", {
        direction: "encode",
        mode: "urlPathAndQuery",
      }),
      "/a%20b?hello%20world=1%202&b=2#top%20part",
    );
    assert.equal(
      run(urlEncodeDecodeCommand, "", { direction: "encode", mode: "urlPathAndQuery" }),
      "",
    );
    assert.throws(
      () => run(urlEncodeDecodeCommand, "https://example.com/%E0%A4%A", { direction: "decode", mode: "urlPathAndQuery" }),
      /Invalid URL/i,
    );
  });
});

describe("htmlXmlEntitiesCommand", () => {
  it("encodes and decodes html, htmlNonAscii, htmlAllNamed, and xml formats", () => {
    assert.equal(
      run(htmlXmlEntitiesCommand, "<div class=\"a\">café</div>", { direction: "encode", format: "html" }),
      "&lt;div class=&quot;a&quot;&gt;café&lt;/div&gt;",
    );
    assert.equal(
      run(htmlXmlEntitiesCommand, "café", { direction: "encode", format: "htmlNonAscii" }),
      "caf&eacute;",
    );
    assert.equal(
      run(htmlXmlEntitiesCommand, "caf&eacute;", { direction: "decode", format: "htmlNonAscii" }),
      "café",
    );
    const allNamed = run(htmlXmlEntitiesCommand, "a & b ©", { direction: "encode", format: "htmlAllNamed" });
    assert.ok(allNamed.includes("&amp;"));
    assert.equal(run(htmlXmlEntitiesCommand, allNamed, { direction: "decode", format: "htmlAllNamed" }), "a & b ©");
    assert.equal(
      run(htmlXmlEntitiesCommand, "a\r\nb\rc", { direction: "encode", format: "html" }),
      "a&#10;b&#13;c",
    );
    assert.equal(
      run(htmlXmlEntitiesCommand, "a\r\nb\rc", { direction: "encode", format: "xml" }),
      "a&#10;b&#13;c",
    );
    assert.equal(
      run(htmlXmlEntitiesCommand, "<tag attr='x'>a & b</tag>", { direction: "encode", format: "xml" }),
      "&lt;tag attr=&apos;x&apos;&gt;a &amp; b&lt;/tag&gt;",
    );
    assert.equal(
      run(htmlXmlEntitiesCommand, "&lt;tag attr=&apos;x&apos;&gt;a &amp; b&lt;/tag&gt;", {
        direction: "decode",
        format: "xml",
      }),
      "<tag attr='x'>a & b</tag>",
    );
  });

  it("preserves existing valid named/numeric entities when preserveEntities is yes", () => {
    const sample = "AT&amp;T & <b>&#39;hi&#x20;</b> &copy; &notreal;";
    assert.equal(
      run(htmlXmlEntitiesCommand, sample, { direction: "encode", format: "html", preserveEntities: "yes" }),
      "AT&amp;T &amp; &lt;b&gt;&#39;hi&#x20;&lt;/b&gt; &copy; &amp;notreal;",
    );
    assert.equal(
      run(htmlXmlEntitiesCommand, sample, { direction: "encode", format: "xml", preserveEntities: "yes" }),
      "AT&amp;T &amp; &lt;b&gt;&#39;hi&#x20;&lt;/b&gt; &amp;copy; &amp;notreal;",
    );
    assert.equal(
      run(htmlXmlEntitiesCommand, "&amp;", { direction: "encode", format: "html", preserveEntities: "no" }),
      "&amp;amp;",
    );
    const param = htmlXmlEntitiesCommand.parameters.find((p) => p.name === "preserveEntities");
    assert.equal(param?.inline, false);
  });
});

describe("jwtCommand", () => {
  it("encodes and decodes HS256 JWT round-trip including Bearer prefix and claimsInfo", () => {
    const iat = 1700000000;
    const exp = 1700003600; // in the past -> expired: true
    const nbf = 1699999000;
    const payload = { sub: "123", name: "Alice", iat, exp, nbf };

    const token = run(jwtCommand, JSON.stringify(payload), {
      direction: "encodeHS256",
      secret: "my-secret",
    });
    assert.equal(token.split(".").length, 3);

    const decoded = JSON.parse(run(jwtCommand, `Bearer ${token}`, { direction: "decode" }));
    assert.deepEqual(decoded.header, { typ: "JWT", alg: "HS256" });
    assert.deepEqual(decoded.payload, payload);
    assert.equal(decoded.claimsInfo.iat, new Date(iat * 1000).toISOString());
    assert.equal(decoded.claimsInfo.exp, new Date(exp * 1000).toISOString());
    assert.equal(decoded.claimsInfo.nbf, new Date(nbf * 1000).toISOString());
    assert.equal(decoded.claimsInfo.expired, true);
  });

  it("supports custom { header, payload } and non-expired future exp claim", () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const envelope = {
      header: { alg: "HS256", typ: "JWT", kid: "key-1" },
      payload: { sub: "future-user", exp: futureExp },
    };
    const token = run(jwtCommand, JSON.stringify(envelope), {
      direction: "encodeHS256",
      secret: "s3cr3t",
    });
    const decoded = JSON.parse(run(jwtCommand, token, { direction: "decode" }));
    assert.equal(decoded.header.kid, "key-1");
    assert.equal(decoded.claimsInfo.expired, false);
  });

  it("encodes and decodes unsigned JWT with trailing dot", () => {
    const token = run(jwtCommand, '{"sub":"anon"}', { direction: "encodeUnsigned" });
    assert.ok(token.endsWith("."));
    assert.equal(token.split(".").length, 3);
    const decoded = JSON.parse(run(jwtCommand, token, { direction: "decode" }));
    assert.equal(decoded.header.alg, "none");
    assert.deepEqual(decoded.payload, { sub: "anon" });
    assert.deepEqual(decoded.claimsInfo, {});
  });

  it("throws on missing HS256 secret and invalid tokens/payloads", () => {
    assert.throws(
      () => run(jwtCommand, '{"sub":"1"}', { direction: "encodeHS256", secret: "" }),
      /secret is required/i,
    );
    assert.throws(() => run(jwtCommand, "not.a.valid.jwt", { direction: "decode" }), /3 dot-separated/i);
    assert.throws(() => run(jwtCommand, "a.b", { direction: "decode" }), /3 dot-separated/i);
    assert.throws(() => run(jwtCommand, "!!!.@@@.###", { direction: "decode" }), /base64url/i);
    assert.throws(() => run(jwtCommand, "[1,2,3]", { direction: "encodeUnsigned" }), /JSON object/i);
    assert.throws(() => run(jwtCommand, "{bad", { direction: "encodeUnsigned" }), /Invalid JSON/i);
  });

  it("reports signature verification status on decode while keeping secret non-persistent", () => {
    const secretParam = jwtCommand.parameters.find((p) => p.name === "secret");
    assert.equal(secretParam?.persist, false);
    assert.equal(secretParam?.inline, false);

    const token = run(jwtCommand, JSON.stringify({ sub: "alice", exp: 1700003600 }), {
      direction: "encodeHS256",
      secret: "top-secret",
    });

    const noSecret = runResult(jwtCommand, token, { direction: "decode" });
    assert.equal(noSecret.message, "Signature: Not verified");
    assert.equal(JSON.parse(noSecret.output).signatureStatus, "Signature: Not verified");
    assert.equal(JSON.parse(noSecret.output).claimsInfo.exp, new Date(1700003600 * 1000).toISOString());

    const valid = runResult(jwtCommand, token, { direction: "decode", secret: "top-secret" });
    assert.equal(valid.message, "Signature: Valid (HS256)");
    assert.equal(JSON.parse(valid.output).signatureStatus, "Signature: Valid (HS256)");

    const invalid = runResult(jwtCommand, token, { direction: "decode", secret: "wrong-secret" });
    assert.equal(invalid.message, "Signature: Invalid (HS256)");
    assert.equal(JSON.parse(invalid.output).signatureStatus, "Signature: Invalid (HS256)");

    // Re-encoding decoded envelope still works with signatureStatus present
    const reencoded = run(jwtCommand, valid.output, { direction: "encodeHS256", secret: "top-secret" });
    assert.equal(reencoded, token);

    const unsigned = run(jwtCommand, '{"sub":"anon"}', { direction: "encodeUnsigned" });
    const unsignedCheck = runResult(jwtCommand, unsigned, { direction: "decode", secret: "top-secret" });
    assert.match(unsignedCheck.message ?? "", /Signature: Not verified/);
  });
});

describe("jsonYamlCommand", () => {
  it("converts JSON <-> YAML round-trip with indent 2 and 4", () => {
    const obj = { name: "app", nested: { enabled: true, items: [1, 2, 3] } };
    const yaml2 = run(jsonYamlCommand, JSON.stringify(obj), { direction: "jsonToYaml", indent: "2" });
    assert.ok(yaml2.includes("  enabled: true"));
    const yaml4 = run(jsonYamlCommand, JSON.stringify(obj), { direction: "jsonToYaml", indent: "4" });
    assert.ok(yaml4.includes("    enabled: true"));

    const json2 = run(jsonYamlCommand, yaml2, { direction: "yamlToJson", indent: "2" });
    assert.deepEqual(JSON.parse(json2), obj);
    assert.ok(json2.includes('\n  "name": "app"'));

    const json4 = run(jsonYamlCommand, yaml4, { direction: "yamlToJson", indent: "4" });
    assert.ok(json4.includes('\n    "name": "app"'));
  });

  it("handles empty input and throws on invalid JSON/YAML", () => {
    assert.equal(run(jsonYamlCommand, "", { direction: "jsonToYaml" }), "");
    assert.equal(run(jsonYamlCommand, "   ", { direction: "yamlToJson" }), "");
    assert.throws(() => run(jsonYamlCommand, "{bad", { direction: "jsonToYaml" }), /Invalid JSON/i);
    assert.throws(() => run(jsonYamlCommand, "a: [1, 2", { direction: "yamlToJson" }), /Invalid YAML/i);
  });

  it("parses multi-document YAML separated by --- into a JSON array preserving order", () => {
    const multi = "name: first\n---\nname: second\n---\n- 1\n- 2\n";
    const out = run(jsonYamlCommand, multi, { direction: "yamlToJson", indent: "2" });
    assert.deepEqual(JSON.parse(out), [{ name: "first" }, { name: "second" }, [1, 2]]);

    const single = "text: \"foo --- bar\"\n";
    assert.deepEqual(JSON.parse(run(jsonYamlCommand, single, { direction: "yamlToJson" })), {
      text: "foo --- bar",
    });

    const leadingSep = "---\nname: only\n";
    assert.deepEqual(JSON.parse(run(jsonYamlCommand, leadingSep, { direction: "yamlToJson" })), {
      name: "only",
    });
  });
});

describe("jsonEscapeCommand", () => {
  it("escapes, unescapes, and throws on invalid escaped JSON string", () => {
    assert.equal(run(jsonEscapeCommand, 'hello "world"\nline2', { mode: "escape" }), 'hello \\"world\\"\\nline2');
    assert.equal(run(jsonEscapeCommand, 'hello \\"world\\"\\nline2', { mode: "unescape" }), 'hello "world"\nline2');
    assert.throws(() => run(jsonEscapeCommand, 'unclosed "quote', { mode: "unescape" }), /Invalid JSON escaped/i);
  });

  it("linesToJsonStrings preserves CRLF and single trailing newline", () => {
    assert.equal(run(jsonEscapeCommand, "", { mode: "linesToJsonStrings" }), "");
    assert.equal(run(jsonEscapeCommand, "hello\nworld\n", { mode: "linesToJsonStrings" }), '"hello"\n"world"\n');
    assert.equal(
      run(jsonEscapeCommand, "hello\r\nworld\r\n", { mode: "linesToJsonStrings" }),
      '"hello"\r\n"world"\r\n',
    );
    assert.equal(run(jsonEscapeCommand, 'a "b"\n\nc', { mode: "linesToJsonStrings" }), '"a \\"b\\""\n""\n"c"');
  });

  it("jsonStringsToLines decodes each JSON string literal and reports 1-based line on error", () => {
    assert.equal(run(jsonEscapeCommand, "", { mode: "jsonStringsToLines" }), "");
    assert.equal(
      run(jsonEscapeCommand, '"hello"\n"a \\"b\\""\n""\n"line\\n2"\n', { mode: "jsonStringsToLines" }),
      'hello\na "b"\n\nline\n2\n',
    );
    assert.equal(
      run(jsonEscapeCommand, '"hello"\r\n"world"\r\n', { mode: "jsonStringsToLines" }),
      "hello\r\nworld\r\n",
    );
    assert.throws(
      () => run(jsonEscapeCommand, '"ok"\nnot-a-json-string\n"later"', { mode: "jsonStringsToLines" }),
      /Line 2:/,
    );
    assert.throws(
      () => run(jsonEscapeCommand, '"ok"\n123\n"later"', { mode: "jsonStringsToLines" }),
      /Line 2:.*JSON string literal/i,
    );
  });
});

describe("escapeQuotesCommand", () => {
  it("escapes and unescapes all, double, single, and backtick quotes safely", () => {
    const sample = "it's a `test` \"here\"";
    assert.equal(
      run(escapeQuotesCommand, sample, { direction: "escape", quoteType: "all" }),
      "it\\'s a \\`test\\` \\\"here\\\"",
    );
    assert.equal(
      run(escapeQuotesCommand, "it\\'s a \\`test\\` \\\"here\\\"", { direction: "unescape", quoteType: "all" }),
      sample,
    );
    assert.equal(
      run(escapeQuotesCommand, sample, { direction: "escape", quoteType: "double" }),
      "it's a `test` \\\"here\\\"",
    );
    assert.equal(
      run(escapeQuotesCommand, sample, { direction: "escape", quoteType: "single" }),
      "it\\'s a `test` \"here\"",
    );
    assert.equal(
      run(escapeQuotesCommand, sample, { direction: "escape", quoteType: "backtick" }),
      "it's a \\`test\\` \"here\"",
    );
  });

  it("handles already-escaped quotes and preceding literal backslashes", () => {
    assert.equal(run(escapeQuotesCommand, 'say \\"hi\\"', { direction: "escape", quoteType: "double" }), 'say \\"hi\\"');
    assert.equal(
      run(escapeQuotesCommand, 'foo\\\\"bar"', { direction: "escape", quoteType: "double" }),
      'foo\\\\\\"bar\\"',
    );
    assert.equal(
      run(escapeQuotesCommand, 'foo\\\\"bar"', { direction: "unescape", quoteType: "double" }),
      'foo\\\\"bar"',
    );
    assert.equal(
      run(escapeQuotesCommand, 'foo\\\\\\"bar\\"', { direction: "unescape", quoteType: "double" }),
      'foo\\\\"bar"',
    );
  });

  it("escapes and unescapes SQL single quotes", () => {
    assert.equal(run(escapeQuotesCommand, "O'Brien", { direction: "escape", quoteType: "sql" }), "O''Brien");
    assert.equal(run(escapeQuotesCommand, "O''Brien", { direction: "unescape", quoteType: "sql" }), "O'Brien");
    assert.equal(run(escapeQuotesCommand, "a''b", { direction: "escape", quoteType: "sql" }), "a''''b");
    assert.equal(run(escapeQuotesCommand, "a''''b", { direction: "unescape", quoteType: "sql" }), "a''b");
    assert.equal(run(escapeQuotesCommand, 'say "hi"', { direction: "escape", quoteType: "sql" }), 'say "hi"');
  });
});

describe("unicodeEscapesCommand", () => {
  it("encodes and decodes unicode escapes in eachLine and whole modes", () => {
    assert.equal(run(unicodeEscapesCommand, "Hi\nA", { direction: "encode", scope: "eachLine" }), "\\u0048\\u0069\n\\u0041");
    assert.equal(run(unicodeEscapesCommand, "\\u0048\\u0069\n\\u0041", { direction: "decode", scope: "eachLine" }), "Hi\nA");
    assert.equal(run(unicodeEscapesCommand, "A\nB", { direction: "encode", scope: "whole" }), "\\u0041\\u000a\\u0042");
    assert.equal(run(unicodeEscapesCommand, "\\u0041\\u000a\\u0042", { direction: "decode", scope: "whole" }), "A\nB");
  });

  it("supports surrogate and codePoint astralFormat and decodes both forms", () => {
    assert.equal(
      run(unicodeEscapesCommand, "😀", { direction: "encode", scope: "whole", astralFormat: "surrogate" }),
      "\\ud83d\\ude00",
    );
    assert.equal(
      run(unicodeEscapesCommand, "A😀", { direction: "encode", scope: "whole", astralFormat: "codePoint" }),
      "\\u0041\\u{1F600}",
    );
    assert.equal(run(unicodeEscapesCommand, "\\uD83D\\uDE00", { direction: "decode", scope: "whole" }), "😀");
    assert.equal(run(unicodeEscapesCommand, "\\u{1F600}", { direction: "decode", scope: "whole" }), "😀");
    assert.equal(
      run(unicodeEscapesCommand, "\\uD83D\\uDE00 and \\u{1f600}", { direction: "decode", scope: "whole" }),
      "😀 and 😀",
    );
    assert.throws(
      () => run(unicodeEscapesCommand, "\\u{110000}", { direction: "decode", scope: "whole" }),
      /Invalid Unicode code point/i,
    );
    const param = unicodeEscapesCommand.parameters.find((p) => p.name === "astralFormat");
    assert.equal(param?.inline, false);
  });
});

describe("hashTextCommand", () => {
  it("hashes whole text with all 6 algorithms matching node:crypto", () => {
    const algorithms = [
      ["md5", 32],
      ["sha1", 40],
      ["sha224", 56],
      ["sha256", 64],
      ["sha384", 96],
      ["sha512", 128],
    ];
    for (const [alg, expectedLen] of algorithms) {
      const actual = run(hashTextCommand, "hello", { algorithm: alg, mode: "whole" });
      const expected = createHash(alg).update("hello", "utf8").digest("hex");
      assert.equal(actual, expected);
      assert.equal(actual.length, expectedLen);
    }
  });

  it("hashes eachLine preserving CRLF and trailing newline", () => {
    const expected = `${createHash("sha256").update("a", "utf8").digest("hex")}\r\n${createHash("sha256")
      .update("b", "utf8")
      .digest("hex")}\r\n`;
    assert.equal(run(hashTextCommand, "a\r\nb\r\n", { algorithm: "sha256", mode: "eachLine" }), expected);
  });

  it("generates random hashes and validates count via parseCount", () => {
    const out = run(hashTextCommand, "", { algorithm: "sha256", mode: "random", count: "4" });
    const lines = out.split("\n");
    assert.equal(lines.length, 4);
    assert.equal(new Set(lines).size, 4);
    for (const line of lines) {
      assert.match(line, /^[0-9a-f]{64}$/);
    }

    const defaultOut = run(hashTextCommand, "", { algorithm: "md5", mode: "random", count: "" });
    assert.equal(defaultOut.split("\n").length, 5);

    assert.throws(() => run(hashTextCommand, "", { algorithm: "sha256", mode: "random", count: "0" }), /positive integer/i);
    assert.throws(() => run(hashTextCommand, "", { algorithm: "sha256", mode: "random", count: "abc" }), /valid integer/i);
  });

  it("formats digests as hexLower, hexUpper, and base64 with identical decoded bytes", () => {
    const lower = run(hashTextCommand, "hello", { algorithm: "sha256", mode: "whole", outputFormat: "hexLower" });
    const upper = run(hashTextCommand, "hello", { algorithm: "sha256", mode: "whole", outputFormat: "hexUpper" });
    const b64 = run(hashTextCommand, "hello", { algorithm: "sha256", mode: "whole", outputFormat: "base64" });

    assert.equal(upper, lower.toUpperCase());
    assert.deepEqual(Buffer.from(lower, "hex"), Buffer.from(upper, "hex"));
    assert.deepEqual(Buffer.from(lower, "hex"), Buffer.from(b64, "base64"));

    const randB64 = run(hashTextCommand, "", {
      algorithm: "sha256",
      mode: "random",
      count: "3",
      outputFormat: "base64",
    });
    const lines = randB64.split("\n");
    assert.equal(lines.length, 3);
    for (const line of lines) {
      assert.equal(Buffer.from(line, "base64").length, 32);
    }

    const param = hashTextCommand.parameters.find((p) => p.name === "outputFormat");
    assert.equal(param?.inline, false);
  });
});

describe("parseUrlCommand", () => {
  it("exposes keepParams mode and allowedParams with inline: false", () => {
    const param = parseUrlCommand.parameters.find((p) => p.name === "allowedParams");
    assert.equal(param?.inline, false);
    assert.equal(
      run(parseUrlCommand, "https://example.com/?a=1&b=2&a=3", { mode: "keepParams", allowedParams: "a" }),
      "https://example.com/?a=1&a=3",
    );
  });
});
