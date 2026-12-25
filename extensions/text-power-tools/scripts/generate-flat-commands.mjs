import { build } from "esbuild";
import fs from "fs";
import path from "path";
import { createRequire } from "module";

const root = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(root, "src");
const registryDir = path.join(srcDir, "lib", "registry");
const pkgPath = path.join(root, "package.json");

const GROUPED_COMMAND_NAMES = new Set([
  "index",
  "filter-lines",
  "change-case",
  "sort-lines",
  "encode-decode",
  "generate-fake-data",
  "insert-data",
  "remove-clean",
  "text-slots",
]);

function toKebabName(commandId) {
  const shortId = commandId.replace(/^textPowerTools\./, "");
  const kebab = shortId
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `cmd-${kebab}`;
}

function toRaycastArguments(parameters) {
  if (!parameters || parameters.length === 0 || parameters.length > 3) {
    return undefined;
  }

  return parameters.map((p) => {
    const basePlaceholder = p.placeholder ?? (p.defaultValue ? `${p.label} (${p.defaultValue})` : p.label);
    const hasDefault = p.defaultValue !== undefined && p.defaultValue !== "";
    const required = Boolean(p.requireInlineSelection) || (Boolean(p.required) && !hasDefault);

    if (p.type === "select" && p.options && p.options.length > 0) {
      return {
        name: p.name,
        type: "dropdown",
        placeholder: p.label,
        required,
        data: p.options.map((opt) => ({ title: opt.title, value: opt.value })),
      };
    }

    return {
      name: p.name,
      type: "text",
      placeholder: basePlaceholder,
      required,
    };
  });
}

async function bundleAndLoad(filePath) {
  const result = await build({
    entryPoints: [filePath],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    outfile: "out.cjs",
  });
  const code = result.outputFiles[0].text;
  const require = createRequire(import.meta.url);
  const mod = { exports: {} };
  const fn = new Function("require", "module", "exports", code);
  fn(require, mod, mod.exports);
  return mod.exports;
}

async function loadRegistryEntries() {
  const entries = [];
  const files = fs
    .readdirSync(registryDir)
    .filter((f) => f.endsWith(".ts"))
    .sort();

  for (const file of files) {
    const moduleName = file.replace(/\.ts$/, "");
    const modExports = await bundleAndLoad(path.join(registryDir, file));
    for (const [exportName, value] of Object.entries(modExports)) {
      if (
        exportName.endsWith("Command") &&
        value &&
        typeof value === "object" &&
        typeof value.id === "string" &&
        typeof value.execute === "function"
      ) {
        entries.push({
          command: value,
          exportName,
          importPath: `./lib/registry/${moduleName}`,
        });
      }
    }
  }

  // Keep ordering identical to src/lib/commands.ts
  const commandsMod = await bundleAndLoad(path.join(srcDir, "lib", "commands.ts"));
  const orderedIds = commandsMod.ALL_COMMANDS.map((c) => c.id);
  const byId = new Map(entries.map((e) => [e.command.id, e]));
  const ordered = orderedIds.map((id) => {
    const found = byId.get(id);
    if (!found) {
      throw new Error(`Missing named export ending with "Command" for ${id}`);
    }
    return found;
  });

  const typesMod = await bundleAndLoad(path.join(srcDir, "lib", "types.ts"));
  const iconsMod = await bundleAndLoad(path.join(srcDir, "lib", "icons.ts"));
  return {
    entries: ordered,
    categoryLabels: typesMod.CATEGORY_LABELS,
    commandIcons: iconsMod.COMMAND_ICONS,
    groupedIcons: iconsMod.GROUPED_COMMAND_ICONS,
  };
}

async function main() {
  const { entries, categoryLabels, commandIcons, groupedIcons } = await loadRegistryEntries();
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));

  // Remove previously generated src/cmd-*.tsx files
  for (const file of fs.readdirSync(srcDir)) {
    if (file.startsWith("cmd-") && file.endsWith(".tsx")) {
      fs.unlinkSync(path.join(srcDir, file));
    }
  }

  const usedNames = new Set();
  const flatEntries = [];
  let inlineCount = 0;

  for (const { command: cmd, exportName, importPath } of entries) {
    let name = toKebabName(cmd.id);
    if (usedNames.has(name)) {
      let i = 2;
      while (usedNames.has(`${name}-${i}`)) {
        i++;
      }
      name = `${name}-${i}`;
    }
    usedNames.add(name);

    const raycastArgs = toRaycastArguments(cmd.parameters);
    if (raycastArgs) {
      inlineCount++;
    }

    const filePath = path.join(srcDir, `${name}.tsx`);
    const isNoView = !raycastArgs;
    const content = raycastArgs
      ? `import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { ${exportName} } from "${importPath}";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={${exportName}} inlineArguments={props.arguments} />;
}
`
      : `import { runNoViewCommand } from "./components/executor";
import { ${exportName} } from "${importPath}";

export default async function Command() {
  await runNoViewCommand(${exportName});
}
`;
    fs.writeFileSync(filePath, content);

    const entry = {
      name,
      title: cmd.title,
      subtitle: categoryLabels[cmd.category] ?? cmd.category,
      description: `${cmd.title} (${cmd.id})`,
      mode: isNoView ? "no-view" : "view",
    };
    if (commandIcons[cmd.id]) {
      entry.icon = commandIcons[cmd.id];
    }
    if (raycastArgs) {
      entry.arguments = raycastArgs;
    }
    if (cmd.keywords && cmd.keywords.length > 0) {
      entry.keywords = cmd.keywords;
    }
    flatEntries.push(entry);
  }

  const groupedEntries = pkg.commands
    .filter((c) => GROUPED_COMMAND_NAMES.has(c.name))
    .map((c) => (groupedIcons[c.name] ? { ...c, icon: groupedIcons[c.name] } : c));
  pkg.commands = [...groupedEntries, ...flatEntries];
  pkg.scripts["generate:flat"] = "node scripts/generate-flat-commands.mjs";

  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log(
    `Generated ${flatEntries.length} flat command files (${inlineCount} with inline Raycast arguments) and updated package.json (${pkg.commands.length} total commands).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
