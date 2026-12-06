// Writes docs/commands.md from package.json so the command reference never drifts.
const fs = require("fs");
const path = require("path");
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "../package.json"), "utf8"));
const lines = [
  "# Commands",
  "",
  `FileKit has ${pkg.commands.length} commands. Every one can get its own hotkey or alias in Raycast Settings → Extensions → FileKit, and any you don't use can be disabled there.`,
  "",
  "| Command | Type | What it does |",
  "| --- | --- | --- |",
  ...pkg.commands.map(
    (c) =>
      `| ${c.title} | ${c.mode === "no-view" ? "Instant" : "Window"} | ${c.description}${c.arguments ? ` (argument: ${c.arguments.map((a) => a.placeholder).join(", ")})` : ""} |`,
  ),
  "",
  "## Preferences",
  "",
  "| Preference | What it controls |",
  "| --- | --- |",
  ...pkg.preferences.map((p) => `| ${p.title || p.label} | ${p.description} |`),
  "",
];
fs.writeFileSync(path.join(__dirname, "../docs/commands.md"), lines.join("\n"));
console.log(`docs/commands.md: ${pkg.commands.length} commands, ${pkg.preferences.length} preferences`);
