import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(readFileSync(join(__dirname, "../../package.json"), "utf8")) as {
  commands: { name: string; mode: string }[];
  tools?: { name: string }[];
};

/**
 * Every command loads, and every view command renders its first screen without throwing.
 * (No-view commands do real work when run, so they're only loaded.)
 */
describe("every command opens", () => {
  it.each(pkg.commands.map((c) => [c.name, c.mode]))("%s (%s)", async (name, mode) => {
    const mod = (await import(`../../src/${name}.tsx`).catch(() => import(`../../src/${name}.ts`))) as {
      default: unknown;
    };
    expect(typeof mod.default).toBe("function");
    if (mode !== "view") return;
    const Command = mod.default as FunctionComponent<Record<string, unknown>>;
    expect(() =>
      renderToStaticMarkup(createElement(Command, { arguments: {}, launchContext: undefined })),
    ).not.toThrow();
  });

  it.each((pkg.tools ?? []).map((t) => [t.name]))("AI tool %s loads", async (name) => {
    const mod = (await import(`../../src/tools/${name}.ts`)) as { default: unknown };
    expect(typeof mod.default).toBe("function");
  });
});
