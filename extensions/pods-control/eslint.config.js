import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import raycastConfig from "@raycast/eslint-config";
import { defineConfig } from "eslint/config";
import importX from "eslint-plugin-import-x";

const dependencies = {
  features: [],
  commands: ["features"],
  cli: ["features"],
  controls: ["features", "cli", "commands", "confirmed-state", "feedback", "setup", "subtitles"],
  status: ["features", "cli", "commands", "confirmed-state", "feedback", "subtitles"],
  subtitles: ["features", "cli", "commands", "confirmed-state", "files"],
  "confirmed-state": ["features", "cli", "files"],
  "widgets/status": ["features", "commands", "cli", "confirmed-state"],
  setup: ["cli", "commands", "feedback", "homebrew"],
  homebrew: [],
  feedback: [],
  files: [],
};
const folders = Object.keys(dependencies);

const widgetFolders = folders.filter((folder) => folder.startsWith("widgets/"));
const nonWidgetFolders = folders.filter((folder) => !widgetFolders.includes(folder));

const CONFIRMED_STATE_CLI_MESSAGE =
  "confirmed-state may import only cli/errors.ts, cli/protocol.ts, and cli/types.ts from cli.";
const CHILD_PROCESS_MESSAGE = "This folder must never run the CLI or other child processes.";
const WIDGET_CLI_MESSAGE =
  "The Pods Status widget never runs the CLI or takes the operation lock, and it only reads the last confirmed state.";
const WIDGETS_MESSAGE = "Only src/widgets/ imports from src/widgets/.";
const WIDGET_ENTRY_MESSAGE = "A widget's entry point only re-exports its view from its sibling folder.";
const CLI_CHAIN_MESSAGE = "Keep the Pods Status widget's chain of imports away from the CLI client and transport.";
const childProcessPaths = ["child_process", "node:child_process"].map((name) => ({
  name,
  message: CHILD_PROCESS_MESSAGE,
}));

const fileRestrictions = {
  "confirmed-state": {
    zones: [
      {
        target: "./src/confirmed-state",
        from: "./src/cli",
        except: ["./errors.ts", "./protocol.ts", "./types.ts"],
        message: CONFIRMED_STATE_CLI_MESSAGE,
      },
    ],
    paths: childProcessPaths,
    patterns: [
      { group: ["@/cli/*", "!@/cli/errors", "!@/cli/protocol", "!@/cli/types"], message: CONFIRMED_STATE_CLI_MESSAGE },
    ],
  },
  "widgets/status": {
    zones: [
      {
        target: "./src/widgets/status",
        from: [
          "./src/cli/client.ts",
          "./src/cli/transport.ts",
          "./src/cli/version.ts",
          "./src/confirmed-state/write.ts",
        ],
        message: WIDGET_CLI_MESSAGE,
      },
      { target: "./src/widgets/status", from: "./src/widgets/*.tsx", message: WIDGET_ENTRY_MESSAGE },
    ],
    paths: childProcessPaths,
    patterns: [
      {
        group: ["@/cli/client", "@/cli/transport", "@/cli/version", "@/confirmed-state/write"],
        message: WIDGET_CLI_MESSAGE,
      },
      { regex: "^@/widgets/[^/]+$", message: WIDGET_ENTRY_MESSAGE },
    ],
  },
};

const CLI_CHAIN_FILES = ["discovery", "errors", "preferences", "types"];
const cliChainPattern = { group: ["@/cli/client", "@/cli/transport"], message: CLI_CHAIN_MESSAGE };
const widgetsPattern = { group: ["@/widgets", "@/widgets/**"], message: WIDGETS_MESSAGE };

function forbiddenFolders(folder) {
  return folders.filter((candidate) => candidate !== folder && !dependencies[folder].includes(candidate));
}

// The Node resolver handles relative imports. Mirror boundaries for the TS @/ alias.
function restrictedImports(folder, pure = false, extraPatterns = []) {
  const restrictions = fileRestrictions[folder];
  return [
    "error",
    {
      paths: [...(pure ? builtinModules : []), ...(restrictions?.paths ?? [])],
      patterns: [
        ...(restrictions?.patterns ?? []),
        ...extraPatterns,
        ...(widgetFolders.includes(folder) ? [] : [widgetsPattern]),
        {
          group: forbiddenFolders(folder).flatMap((candidate) => [`@/${candidate}`, `@/${candidate}/**`]),
          message: `Keep ${folder} dependencies within its documented responsibilities.`,
        },
        { regex: "^@/[^/]+$", message: "Feature modules must not import Raycast entrypoints." },
        ...(pure
          ? [{ group: ["node:*", "@raycast/*"], message: "Keep state and contracts independent of Node and Raycast." }]
          : []),
      ],
    },
  ];
}

export default defineConfig([
  ...raycastConfig,
  {
    plugins: { "import-x": importX },
    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "import-x/order": [
        "error",
        {
          groups: ["builtin", "external", "internal", "parent", "sibling", "index", "type"],
          "newlines-between": "never",
          alphabetize: { order: "asc", caseInsensitive: true },
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    settings: { "import-x/resolver": { node: { extensions: [".js", ".jsx", ".ts", ".tsx", ".json"] } } },
    rules: {
      "import-x/no-restricted-paths": [
        "error",
        {
          basePath: fileURLToPath(new URL(".", import.meta.url)),
          zones: [
            ...folders.map((folder) => ({
              target: `./src/${folder}`,
              from: forbiddenFolders(folder).map((candidate) => `./src/${candidate}`),
              message: `Keep ${folder} dependencies within its documented responsibilities.`,
            })),
            {
              target: folders.map((folder) => `./src/${folder}`),
              from: ["./src/*.ts", "./src/*.tsx"],
              message: "Feature modules must not import Raycast entrypoints.",
            },
            ...Object.values(fileRestrictions).flatMap((restrictions) => restrictions.zones),
            {
              target: ["./src/*.ts", "./src/*.tsx", ...nonWidgetFolders.map((folder) => `./src/${folder}`)],
              from: "./src/widgets",
              message: WIDGETS_MESSAGE,
            },
            ...widgetFolders.map((folder) => ({
              target: `./src/${folder}.tsx`,
              from: "./src",
              except: [`./${folder}`],
              message: WIDGET_ENTRY_MESSAGE,
            })),
            {
              target: CLI_CHAIN_FILES.map((file) => `./src/cli/${file}.ts`),
              from: ["./src/cli/client.ts", "./src/cli/transport.ts"],
              message: CLI_CHAIN_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  ...folders.map((folder) => ({
    files: [`src/${folder}/**/*.{ts,tsx}`],
    rules: { "no-restricted-imports": restrictedImports(folder, folder === "features" || folder === "commands") },
  })),
  {
    files: ["src/cli/{client,protocol}.ts"],
    rules: { "no-restricted-imports": restrictedImports("cli", true) },
  },
  {
    files: ["src/cli/{errors,preferences,types}.ts"],
    rules: { "no-restricted-imports": restrictedImports("cli", true, [cliChainPattern]) },
  },
  {
    files: ["src/cli/discovery.ts"],
    rules: { "no-restricted-imports": restrictedImports("cli", false, [cliChainPattern]) },
  },
  {
    files: ["src/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [widgetsPattern] }] },
  },
  ...widgetFolders.map((folder) => ({
    files: [`src/${folder}.tsx`],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ regex: `^@/(?!${folder}/)`, message: WIDGET_ENTRY_MESSAGE }] }],
    },
  })),
]);
