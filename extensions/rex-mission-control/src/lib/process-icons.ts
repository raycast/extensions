import { Color, Icon } from "@raycast/api";
import type { Image } from "@raycast/api";
import {
  siAlacritty,
  siAngular,
  siAnsible,
  siApache,
  siApacheant,
  siApachemaven,
  siApachenetbeanside,
  siArchlinux,
  siBabel,
  siBazel,
  siBitbucket,
  siClion,
  siCmake,
  siComposer,
  siDart,
  siDebian,
  siDeno,
  siDigitalocean,
  siDocker,
  siDotnet,
  siEclipseide,
  siElixir,
  siErlang,
  siFedora,
  siFirebase,
  siFishshell,
  siFlutter,
  siGhostty,
  siGit,
  siGithub,
  siGitlab,
  siGnu,
  siGnubash,
  siGnuemacs,
  siGnometerminal,
  siGo,
  siGooglecloud,
  siGradle,
  siGrunt,
  siGulp,
  siHaskell,
  siHelix,
  siHelm,
  siHomebrew,
  siIntellijidea,
  siIterm2,
  siJenkins,
  siJest,
  siJekyll,
  siJulia,
  siJust,
  siKubernetes,
  siLaravel,
  siLlvm,
  siMercurial,
  siMocha,
  siMongodb,
  siMysql,
  siNeovim,
  siNginx,
  siNodedotjs,
  siNpm,
  siNushell,
  siOpencode,
  siOpenjdk,
  siPerl,
  siPhp,
  siPostgresql,
  siPuppet,
  siPycharm,
  siPypi,
  siPython,
  siR,
  siReact,
  siRedhat,
  siRedis,
  siRuby,
  siRust,
  siScala,
  siSqlite,
  siSublimetext,
  siSubversion,
  siSwift,
  siTerraform,
  siTmux,
  siTravisci,
  siTypescript,
  siVagrant,
  siVim,
  siVirtualbox,
  siVscodium,
  siVuedotjs,
  siWebpack,
  siWordpress,
  siYarn,
  siZig,
  siZsh,
  type SimpleIcon,
} from "simple-icons";

// GUI executables live inside Foo.app/Contents/MacOS, but the icon belongs to the bundle root.
const APP_BUNDLE = /^(.*\.app)(?:\/|$)/i;
// python3.12 -> python3: the dotted part is a minor version, so only it is dropped.
const DOTTED_VERSION = /(\.\d+)+$/;
// node20 -> node.
const BARE_VERSION = /\d+$/;

const FALLBACK_ICON: Image.ImageLike = { source: Icon.Terminal, tintColor: Color.SecondaryText };

const PROCESS_ICON_MAP: Record<string, SimpleIcon> = {
  // Terminals and shells
  alacritty: siAlacritty,
  ghostty: siGhostty,
  iterm2: siIterm2,
  "gnome-terminal": siGnometerminal,
  tmux: siTmux,
  zsh: siZsh,
  nu: siNushell,
  fish: siFishshell,
  bash: siGnubash,
  screen: siGnubash,

  // Editors and IDEs
  vim: siVim,
  vi: siVim,
  hx: siHelix,
  emacs: siGnuemacs,
  nvim: siNeovim,
  lvim: siNeovim,
  code: siVscodium,
  "code-insiders": siVscodium,
  opencode: siOpencode,
  sublime_text: siSublimetext,
  idea: siIntellijidea,
  pycharm: siPycharm,
  clion: siClion,
  eclipse: siEclipseide,
  netbeans: siApachenetbeanside,

  // Languages and runtimes
  node: siNodedotjs,
  npm: siNpm,
  tsc: siTypescript,
  python: siPython,
  python3: siPython,
  pip: siPypi,
  pip3: siPypi,
  perl: siPerl,
  go: siGo,
  scala: siScala,
  swift: siSwift,
  dart: siDart,
  flutter: siFlutter,
  julia: siJulia,
  elixir: siElixir,
  beam: siErlang,
  "beam.smp": siErlang,
  ghc: siHaskell,
  stack: siHaskell,
  clang: siLlvm,
  csharp: siDotnet,
  dotnet: siDotnet,
  composer: siComposer,
  deno: siDeno,
  java: siOpenjdk,
  php: siPhp,
  r: siR,
  R: siR,
  ruby: siRuby,
  rustc: siRust,
  rustup: siRust,
  cargo: siRust,
  zig: siZig,

  // Version control and CI
  gh: siGithub,
  gitlab: siGitlab,
  bitbucket: siBitbucket,
  svn: siSubversion,
  git: siGit,
  tig: siGit,
  gitui: siGit,
  lazygit: siGit,
  hg: siMercurial,
  jenkins: siJenkins,
  travis: siTravisci,

  // Build and tooling
  cmake: siCmake,
  bazel: siBazel,
  gradle: siGradle,
  babel: siBabel,
  jest: siJest,
  mocha: siMocha,
  gulp: siGulp,
  grunt: siGrunt,
  just: siJust,
  gcc: siGnu,
  make: siGnu,
  ant: siApacheant,
  maven: siApachemaven,
  webpack: siWebpack,
  yarn: siYarn,
  ng: siAngular,
  vue: siVuedotjs,
  jekyll: siJekyll,
  react: siReact,
  laravel: siLaravel,
  wordpress: siWordpress,

  // Infra and cloud
  docker: siDocker,
  lazydocker: siDocker,
  kubectl: siKubernetes,
  k9s: siKubernetes,
  kubie: siKubernetes,
  minikube: siKubernetes,
  helm: siHelm,
  terraform: siTerraform,
  vagrant: siVagrant,
  virtualbox: siVirtualbox,
  ansible: siAnsible,
  puppet: siPuppet,
  gcloud: siGooglecloud,
  firebase: siFirebase,
  doctl: siDigitalocean,

  // Servers and data
  nginx: siNginx,
  apache2: siApache,
  httpd: siApache,
  mysql: siMysql,
  psql: siPostgresql,
  mongo: siMongodb,
  redis: siRedis,
  sqlite: siSqlite,

  // System and package managers
  brew: siHomebrew,
  pacman: siArchlinux,
  paru: siArchlinux,
  yay: siArchlinux,
  yum: siRedhat,
  apt: siDebian,
  dpkg: siDebian,
  nala: siDebian,
  dnf: siFedora,
};

