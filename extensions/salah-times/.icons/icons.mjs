// Draws the PNG icons in assets/ from the line drawings below. Run with `npm install && npm run icons` in .icons/.
// This folder starts with a dot so `npm run publish` leaves it out of the Store build.
// Prayer icons are white strokes on transparent, so Raycast can tint them.
import { Resvg } from "@resvg/resvg-js";
import { writeFileSync } from "node:fs";

const PATHS = {
  fajr: "M3 18h18 M7 18a5 5 0 0 1 10 0 M12 10v1 M5.6 12.6l.7.7 M18.4 12.6l-.7.7",
  sunrise: "M3 18h18 M7 18a5 5 0 0 1 10 0 M12 3v6 M9.5 5.5L12 3l2.5 2.5",
  dhuhr:
    "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  asr: "M3 20h18 M16 6a3 3 0 1 0 0 6a3 3 0 1 0 0-6 M4 20l9-6",
  maghrib: "M3 18h18 M7 18a5 5 0 0 1 10 0 M12 3v6 M9.5 6.5L12 9l2.5-2.5",
  isha: "M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  "last-third": "M17 16A7 7 0 1 1 8.5 6.5a5.5 5.5 0 0 0 8.5 9.5z M18 3v4 M16 5h4",
  calendar: "M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4",
  moon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 3a9 9 0 0 1 0 18",
  star: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z",
};

function render(svg, size, file) {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
  writeFileSync(new URL(`../assets/${file}`, import.meta.url), png);
}

for (const [name, d] of Object.entries(PATHS)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  render(svg, 64, `${name}.png`);
}

// The extension icon: a crescent over a horizon on a deep green tile.
const appIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect x="16" y="16" width="480" height="480" rx="108" fill="#123524"/>
  <path d="M352 278A118 118 0 1 1 214 140a90 90 0 0 0 138 138z" fill="#59D499"/>
  <path d="M120 380h272" stroke="#59D499" stroke-width="20" stroke-linecap="round" opacity="0.55"/>
</svg>`;
render(appIcon, 512, "extension-icon.png");
console.log("Icons written to assets/");
