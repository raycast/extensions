import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { DEFAULT_AGENT_ORDER } from "./order.ts";
import { isAgentActive, providerIcon } from "./provider-icon.ts";

/** A logo's vector artwork: the asset itself, or for a rendered PNG its source in design/logos. */
function artwork(source: string): string {
  const path = source.endsWith(".png")
    ? `../../design/logos/${source.replace(/\.png$/, ".svg")}`
    : `../../assets/${source}`;
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

test("color follows each account's usage, including a fully spent quota", () => {
  assert.equal(isAgentActive({ usage: { remaining: 0 }, error: null }), true);
  assert.equal(isAgentActive({ usage: null, error: null }), false);
  assert.equal(isAgentActive({ usage: null, error: { type: "not_configured" } }), false);
  assert.equal(isAgentActive({ usage: {}, error: { type: "unauthorized" } }), false);
  assert.equal(isAgentActive({ usage: {}, error: null, credentialStatus: "unverified" }), false);
});

test("active accounts use untinted artwork and inactive accounts use muted silhouettes", () => {
  for (const appearance of ["light", "dark"] as const) {
    const sources = new Set<string>();
    for (const id of DEFAULT_AGENT_ORDER) {
      const active = providerIcon(id, true, appearance);
      const inactive = providerIcon(id, false, appearance);
      assert.equal(active.tintColor, undefined);
      sources.add(active.source);
      assert.match(artwork(active.source), /<svg\b/);
      // macOS menus can't draw SVG gradients or <use>: those logos must ship as rendered PNGs.
      if (active.source.endsWith(".svg")) assert.doesNotMatch(artwork(active.source), /url\(#|<use\b/);
      const silhouette = readFileSync(new URL(`../../assets/${inactive.source}`, import.meta.url), "utf8");
      assert.equal(inactive.tintColor, appearance === "dark" ? "#898C99" : "#7C7F8B");
      assert.doesNotMatch(silhouette, /<linearGradient/);
    }
    assert.equal(sources.size, DEFAULT_AGENT_ORDER.length);
  }
});

test("list icons keep brand gradients and theme-specific logos switch with appearance", () => {
  for (const id of ["codex", "antigravity", "muse"] as const) {
    const { source } = providerIcon(id, true, "dark");
    assert.match(source, /\.png$/);
    assert.match(artwork(source), /<linearGradient/);
  }
  for (const id of ["copilot", "ollama", "opencode-go", "openrouter"] as const) {
    assert.notEqual(providerIcon(id, true, "light").source, providerIcon(id, true, "dark").source);
  }
});

test("Copilot uses a transparent monochrome mark in both themes and tints it only when inactive", () => {
  for (const appearance of ["dark", "light"] as const) {
    const active = providerIcon("copilot", true, appearance);
    const inactive = providerIcon("copilot", false, appearance);
    assert.equal(active.source, inactive.source);
    const svg = readFileSync(new URL(`../../assets/${active.source}`, import.meta.url), "utf8");
    assert.doesNotMatch(svg, /<(?:rect|image|linearGradient)\b/);
    assert.ok(svg.includes(appearance === "dark" ? 'fill="#fff"' : 'fill="#000"'));
  }
});

test("Codex and Antigravity use the same unboxed vector outlines in both states", () => {
  for (const id of ["codex", "antigravity"] as const) {
    const active = artwork(providerIcon(id, true, "dark").source);
    const muted = artwork(providerIcon(id, false, "dark").source);
    for (const svg of [active, muted]) {
      assert.doesNotMatch(svg, /<(?:mask|filter|rect|image)\b/);
      assert.equal(svg.match(/<path\b/g)?.length, 1);
    }
    assert.equal(active.match(/ d="([^"]+)"/)?.[1], muted.match(/ d="([^"]+)"/)?.[1]);
  }
});
