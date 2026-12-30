/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "src");
const REGISTRY_DIR = path.join(SRC_DIR, "lib", "registry");
const ASSETS_DIR = path.join(ROOT, "assets");
const PACKAGE_JSON_PATH = path.join(ROOT, "package.json");

require(path.join(ROOT, "tests", "ts-hook.cjs"));

const { ALL_COMMANDS } = require(path.join(SRC_DIR, "lib", "commands.ts"));
const { COMMAND_ICONS } = require(path.join(SRC_DIR, "lib", "icons.ts"));
const { BROWSER_SPECS, CATEGORY_LABELS } = require(path.join(SRC_DIR, "lib", "types.ts"));

function toPascalCase(kebab) {
  return kebab
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function isCommandDefinition(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.id === "string" &&
    value.id.startsWith("textPowerTools.") &&
    typeof value.kind === "string"
  );
}

function collectRegistryExports() {
  const map = new Map();
  const entries = fs.readdirSync(REGISTRY_DIR, { withFileTypes: true });

  // Scan leaf modules inside subdirectories first so cmd-*.tsx always imports the smallest leaf module.
  const subdirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  for (const subdir of subdirs) {
    const subPath = path.join(REGISTRY_DIR, subdir);
    const files = fs
      .readdirSync(subPath)
      .filter((f) => f.endsWith(".ts"))
      .sort();
    for (const file of files) {
      const baseName = file.slice(0, -3);
      const mod = require(path.join(subPath, file));
      for (const [exportName, value] of Object.entries(mod)) {
        if (isCommandDefinition(value) && !map.has(value.id)) {
          map.set(value.id, { registryImportPath: `${subdir}/${baseName}`, exportName });
        }
      }
    }
  }

  // Fallback to top-level single-command registry files (e.g. jsonYaml, prettify).
  const topFiles = entries
    .filter((e) => e.isFile() && e.name.endsWith(".ts"))
    .map((e) => e.name)
    .sort();
  for (const file of topFiles) {
    const baseName = file.slice(0, -3);
    const mod = require(path.join(REGISTRY_DIR, file));
    for (const [exportName, value] of Object.entries(mod)) {
      if (isCommandDefinition(value) && !map.has(value.id)) {
        map.set(value.id, { registryImportPath: baseName, exportName });
      }
    }
  }
  return map;
}

function collectCategoryRegistryArrays() {
  const topFiles = fs
    .readdirSync(REGISTRY_DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(".ts"))
    .map((e) => e.name)
    .sort();

  const arrayEntries = [];
  for (const file of topFiles) {
    const baseName = file.slice(0, -3);
    const mod = require(path.join(REGISTRY_DIR, file));
    for (const [exportName, value] of Object.entries(mod)) {
      if (Array.isArray(value) && value.length > 0 && value.every(isCommandDefinition)) {
        const orderIdx = ALL_COMMANDS.findIndex((cmd) => cmd.id === value[0].id);
        const categories = [...new Set(value.map((cmd) => cmd.category))];
        arrayEntries.push({
          registryBaseName: baseName,
          exportName,
          commands: value,
          categories,
          orderIdx: orderIdx === -1 ? Number.MAX_SAFE_INTEGER : orderIdx,
        });
      }
    }
  }

  arrayEntries.sort((a, b) => a.orderIdx - b.orderIdx);
  return arrayEntries;
}

function buildInlineArguments(def) {
  const forceOptional = def.customView === "optionList" || def.customView === "textSlots";
  const params = (def.parameters ?? []).filter((p) => p.inline !== false).slice(0, 3);
  return params.map((p) => {
    const required = forceOptional ? false : Boolean(p.required || p.requireInlineSelection);
    if (p.type === "select") {
      return {
        name: p.name,
        type: "dropdown",
        placeholder: p.placeholder?.trim() || p.label,
        required,
        data: (p.options ?? []).map((opt) => ({
          title: opt.title,
          value: opt.value,
        })),
      };
    }
    return {
      name: p.name,
      type: "text",
      placeholder: p.placeholder?.trim() || p.defaultValue?.trim() || p.label,
      required,
    };
  });
}

