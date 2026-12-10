import fs from "node:fs/promises";
import path from "node:path";
import type { JsonObject, JsonPath } from "./config-file";
import type { SchemaKind } from "./schema-store";

/** Value suggestions for free-text settings: model ids, agent names, theme names. */

export type SuggestionKind = "model" | "agent" | "theme";

export function suggestionKindFor(fileKind: SchemaKind, jsonPath: JsonPath): SuggestionKind | undefined {
  const keys = jsonPath.map(String);
  const last = keys[keys.length - 1];
  if (fileKind === "cli") return keys.join(".") === "theme.name" ? "theme" : undefined;
  if (last === "model" || last === "small_model") return "model";
  if (keys.join(".") === "default_agent") return "agent";
  if (keys[0] === "commands" && last === "agent") return "agent";
  return undefined;
}

export const BUILT_IN_AGENTS = ["build", "plan", "general", "explore"];

/** Built-in themes listed in the OpenCode docs (the list may not be complete). */
export const BUILT_IN_THEMES = [
  "system",
  "aura",
  "ayu",
  "carbonfox",
  "catppuccin",
  "catppuccin-frappe",
  "catppuccin-macchiato",
  "cobalt2",
  "cursor",
  "dracula",
  "everforest",
  "flexoki",
  "github",
  "gruvbox",
  "kanagawa",
  "lucent-orng",
  "material",
  "matrix",
  "mercury",
  "monokai",
  "nightowl",
  "nord",
  "one-dark",
  "opencode",
  "opencode-classic",
  "orng",
  "osaka-jade",
  "palenight",
  "rosepine",
  "solarized",
  "synthwave84",
  "tokyonight",
  "vercel",
  "vesper",
  "zenburn",
];

export const BUILT_IN_FORMATTERS = [
  "air",
  "biome",
  "clang-format",
  "cljfmt",
  "dart",
  "dfmt",
  "gleam",
  "gofmt",
  "htmlbeautifier",
  "ktlint",
  "latexindent",
  "mix",
  "nixfmt",
  "ocamlformat",
  "ormolu",
  "oxfmt",
  "pint",
  "prettier",
  "rubocop",
  "ruff",
  "rustfmt",
  "shfmt",
  "standardrb",
  "terraform",
  "uv",
  "zig",
];

export const BUILT_IN_LSP = [
  "astro",
  "bash",
  "clangd",
  "clojure-lsp",
  "csharp",
  "dart",
  "deno",
  "elixir-ls",
  "eslint",
  "fsharp",
  "gleam",
  "gopls",
  "haskell-language-server",
  "jdtls",
  "julials",
  "kotlin-ls",
  "lua-ls",
  "nixd",
  "ocaml-lsp",
  "oxlint",
  "prisma",
  "pyright",
  "razor",
  "rust",
  "sourcekit-lsp",
  "svelte",
  "terraform",
  "tinymist",
  "typescript",
  "vue",
  "yaml-ls",
  "zls",
];

/** Native provider packages listed in the OpenCode docs. */
export const PROVIDER_PACKAGES = [
  "@opencode/ai/providers/openai-compatible",
  "@opencode/ai/providers/openai-compatible/responses",
  "@opencode/ai/providers/anthropic-compatible",
  "@opencode/ai/providers/openai",
  "@opencode/ai/providers/openai/chat",
  "@opencode/ai/providers/openai/responses",
  "@opencode/ai/providers/anthropic",
  "@opencode/ai/providers/google",
  "@opencode/ai/providers/google-vertex",
  "@opencode/ai/providers/azure",
  "@opencode/ai/providers/amazon-bedrock",
  "@opencode/ai/providers/openrouter",
  "@opencode/ai/providers/xai",
];

/** `provider/model` ids defined in config (`providers.<p>.models.<m>`, and V1 `provider`). */
export function configModels(data: JsonObject | undefined): string[] {
  const out: string[] = [];
  for (const key of ["providers", "provider"]) {
    const providers = data?.[key];
    if (!providers || typeof providers !== "object") continue;
    for (const [providerId, provider] of Object.entries(providers as JsonObject)) {
      const models = (provider as JsonObject | undefined)?.models;
      if (models && typeof models === "object") {
        for (const modelId of Object.keys(models as JsonObject)) out.push(`${providerId}/${modelId}`);
      }
    }
  }
  return out;
}

/** Custom theme names from `themes/*.json` in the given folders. */
export async function customThemes(dirs: string[]): Promise<string[]> {
  const names = await Promise.all(
    dirs.map(async (dir) => {
      try {
        return (await fs.readdir(dir)).filter((f) => f.endsWith(".json")).map((f) => path.basename(f, ".json"));
      } catch {
        return [];
      }
    }),
  );
  return [...new Set(names.flat())].sort();
}
