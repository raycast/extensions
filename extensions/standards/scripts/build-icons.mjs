// Maps every icon name Standards can store to a free Lucide glyph (ISC), and copies only those glyphs.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";

const lucide = "node_modules/lucide-static/icons";
const names = JSON.parse(readFileSync("scripts/standards-icon-names.json", "utf8"));

/** Standards names whose closest Lucide glyph has another name. */
const ALIASES = {
  "layers-one": "layers", "layers-two": "layers", "layers-three": "layers",
  message: "message-square", chat: "message-square", "chat-dots": "message-square-more", "chat-messages": "messages-square",
  planet: "orbit", envelope: "mail", "envelope-open": "mail-open", "mail-forward": "forward",
  home: "house", "list-bullets": "list", "list-number": "list-ordered", "list-check": "list-checks",
  fire: "flame", "edit-one": "pencil", "trash-one": "trash", "trash-two": "trash-2", "folder-one": "folder", "folder-two": "folder",
  cart: "shopping-cart", telephone: "phone", mobile: "smartphone", lightning: "zap", like: "thumbs-up", dislike: "thumbs-down",
  refresh: "refresh-cw", "refresh-alt": "refresh-ccw", desktop: "monitor", tool: "wrench", question: "circle-help",
  danger: "triangle-alert", "user-settings": "user-cog", "users-group": "users", "filter-one": "funnel", bank: "landmark",
  dollar: "dollar-sign", label: "tag", location: "map-pin", notification: "bell", "building-one": "building",
  "check-circle-one": "circle-check", "check-square-one": "square-check", "check-square": "square-check",
  "shield-one": "shield", "shield-two": "shield", "chart-bar": "chart-column", "chart-bar-one": "chart-column",
  "chart-pie-one": "chart-pie", "chart-pie-two": "chart-pie", "chart-graph": "chart-line", "line-chart": "chart-line",
  "book-home": "book-open", dots: "ellipsis", "dots-vertical": "ellipsis-vertical", config: "settings", "cog-one": "cog",
  "cog-two": "settings", "cog-three": "settings", "cog-four": "settings", "grid-one": "grid-2x2", "image-rectangle": "image",
  "inbox-archive": "inbox", "clock-circle": "clock", "clock-counter-clockwise": "history", login: "log-in", logout: "log-out",
  male: "user", female: "user", "info-circle": "info", "x-triangle": "triangle-alert", "shooting-star": "sparkles",
  "type-text": "type", "type-bold": "bold", "type-italic": "italic", "type-underline": "underline", servers: "server",
  drop: "droplet", leaves: "leaf", snow: "snowflake", paint: "paint-bucket", boat: "ship", tree: "tree-pine",
  "academic-hat": "graduation-cap", "add-queue": "list-plus", aeroplane: "plane", alarm: "alarm-clock", chip: "cpu",
  support: "life-buoy", "location-selected": "map-pin-check", "text-align-left": "align-left", "text-align-right": "align-right",
  "text-justify": "align-justify", "volume-high": "volume-2", "volume-low": "volume-1", "volume-none": "volume", "volume-slash": "volume-x",
  "heart-broken": "heart-crack", "eye-slash": "eye-off", "camera-slash": "camera-off", "microphone-slash": "mic-off", microphone: "mic",
  "brand-github": "github", "brand-slack": "slack", "brand-figma": "figma", "brand-linkedin": "linkedin", "brand-youtube": "youtube",
  "brand-twitter": "twitter", "brand-x": "twitter", "brand-facebook": "facebook", "brand-instagram": "instagram", "brand-chrome": "chrome",
  "brand-gitlab": "gitlab", "brand-dribbble": "dribbble", "brand-pocket": "pocket", "brand-trello": "trello", "brand-twitch": "twitch",
  "brand-codepen": "codepen", "brand-codesandbox": "codesandbox", "brand-framer": "framer", "brand-pinterest": "pin",
  percentage: "percent", at: "at-sign", api: "webhook", components: "blocks", record: "circle-dot", rectangle: "rectangle-horizontal",
  "select-multiple": "square-check", "path": "route", stop: "square", "ampersand-square": "square", wheel: "ship-wheel",
};
const SUFFIXES = ["-circle", "-square", "-diamond", "-hexagon", "-octagon", "-waves", "-triangle", "-one", "-two", "-three", "-four", "-five", "-ghost"];
const UI = ["sparkles", "search", "file-plus", "mail", "calendar", "folder", "house", "hard-drive", "plus", "link", "hash", "arrow-up-right", "box", "layers", "orbit"];

const has = (n) => existsSync(`${lucide}/${n}.svg`);
function resolve(name) {
  if (has(name)) return name;
  if (ALIASES[name] && has(ALIASES[name])) return ALIASES[name];
  for (const suffix of SUFFIXES) {
    if (!name.endsWith(suffix)) continue;
    const base = name.slice(0, -suffix.length);
    if (has(base)) return base;
    if (ALIASES[base] && has(ALIASES[base])) return ALIASES[base];
  }
  return undefined;
}

const map = {};
for (const name of [...names, ...UI]) {
  const target = resolve(name);
  if (target) map[name] = target;
}
rmSync("assets/icons", { recursive: true, force: true });
mkdirSync("assets/icons", { recursive: true });
for (const target of new Set(Object.values(map))) copyFileSync(`${lucide}/${target}.svg`, `assets/icons/${target}.svg`);
copyFileSync("node_modules/lucide-static/LICENSE", "assets/icons/LICENSE-lucide.txt");
writeFileSync("src/icon-map.json", `${JSON.stringify(map)}\n`);
console.log(`${Object.keys(map).length} of ${names.length} names mapped, ${new Set(Object.values(map)).size} glyphs copied`);