function buildCustomViewConfig(usedViews) {
  const imports = [];
  const entries = [];

  if (usedViews.has("optionList")) {
    imports.push('import { OptionListView } from "./components/OptionListView";');
    entries.push("  renderOptionList: (props) => <OptionListView {...props} />,");
  }
  if (usedViews.has("convertCase")) {
    imports.push('import { ConvertCaseView } from "./components/ConvertCaseView";');
    entries.push("  renderConvertCase: (props) => <ConvertCaseView {...props} />,");
  }
  if (usedViews.has("regexTester")) {
    imports.push('import { RegexTesterView } from "./components/RegexTesterView";');
    entries.push("  renderRegexTester: (props) => <RegexTesterView {...props} />,");
  }
  if (usedViews.has("textSlots")) {
    imports.push('import { TextSlotsView } from "./components/TextSlotsView";');
    entries.push("  renderTextSlots: (props) => <TextSlotsView {...props} />,");
  }

  return { imports, entries };
}

function renderIndexWrapper() {
  const { imports, entries } = buildCustomViewConfig(
    new Set(["optionList", "convertCase", "regexTester", "textSlots"]),
  );
  return `import { LaunchProps } from "@raycast/api";
import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
${imports.join("\n")}
import { COMMAND_SECTIONS } from "./lib/commands";
import { PipelineStep } from "./lib/pipelines";

interface IndexLaunchContext {
  initialInput?: string;
  chainSteps?: PipelineStep[];
  initialChainInput?: string;
}

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
${entries.join("\n")}
};

export default function Command(props: LaunchProps<{ launchContext?: IndexLaunchContext }>) {
  return (
    <CommandBrowser
      commands={COMMAND_SECTIONS}
      isAllCommandsView
      initialInput={props.launchContext?.initialInput}
      initialChainSteps={props.launchContext?.chainSteps}
      initialChainInput={props.launchContext?.initialChainInput}
      customViews={CUSTOM_VIEWS}
    />
  );
}
`;
}

function renderBrowserWrapper(browserName, categories, categoryRegistries) {
  if (browserName === "text-slots") {
    return `import { TextSlotsView } from "./components/TextSlotsView";

export default function Command() {
  return <TextSlotsView />;
}
`;
  }

  const allowed = new Set(categories);
  const matchingRegs = categoryRegistries.filter((entry) => entry.categories.some((c) => allowed.has(c)));
  if (matchingRegs.length === 0) {
    throw new Error(`No registry arrays found for browser ${browserName} (${categories.join(", ")})`);
  }

  const matchingCommands = matchingRegs.flatMap((entry) => entry.commands.filter((cmd) => allowed.has(cmd.category)));
  const usedViews = new Set(matchingCommands.map((cmd) => cmd.customView).filter(Boolean));
  const { imports: viewImports, entries: viewEntries } = buildCustomViewConfig(usedViews);

  const hasCustomViews = viewEntries.length > 0;
  const browserImport = hasCustomViews
    ? 'import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";'
    : 'import { CommandBrowser } from "./components/CommandBrowser";';

  const regImports = matchingRegs.map(
    (entry) => `import { ${entry.exportName} } from "./lib/registry/${entry.registryBaseName}";`,
  );

  const commandsConst = matchingRegs.length === 1 ? matchingRegs[0].exportName : `COMMANDS`;

  const commandsDecl =
    matchingRegs.length === 1
      ? ""
      : `\nconst COMMANDS = [${matchingRegs
          .map((e) => {
            const hasExtraCategory = e.categories.some((c) => !allowed.has(c));
            if (!hasExtraCategory) {
              return `...${e.exportName}`;
            }
            const cond =
              categories.length === 1
                ? `c.category === ${JSON.stringify(categories[0])}`
                : `[${categories.map((c) => JSON.stringify(c)).join(", ")}].includes(c.category)`;
            return `...${e.exportName}.filter((c) => ${cond})`;
          })
          .join(", ")}];\n`;

  const commandSectionsDecl = `\nconst COMMAND_SECTIONS = [\n${categories
    .map(
      (category) =>
        `  {\n    key: ${JSON.stringify(category)},\n    title: ${JSON.stringify(CATEGORY_LABELS[category] ?? category)},\n    commands: ${commandsConst}.filter((c) => c.category === ${JSON.stringify(category)}),\n  },`,
    )
    .join("\n")}\n];\n`;

  const customViewsDecl = hasCustomViews
    ? `\nconst CUSTOM_VIEWS: CommandBrowserCustomViews = {\n${viewEntries.join("\n")}\n};\n`
    : "";

  const jsx = hasCustomViews
    ? `<CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />`
    : `<CommandBrowser commands={COMMAND_SECTIONS} />`;

  return `${[browserImport, ...viewImports, ...regImports].join("\n")}
${commandsDecl}${commandSectionsDecl}${customViewsDecl}
export default function Command() {
  return ${jsx};
}
`;
}

