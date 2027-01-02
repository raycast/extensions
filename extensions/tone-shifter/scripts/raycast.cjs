const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function windowsManifest(manifest) {
  const preferences = manifest.preferences.filter((item) => !item.name.startsWith("appleFm"));
  return {
    ...manifest,
    platforms: ["Windows"],
    preferences: preferences.map((item) =>
      item.name === "provider"
        ? { ...item, default: "ollama", data: item.data.filter((choice) => choice.value !== "apple-fm") }
        : item,
    ),
  };
}

module.exports = { windowsManifest };

if (require.main === module) {
  const root = path.resolve(__dirname, "..");
  let cwd = root;
  // Raycast supports platform-specific defaults, but not platform-specific dropdown choices.
  if (process.platform === "win32") {
    cwd = path.join(root, ".raycast-windows");
    fs.mkdirSync(cwd, { recursive: true });
    for (const name of ["src", "assets", "node_modules"]) {
      const link = path.join(cwd, name);
      if (!fs.existsSync(link)) fs.symlinkSync(path.join(root, name), link, "junction");
    }
    fs.copyFileSync(path.join(root, "tsconfig.json"), path.join(cwd, "tsconfig.json"));
    fs.writeFileSync(path.join(cwd, "package.json"), JSON.stringify(windowsManifest(require("../package.json")), null, 2));
  }
  const cli = path.join(root, "node_modules", "@raycast", "api", "bin", "run.js");
  const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
