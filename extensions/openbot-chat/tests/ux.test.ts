import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

describe("command arguments", () => {
  it("splits quick message and chat", async () => {
    const manifest = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8")) as {
      commands: Array<{
        name: string;
        description: string;
        mode: string;
        arguments?: Array<{ name: string; placeholder: string; type: string; required: boolean }>;
      }>;
    };
    const quick = manifest.commands.find((command) => command.name === "quick-message");
    const chat = manifest.commands.find((command) => command.name === "chat");
    assert.ok(quick);
    assert.ok(chat);

    assert.equal(quick.mode, "no-view");
    assert.equal(quick.description, "Sends a message directly to your main OpenBot agent from the Raycast search bar.");
    assert.deepEqual(quick.arguments, [{ name: "message", placeholder: "Message", type: "text", required: true }]);

    assert.equal(chat.mode, "view");
    assert.deepEqual(chat.arguments, [
      { name: "message", placeholder: "Message", type: "text", required: false },
      { name: "agent", placeholder: "Agent (optional)", type: "text", required: false },
    ]);
  });

  it("sends quick message only to the default or first agent", async () => {
    const source = await readFile(path.join(SRC, "quick-message.ts"), "utf8");
    const flow = await readFile(path.join(SRC, "lib", "quick-message-flow.ts"), "utf8");
    assert.doesNotMatch(source, /arguments\.agent|argumentAgent/);
    assert.match(source, /defaultAgent: preferences\.defaultAgent/);
    assert.match(flow, /preference: input\.defaultAgent/);
    assert.doesNotMatch(flow, /argumentAgent|argument:/);
  });

  it("filters chat on the agent argument and Enter sends a drafted message", async () => {
    const chat = await readFile(path.join(SRC, "chat.tsx"), "utf8");
    assert.match(chat, /const draft = \(props\.arguments\.message \?\? ""\)\.trim\(\)/);
    assert.match(chat, /useState\(props\.arguments\.agent \?\? ""\)/);
    assert.match(chat, /searchText=\{searchText\}/);
    assert.match(chat, /onSearchTextChange=\{setSearchText\}/);
    assert.match(chat, /filtering=\{true\}/);
    assert.match(chat, /chatSectionSubtitle/);
    assert.doesNotMatch(chat, /openedDraft|selectAgent/);

    assert.match(chat, /sendAndPresent/);
    assert.match(chat, /title="Edit Message Before Sending"/);
    assert.match(chat, /modifiers: \["cmd", "shift"\], key: "return"/);
    const directSend = chat.indexOf("void sendAndPresent");
    const editForm = chat.indexOf("Edit Message Before Sending");
    const composeOnly = chat.indexOf('title="Send Message"');
    assert.ok(directSend > composeOnly);
    assert.ok(editForm > directSend);
    assert.doesNotMatch(chat.slice(0, editForm), /draft=\{trimmedDraft\}/);
  });
});