function renderNoViewWrapper(registryImportPath, exportName) {
  return `import { runNoViewCommand } from "./components/executor";
import { ${exportName} } from "./lib/registry/${registryImportPath}";

export default async function Command() {
  await runNoViewCommand(${exportName});
}
`;
}

function renderConvertCaseWrapper(registryImportPath, exportName) {
  return `import { ConvertCaseView } from "./components/ConvertCaseView";
import { ${exportName} } from "./lib/registry/${registryImportPath}";

export default function Command() {
  return <ConvertCaseView command={${exportName}} />;
}
`;
}

function renderRegexTesterWrapper(registryImportPath, exportName) {
  return `import { RegexTesterView } from "./components/RegexTesterView";
import { ${exportName} } from "./lib/registry/${registryImportPath}";

export default function Command() {
  return <RegexTesterView command={${exportName}} />;
}
`;
}

function renderTextSlotsDirectWrapper(registryImportPath, exportName, cliName, hasInlineArgs) {
  if (!hasInlineArgs) {
    return `import { TextSlotsDirectCommand } from "./components/TextSlotsView";
import { ${exportName} } from "./lib/registry/${registryImportPath}";

export default function Command() {
  return <TextSlotsDirectCommand command={${exportName}} />;
}
`;
  }
  const typeName = toPascalCase(cliName);
  return `import { LaunchProps } from "@raycast/api";
import { TextSlotsDirectCommand } from "./components/TextSlotsView";
import { ${exportName} } from "./lib/registry/${registryImportPath}";

export default function Command(props: LaunchProps<{ arguments: Arguments.${typeName} }>) {
  return <TextSlotsDirectCommand command={${exportName}} inlineArguments={props.arguments} />;
}
`;
}

function renderViewWrapper(registryImportPath, exportName, cliName, hasInlineArgs, useOptionList) {
  const componentName = useOptionList ? "DirectOptionListCommand" : "DirectCommand";
  if (!hasInlineArgs) {
    return `import { ${componentName} } from "./components/${componentName}";
import { ${exportName} } from "./lib/registry/${registryImportPath}";

export default function Command() {
  return <${componentName} command={${exportName}} />;
}
`;
  }
  const typeName = toPascalCase(cliName);
  return `import { LaunchProps } from "@raycast/api";
import { ${componentName} } from "./components/${componentName}";
import { ${exportName} } from "./lib/registry/${registryImportPath}";

export default function Command(props: LaunchProps<{ arguments: Arguments.${typeName} }>) {
  return <${componentName} command={${exportName}} inlineArguments={props.arguments} />;
}
`;
}

function assertIconPairExists(relIcon, context) {
  const lightPath = path.join(ASSETS_DIR, relIcon);
  if (!fs.existsSync(lightPath)) {
    throw new Error(`Missing icon asset for ${context}: assets/${relIcon}`);
  }
  const darkRelIcon = relIcon.replace(/\.png$/, "@dark.png");
  const darkPath = path.join(ASSETS_DIR, darkRelIcon);
  if (!fs.existsSync(darkPath)) {
    throw new Error(`Missing dark icon asset for ${context}: assets/${darkRelIcon}`);
  }
}