// Shrinks marks that look oversized next to GNU Bash, the visual baseline. A full-height block such as
// OpenCode's reads larger than bash's pointed hexagon even though both span the 24-unit canvas.
const ICON_SCALE: Record<string, number> = {
  opencode: 0.8,
};

// Widens the viewBox around the centre so the mark renders at `scale` of its size.
function scaledViewBox(scale: number): string {
  const size = 24 / scale;
  const offset = 12 - size / 2;

  return `viewBox="${offset} ${offset} ${size} ${size}"`;
}

// One data URI per icon and colour; simple-icons data is large, so build each variant once.
const svgCache = new Map<string, string>();

function iconHex(icon: SimpleIcon): string {
  return icon.hex.startsWith("#") ? icon.hex : `#${icon.hex}`;
}

function iconBrightness(hex: string): number {
  const value = hex.replace("#", "");
  const red = parseInt(value.slice(0, 2), 16) / 255;
  const green = parseInt(value.slice(2, 4), 16) / 255;
  const blue = parseInt(value.slice(4, 6), 16) / 255;

  return (red + green + blue) / 3;
}

function iconDataUri(icon: SimpleIcon, color = iconHex(icon)): string {
  const cacheKey = `${icon.slug}:${color}`;
  const cached = svgCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  // simple-icons paths have no fill, so tint the root element with the requested colour.
  const scale = ICON_SCALE[icon.slug];
  const sized = scale ? icon.svg.replace('viewBox="0 0 24 24"', scaledViewBox(scale)) : icon.svg;
  const svg = sized.replace(/^<svg/, `<svg fill="${color}"`);
  const uri = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;

  svgCache.set(cacheKey, uri);
  return uri;
}

const NEUTRAL_ICON_COLOR = "#34C534";

function brandIcon(icon: SimpleIcon): Image.ImageLike {
  const color = iconHex(icon);
  const brightness = iconBrightness(color);

  // Black and white brand marks disappear on some themes, so use green for both.
  if (brightness >= 0.9 || brightness <= 0.1) {
    return { source: iconDataUri(icon, NEUTRAL_ICON_COLOR) };
  }

  return { source: iconDataUri(icon, color) };
}

function appBundlePath(path: string | undefined): string | undefined {
  if (!path) {
    return undefined;
  }

  return APP_BUNDLE.exec(path)?.[1];
}

// /usr/bin/R.exe -> R: keep the case of the executable for case-sensitive map keys.
function processBasename(name: string): string {
  return (name.trim().split(/[\\/]/).pop() ?? "").replace(/\.exe$/i, "");
}

// python3.12 -> python3, Python -> python, node20 -> node, /usr/bin/zsh -> zsh.
function normalizeProcessName(name: string): string {
  const base = processBasename(name).toLowerCase();
  const withoutDottedVersion = base.replace(DOTTED_VERSION, "");

  return withoutDottedVersion === base ? base.replace(BARE_VERSION, "") : withoutDottedVersion;
}

// Simple Icons share a 24-unit canvas and GNU Bash already fills its full height, so no brand
// mark can render taller than bash. The tint uses the theme's green so marks follow the theme.
const SESSION_TAB_TINT = Color.Green;

/**
 * Resolves the left icon for a session tab: the process's brand mark, or a window or terminal
 * glyph, always tinted with the theme's green. Native app icons are skipped because they cannot be
 * tinted.
 */
export function getSessionTabIcon(processName: string, appPath?: string): Image.ImageLike {
  const name = processName.trim();
  const icon = PROCESS_ICON_MAP[normalizeProcessName(name)] ?? PROCESS_ICON_MAP[processBasename(name)];

  if (icon) {
    return { source: iconDataUri(icon, "#000000"), tintColor: SESSION_TAB_TINT };
  }

  return { source: appBundlePath(appPath) ? Icon.AppWindow : Icon.Terminal, tintColor: SESSION_TAB_TINT };
}

/**
 * Resolves the icon for a foreground process: the native bundle icon for GUI apps, a brand icon for
 * known CLIs, and the terminal glyph otherwise.
 */
export function getProcessIcon(processName: string, appPath?: string): Image.ImageLike {
  const bundle = appBundlePath(appPath);

  if (bundle) {
    return { fileIcon: bundle };
  }

  const name = processName.trim();
  const icon = PROCESS_ICON_MAP[normalizeProcessName(name)] ?? PROCESS_ICON_MAP[processBasename(name)];

  return icon ? brandIcon(icon) : FALLBACK_ICON;
}
