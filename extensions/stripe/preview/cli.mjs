#!/usr/bin/env node
/**
 * Offline preview harness CLI. Renders a command or widget of this extension with mocked Raycast APIs and Stripe
 * fixture data, writes an HTML page and a PNG screenshot to preview/out/.
 *
 *   npm run preview -- command:charges [--item N] [--actions] [--env test|live] [--profile <id>]
 *   npm run preview -- widget:<name>
 *   npm run preview -- all
 *
 * Run with --help for every option.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.resolve(here, "..");
process.chdir(extDir);
process.env.TZ = process.env.PREVIEW_TZ ?? "Europe/Zurich";

// ------------------------------------------------------------------ arguments

const USAGE = `Usage: npm run preview -- <entry...|all> [options]

Entries:   command:<name>  (src/<name>.tsx)    widget:<name>  (src/widgets/<name>.tsx)    all

Options:
  --item N             select the Nth list item / widget item (0-based, default 0)
  --actions            open the action panel of the selected item
  --submenu "A>B"      open an action panel submenu (implies --actions)
  --env test|live      active environment (default live)
  --profile <id>       active profile: default (Acme GmbH), side-project, client-sandbox,
                       audit-readonly (read-only)
  --search "text"      type into the search bar (onSearchTextChange, or built-in filtering)
  --run "Title"        run an action of the selected item before capturing; repeatable; "Submenu>Title" for submenus
  --field id=value     with --run on a form's submit action: submit this value for the field (repeatable;
                       "true"/"false" become booleans)
  --confirm            answer confirmAlert with the primary action (default: cancel)
  --pref key=value     override a preference; repeatable
  --platform macos|windows
                       platform the code sees through process.platform (default macos)
  --push-context root|inherit
                       where pushed views mount: root (outside the command's providers, default) or inherit
  --width N            widget card width (default 360)
  --height N           launcher window height (default 475)
  --full               grow the window to fit all content instead of clipping at 475px
  --out <name>         output file name (without extension)
  --no-png             write HTML only
`;

const args = process.argv.slice(2);
if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
  process.exit(args.length === 0 ? 1 : 0);
}

const entries = [];
const opts = { run: [], preferences: {} };
let outName;
let png = true;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const next = () => {
    const v = args[++i];
    if (v === undefined) throw new Error(`${a} needs a value`);
    return v;
  };
  switch (a) {
    case "--item":
      opts.item = Number(next());
      break;
    case "--actions":
      opts.actions = true;
      break;
    case "--submenu":
      opts.submenu = next();
      opts.actions = true;
      break;
    case "--env":
      opts.env = next();
      if (!["test", "live"].includes(opts.env)) throw new Error("--env must be test or live");
      break;
    case "--profile":
      opts.profile = next();
      break;
    case "--search":
      opts.search = next();
      break;
    case "--run":
      opts.run.push(next());
      break;
    case "--confirm":
      opts.confirm = true;
      break;
    case "--field": {
      const [k, ...v] = next().split("=");
      opts.fields = { ...(opts.fields ?? {}), [k]: v.join("=") };
      break;
    }
    case "--pref": {
      const [k, ...v] = next().split("=");
      opts.preferences[k] = v.join("=");
      break;
    }
    case "--platform":
      opts.platform = next();
      if (!["macos", "windows"].includes(opts.platform)) throw new Error("--platform must be macos or windows");
      break;
    case "--push-context":
      opts.pushContext = next();
      break;
    case "--width":
      opts.width = Number(next());
      break;
    case "--height":
      opts.height = Number(next());
      break;
    case "--full":
      opts.full = true;
      break;
    case "--out":
      outName = next();
      break;
    case "--no-png":
      png = false;
      break;
    default:
      if (a.startsWith("--")) throw new Error(`Unknown option ${a}\n\n${USAGE}`);
      entries.push(a);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "package.json"), "utf8"));
const expanded = entries.flatMap((entry) =>
  entry === "all"
    ? [
        ...(manifest.commands ?? []).filter((c) => c.mode === "view").map((c) => `command:${c.name}`),
        ...(manifest.widgets ?? []).map((w) => `widget:${w.name}`),
      ]
    : [entry],
);
if (outName && expanded.length > 1) throw new Error("--out only works with a single entry");

const fileNameFor = (entry) => {
  if (outName) return outName;
  const suffix = [
    opts.env ? opts.env : "",
    opts.profile ? opts.profile : "",
    opts.platform === "windows" ? "windows" : "",
    opts.item ? `item${opts.item}` : "",
    opts.search !== undefined ? "search" : "",
    opts.run.length ? "run" : "",
    opts.submenu ? "submenu" : opts.actions ? "actions" : "",
  ]
    .filter(Boolean)
    .join("-");
  const base = entry.includes("/")
    ? `${entry.split(":")[0]}-${path.basename(entry).replace(/\.tsx?$/, "")}`
    : entry.replace(":", "-");
  return `${base}${opts.preferences.template ? `-${opts.preferences.template}` : ""}${suffix ? `--${suffix}` : ""}`;
};

// ------------------------------------------------------------------ DOM

const { JSDOM } = await import("jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const win = dom.window;
for (const key of [
  "window",
  "document",
  "HTMLElement",
  "Element",
  "Node",
  "Text",
  "DocumentFragment",
  "SVGElement",
  "HTMLIFrameElement",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "Event",
  "CustomEvent",
  "KeyboardEvent",
  "MouseEvent",
]) {
  Object.defineProperty(globalThis, key, {
    value: key === "window" ? win : win[key],
    configurable: true,
    writable: true,
  });
}
Object.defineProperty(globalThis, "navigator", { value: win.navigator, configurable: true, writable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ------------------------------------------------------------------ Vite module loader

const { createServer } = await import("vite");
const mock = (f) => path.join(here, "mocks", f);
const stripeClientFile = path.join(extDir, "src/lib/stripe-client.ts");
const server = await createServer({
  configFile: false,
  root: extDir,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: {
    alias: [
      { find: /^@raycast\/api$/, replacement: mock("raycast-api.tsx") },
      { find: /^@raycast\/utils$/, replacement: mock("raycast-utils.tsx") },
      { find: /^@src\/lib\/stripe-client$/, replacement: mock("stripe-client.ts") },
      { find: /^@src\//, replacement: `${path.join(extDir, "src")}/` },
    ],
  },
  plugins: [
    {
      // Catch relative imports of the real client too, so nothing can reach the network.
      name: "preview-stripe-client",
      enforce: "pre",
      async resolveId(source, importer, options) {
        if (!importer || !/stripe-client/.test(source)) return null;
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
        if (resolved && path.normalize(resolved.id.split("?")[0]) === stripeClientFile) return mock("stripe-client.ts");
        return null;
      },
    },
  ],
});

const invalidateAll = () => {
  const graphs = [server.moduleGraph, server.environments?.ssr?.moduleGraph].filter(Boolean);
  for (const g of graphs) g.invalidateAll?.();
};

// ------------------------------------------------------------------ render + screenshot

const outDir = path.join(here, "out");
fs.mkdirSync(outDir, { recursive: true });

let browser;
const results = [];
for (const entry of expanded) {
  invalidateAll();
  const name = fileNameFor(entry);
  const htmlPath = path.join(outDir, `${name}.html`);
  const pngPath = path.join(outDir, `${name}.png`);
  try {
    const { renderEntry } = await server.ssrLoadModule("/preview/runtime/render.tsx");
    const { html, errors, logs } = await renderEntry({ ...opts, entry });
    fs.writeFileSync(htmlPath, html);
    if (png) {
      if (!browser) {
        // Playwright is preinstalled globally (resolved through NODE_PATH), which only CommonJS require honours.
        const { chromium } = createRequire(import.meta.url)("playwright");
        browser = await chromium.launch();
      }
      const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 });
      await page.goto(`file://${htmlPath}`);
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.locator(".stage").screenshot({ path: pngPath });
      await page.close();
    }
    results.push({ entry, ok: errors.length === 0, htmlPath, pngPath: png ? pngPath : undefined, errors, logs });
  } catch (error) {
    results.push({ entry, ok: false, errors: [error?.stack ?? String(error)], logs: [] });
  }
}
await browser?.close();
await server.close();

for (const r of results) {
  console.log(
    `${r.ok ? "✓" : "✗"} ${r.entry}${r.pngPath ? `  →  ${path.relative(extDir, r.pngPath)}` : r.htmlPath ? `  →  ${path.relative(extDir, r.htmlPath)}` : ""}`,
  );
  for (const err of r.errors) console.log(`    error: ${err.split("\n").slice(0, 6).join("\n           ")}`);
  for (const log of r.logs.filter((l) => !/^warn: .*act\(/.test(l)).slice(0, 5))
    console.log(`    ${log.split("\n")[0].slice(0, 220)}`);
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