function main() {
  const exportMap = collectRegistryExports();
  const categoryRegistries = collectCategoryRegistryArrays();
  const seenCliNames = new Set();
  const keepRootFiles = new Set(["index.tsx", "pipelines.tsx", "recent-outputs.tsx"]);
  const manifestCommands = [];

  manifestCommands.push({
    name: "index",
    title: "Text Power Tools",
    subtitle: `All ${ALL_COMMANDS.length} Commands`,
    description: `Browse, search, preview, chain, and run all ${ALL_COMMANDS.length} text manipulation commands on selected text or clipboard.`,
    mode: "view",
  });

  const pipelinesIcon = "icons/pipelines.png";
  assertIconPairExists(pipelinesIcon, "pipelines");
  manifestCommands.push({
    name: "pipelines",
    title: "Pipelines & Chains",
    subtitle: "Text Power Tools",
    description: "Build, save, preview, and run multi-step text transformation pipelines.",
    mode: "view",
    icon: pipelinesIcon,
  });

  const recentOutputsIcon = "icons/recent-outputs.png";
  assertIconPairExists(recentOutputsIcon, "recent-outputs");
  manifestCommands.push({
    name: "recent-outputs",
    title: "Recent Outputs",
    subtitle: "Text Power Tools",
    description: "Browse, copy, paste, diff, restore, and chain your recent transform and pipeline outputs.",
    mode: "view",
    icon: recentOutputsIcon,
    keywords: ["history", "recent", "outputs", "undo", "clipboard", "restore"],
  });

  fs.writeFileSync(path.join(SRC_DIR, "index.tsx"), renderIndexWrapper(), "utf8");

  for (const browser of BROWSER_SPECS) {
    assertIconPairExists(browser.icon, `browser ${browser.name}`);
    manifestCommands.push({
      name: browser.name,
      title: browser.title,
      subtitle: browser.subtitle,
      description: browser.description,
      mode: "view",
      icon: browser.icon,
    });
    const fileName = `${browser.name}.tsx`;
    keepRootFiles.add(fileName);
    fs.writeFileSync(
      path.join(SRC_DIR, fileName),
      renderBrowserWrapper(browser.name, browser.categories, categoryRegistries),
      "utf8",
    );
  }

  for (const def of ALL_COMMANDS) {
    const exportInfo = exportMap.get(def.id);
    if (!exportInfo) {
      throw new Error(`Command ${def.id} has no direct named export in src/lib/registry/`);
    }

    if (typeof def.cliName !== "string" || !def.cliName.startsWith("cmd-")) {
      throw new Error(
        `Command ${def.id} is missing a valid cliName starting with "cmd-" (got: ${String(def.cliName)})`,
      );
    }
    if (seenCliNames.has(def.cliName)) {
      throw new Error(`Duplicate cliName "${def.cliName}" on command ${def.id}`);
    }
    seenCliNames.add(def.cliName);

    const icon = COMMAND_ICONS[def.id];
    if (!icon || typeof icon !== "string") {
      throw new Error(`Command ${def.id} is missing an entry in COMMAND_ICONS`);
    }
    assertIconPairExists(icon, def.id);

    const params = def.parameters ?? [];
    const isNoView = def.instant || (params.length === 0 && !def.customView);
    const inlineArgs = isNoView ? [] : buildInlineArguments(def);
    const entry = {
      name: def.cliName,
      title: def.title,
      subtitle: CATEGORY_LABELS[def.category],
      description: `${def.title} (${def.id})`,
      mode: isNoView ? "no-view" : "view",
      icon,
    };

    if (!isNoView && inlineArgs.length > 0) {
      entry.arguments = inlineArgs;
    }

    if (Array.isArray(def.keywords) && def.keywords.length > 0) {
      if (def.keywords.length > 12) {
        throw new Error(`Command ${def.id} has ${def.keywords.length} keywords (Raycast schema max is 12)`);
      }
      entry.keywords = def.keywords;
    }

    manifestCommands.push(entry);

    const fileName = `${def.cliName}.tsx`;
    keepRootFiles.add(fileName);
    const content = isNoView
      ? renderNoViewWrapper(exportInfo.registryImportPath, exportInfo.exportName)
      : def.customView === "convertCase"
        ? renderConvertCaseWrapper(exportInfo.registryImportPath, exportInfo.exportName)
        : def.customView === "regexTester"
          ? renderRegexTesterWrapper(exportInfo.registryImportPath, exportInfo.exportName)
          : def.customView === "textSlots"
            ? renderTextSlotsDirectWrapper(
                exportInfo.registryImportPath,
                exportInfo.exportName,
                def.cliName,
                inlineArgs.length > 0,
              )
            : renderViewWrapper(
                exportInfo.registryImportPath,
                exportInfo.exportName,
                def.cliName,
                inlineArgs.length > 0,
                def.customView === "optionList",
              );
    fs.writeFileSync(path.join(SRC_DIR, fileName), content, "utf8");
  }

  // Delete stale root-level .tsx files in src/ not present in the manifest
  const rootEntries = fs.readdirSync(SRC_DIR, { withFileTypes: true });
  const removed = [];
  for (const dirent of rootEntries) {
    if (dirent.isFile() && dirent.name.endsWith(".tsx") && !keepRootFiles.has(dirent.name)) {
      fs.unlinkSync(path.join(SRC_DIR, dirent.name));
      removed.push(dirent.name);
    }
  }

  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8"));
  pkg.commands = manifestCommands;
  fs.writeFileSync(PACKAGE_JSON_PATH, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

  console.log(
    `Synced ${ALL_COMMANDS.length} flat commands + ${BROWSER_SPECS.length} browsers + index (${manifestCommands.length} total). Removed ${removed.length} stale files.`,
  );
  if (removed.length > 0) {
    console.log(`Removed: ${removed.join(", ")}`);
  }
}

main();
