import { Color, Icon, Image } from "@raycast/api";
import {
  siAlacritty,
  siAmp,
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
  siBun,
  siClaude,
  siClion,
  siCmake,
  siComposer,
  siCursor,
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
  siGithubcopilot,
  siGitlab,
  siGnometerminal,
  siGnu,
  siGnubash,
  siGnuemacs,
  siGo,
  siGooglecloud,
  siGooglegemini,
  siGradle,
  siGrunt,
  siGulp,
  siHaskell,
  siHelix,
  siHelm,
  siHomebrew,
  siHtop,
  siIntellijidea,
  siIterm2,
  siJekyll,
  siJenkins,
  siJest,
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
  siPnpm,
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
  siRubyonrails,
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
  siUv,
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
import { State, Tab } from "./model";

const ICONS: Record<string, SimpleIcon> = {
  // Coding agents, by program or by the app they report to Rex
  claude: siClaude,
  "claude-code": siClaude,
  gemini: siGooglegemini,
  "cursor-agent": siCursor,
  copilot: siGithubcopilot,
  amp: siAmp,

  // Terminals and shells
  alacritty: siAlacritty,
  ghostty: siGhostty,
  iterm: siIterm2,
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
  bun: siBun,
  pnpm: siPnpm,
  tsc: siTypescript,
  python: siPython,
  pip: siPypi,
  uv: siUv,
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
  ruby: siRuby,
  rails: siRubyonrails,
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
  apache: siApache,
  httpd: siApache,
  mysql: siMysql,
  psql: siPostgresql,
  mongo: siMongodb,
  redis: siRedis,
  sqlite: siSqlite,

  // System and package managers
  brew: siHomebrew,
  htop: siHtop,
  pacman: siArchlinux,
  paru: siArchlinux,
  yay: siArchlinux,
  yum: siRedhat,
  apt: siDebian,
  dpkg: siDebian,
  nala: siDebian,
  dnf: siFedora,
};

const cache = new Map<string, Image.ImageLike>();

function brandIcon(icon: SimpleIcon): Image.ImageLike {
  const [red, green, blue] = [0, 2, 4].map((i) => parseInt(icon.hex.slice(i, i + 2), 16));
  const brightness = (red + green + blue) / 765;
  // Black and white marks disappear on one of the themes, so those take the text colour
  const plain = brightness > 0.9 || brightness < 0.1;
  const svg = icon.svg.replace("<svg", `<svg fill="#${plain ? "888" : icon.hex}"`);
  const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return plain ? { source, tintColor: Color.PrimaryText } : { source };
}

// python3.12 and node20 are python and node
const key = (name?: string) => name?.toLowerCase().replace(/[\d.]+$/, "") ?? "";

/** A Mac app's own icon, a brand icon for a known program, or else a terminal */
export function programIcon(tab: Tab, local: boolean): Image.ImageLike {
  const bundle = local && tab.path?.match(/^.*?\.app(?=\/)/)?.[0];
  if (bundle) return { fileIcon: bundle };
  // What the program reports itself to be comes before what its process is called
  const icon = ICONS[key(tab.status?.app)] ?? ICONS[key(tab.program)];
  if (!icon) return { source: Icon.Terminal, tintColor: Color.SecondaryText };
  if (!cache.has(icon.slug)) cache.set(icon.slug, brandIcon(icon));
  return cache.get(icon.slug)!;
}

/** A session, in every list and action menu: Rex's own session glyph */
export const SESSION_ICON: Image.ImageLike = { source: "rex-session.svg", tintColor: Color.PrimaryText };

/** A tab, in every action menu */
export const TAB_ICON = Icon.AppWindow;

/** The Rex app itself */
export const REX_ICON = "icon.png";

export const LOOKS: Record<State, { icon: Icon; color: Color }> = {
  blocked: { icon: Icon.ExclamationMark, color: Color.Orange },
  error: { icon: Icon.XMarkCircle, color: Color.Red },
  working: { icon: Icon.CircleProgress50, color: Color.Blue },
  done: { icon: Icon.CheckCircle, color: Color.Green },
};
