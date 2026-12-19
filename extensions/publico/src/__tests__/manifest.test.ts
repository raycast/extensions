import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LATEST_FEED, POPULAR_FEED } from "../widgetFeeds";

// Guards between the section registry and the manifest. Vitest runs from the
// project root, and `__dirname` is unreliable under its ESM transform, so
// resolve from cwd.
const ROOT = process.cwd();

interface RegistrySection {
  slug: string;
  title: string;
  keywords?: string[];
}

interface ManifestCommand {
  name: string;
  keywords?: string[];
}

interface ManifestPreference {
  name: string;
  title: string;
  type: string;
  required: boolean;
  default: string;
  data: Array<{ title: string; value: string }>;
}

interface ManifestWidget {
  name: string;
  title: string;
  interval?: string;
  preferences?: ManifestPreference[];
}

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  commands: ManifestCommand[];
  widgets?: ManifestWidget[];
};
const sections = JSON.parse(
  readFileSync(join(ROOT, "src", "sections.json"), "utf8"),
) as RegistrySection[];

describe("section commands match the registry", () => {
  it("gives each section command exactly the registry's keywords", () => {
    // generate-sections.mjs rewrites every section command from the
    // registry, so a keyword that lives only in package.json is deleted on
    // the next run. Keeping the two equal makes that run a no-op.
    const drifted = sections
      .filter((section) => {
        const command = pkg.commands.find(
          (c) => c.name === `section-${section.slug}`,
        );
        return (
          JSON.stringify(command?.keywords ?? []) !==
          JSON.stringify(section.keywords ?? [])
        );
      })
      .map((section) => section.slug);
    expect(drifted).toEqual([]);
  });
});

describe("headlines widget", () => {
  const widget = pkg.widgets?.find((w) => w.name === "headlines");

  it("is declared with the spec's values", () => {
    expect(widget).toMatchObject({ title: "Público", interval: "15m" });
    expect(widget?.preferences).toHaveLength(1);
    expect(widget?.preferences?.[0]).toMatchObject({
      name: "feed",
      title: "Feed",
      type: "dropdown",
      required: false,
      default: LATEST_FEED,
    });
  });

  it("offers Latest, Popular, then every registry section in order", () => {
    // generate-sections.mjs writes this list; the registry is the source.
    expect(widget?.preferences?.[0].data).toEqual([
      { title: "Latest", value: LATEST_FEED },
      { title: "Popular", value: POPULAR_FEED },
      ...sections.map((s) => ({ title: s.title, value: s.slug })),
    ]);
  });

  it("never lets a section slug collide with a reserved feed value", () => {
    const slugs = sections.map((s) => s.slug);
    expect(slugs).not.toContain(LATEST_FEED);
    expect(slugs).not.toContain(POPULAR_FEED);
  });

  it("has a source file for every declared widget", () => {
    const missing = (pkg.widgets ?? [])
      .map((w) => `src/widgets/${w.name}.tsx`)
      .filter((path) => !existsSync(join(ROOT, path)));
    expect(missing).toEqual([]);
  });
});

describe("topic widget", () => {
  it("asks for a topic before it shows anything", () => {
    // `required` is what makes Raycast show its own setup message.
    const widget = pkg.widgets?.find((w) => w.name === "topic");
    expect(widget).toMatchObject({ title: "Público Topic", interval: "15m" });
    expect(widget?.preferences).toHaveLength(1);
    expect(widget?.preferences?.[0]).toMatchObject({
      name: "topic",
      title: "Topic",
      type: "textfield",
      required: true,
      placeholder: "Cinema",
    });
    expect(widget?.preferences?.[0].default).toBeUndefined();
  });
});
