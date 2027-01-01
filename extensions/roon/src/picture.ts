// The pictures of what plays, and of what Raycast AI offers. Raycast shows an SVG as an image, and WebKit draws the text
// in it with line breaks. It draws no HTML image inside an SVG, so the covers are SVG images.

export type Look = { isDark: boolean; cover?: Cover };
// A data address, nothing while the cover loads, or null for music that has none.
export type Cover = string | null;
type Playing = { title: string; movement?: string; artists?: string; album?: string };
type Offered = { number: number; title: string; about?: string };

const escape = (text = "") =>
  text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`).replace(/[\p{Cc}\uFFFE\uFFFF]/gu, " ");
const white = (opacity: number) => `rgba(255,255,255,${opacity})`;
const ink = (opacity: number) => `rgba(17,17,20,${opacity})`;

const NOTE = "M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z";

type Frame = {
  width: number;
  height: number;
  radius: number;
  cover: { x: number; y: number; size: number; radius: number };
  blur: number;
  // How strongly the scrim covers the glow at its beginning, in its middle and at its end, on light and on dark.
  scrim: { isDiagonal?: boolean; light: number[]; dark: number[] };
  text: { x: number; y: number; width: number; height: number };
};

// As wide as the window has room for beside the panel. The action bar would hide the lower edge of a taller one.
const PLAYER: Frame = {
  width: 454,
  height: 332,
  radius: 14,
  cover: { x: 24, y: 22, size: 178, radius: 10 },
  blur: 68,
  scrim: { isDiagonal: true, light: [0.5, 0.68, 0.8], dark: [0.32, 0.52, 0.66] },
  text: { x: 24, y: 22, width: 406, height: 290 },
};
const TILE: Frame = {
  width: 228,
  height: 342,
  radius: 12,
  cover: { x: 8, y: 8, size: 212, radius: 8 },
  blur: 52,
  scrim: { light: [0.48, 0.7, 0.82], dark: [0.28, 0.56, 0.72] },
  text: { x: 12, y: 229, width: 204, height: 107 },
};

// The cover, blurred and enlarged, lights the ground behind the sharp one.
function draw({ width, height, radius, cover, blur, scrim, text }: Frame, look: Look, style: string, body: string) {
  const { isDark, cover: image } = look;
  const { x, y, size } = cover;
  const glow = Math.max(width, height) * 1.4;
  const box = `x="${x}" y="${y}" width="${size}" height="${size}" rx="${cover.radius}"`;
  const color = isDark ? "#0c0c10" : "#fff";
  const stops = (isDark ? scrim.dark : scrim.light).map(
    (opacity, index) => `<stop offset="${index / 2}" stop-color="${color}" stop-opacity="${opacity}"/>`,
  );
  const line = (opacity: number, dark: number) =>
    `fill="none" stroke="${isDark ? "#fff" : "#000"}" stroke-opacity="${isDark ? dark : opacity}"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>
${image ? `<image id="art" href="${image}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice"/>` : ""}
<clipPath id="card"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath>
<clipPath id="cover"><rect ${box}/></clipPath>
<filter id="glow" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${blur}"/><feColorMatrix type="saturate" values="2.3"/></filter>
<filter id="shadow" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="${size / 16}"/></filter>
<linearGradient id="scrim" x2="${scrim.isDiagonal ? 1 : 0}" y2="${scrim.isDiagonal ? 0.4 : 1}">${stops.join("")}</linearGradient>
</defs>
<g clip-path="url(#card)">
<rect width="${width}" height="${height}" fill="${isDark ? "#141418" : "#e9e9ec"}"/>
${image ? `<g filter="url(#glow)"><use href="#art" transform="translate(${(width - glow) / 2} ${(height - glow) / 2}) scale(${glow / size})"/></g>` : ""}
<rect width="${width}" height="${height}" fill="url(#scrim)"/>
<rect x="${x}" y="${y + size / 18}" width="${size}" height="${size}" rx="${cover.radius}" fill-opacity="${isDark ? 0.5 : 0.24}" filter="url(#shadow)"/>
</g>
<rect ${box} fill="${isDark ? "#26262b" : "#f4f4f6"}"/>
${image ? `<g clip-path="url(#cover)"><use href="#art" x="${x}" y="${y}"/></g>` : ""}
${image === null ? `<path transform="translate(${x + size / 2 - size / 8} ${y + size / 2 - size / 8}) scale(${size / 96})" d="${NOTE}" stroke-width="1.2" stroke-linejoin="round" ${line(0.35, 0.45)}/>` : ""}
<rect x="${x + 0.5}" y="${y + 0.5}" width="${size - 1}" height="${size - 1}" rx="${cover.radius}" ${line(0.1, 0.2)}/>
<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="${radius}" ${line(0.08, 0.16)}/>
<foreignObject x="${text.x}" y="${text.y}" width="${text.width}" height="${text.height}"><div xmlns="http://www.w3.org/1999/xhtml" class="text"><style>
:where(.text,.text *){box-sizing:border-box;margin:0}
.text{height:${text.height}px;display:flex;flex-direction:column;font-family:-apple-system,sans-serif;-webkit-font-smoothing:antialiased;overflow-wrap:anywhere;color:${isDark ? "#fff" : "#111114"}}
.cut{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
${style}
</style>${body}</div></foreignObject>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** What plays: its name beside the cover, and all its artists below. */
export function playerPicture({ title, movement = "", artists, album }: Playing, look: Look) {
  const tone = look.isDark ? white : ink;
  // Sizes at which the names of nearly all of 7000 tracks, most of them classical, fit without being cut.
  const length = title.length + movement.length;
  const size = length > 130 ? 14 : length > 90 ? 16.5 : 19;
  const small = (artists?.length ?? 0) > 160 ? 11 : 13;
  const { size: cover } = PLAYER.cover;
  const record = album === title ? undefined : album;
  return draw(
    PLAYER,
    look,
    `.head{height:${cover}px;margin-left:${cover + 20}px;display:flex;flex-direction:column;justify-content:center;gap:8px}
h1{font-size:${size}px;font-weight:700;line-height:1.18;letter-spacing:-.024em;-webkit-line-clamp:7}
h2{flex:none;font-size:${Math.min(13.5, size - 1.5)}px;font-weight:600;line-height:1.28;letter-spacing:-.01em;color:${tone(look.isDark ? 0.86 : 0.8)};-webkit-line-clamp:7}
.foot{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:5px;margin-top:16px;padding-top:14px;border-top:1px solid ${look.isDark ? white(0.18) : ink(0.12)}}
.artists{font-size:${small}px;line-height:1.38;color:${tone(look.isDark ? 0.84 : 0.78)};-webkit-line-clamp:${small > 11 ? 3 : 4}}
.album{flex:none;font-size:11.5px;line-height:1.32;color:${tone(look.isDark ? 0.58 : 0.54)};-webkit-line-clamp:1}`,
    `<div class="head"><h1 class="cut">${escape(title)}</h1>${movement ? `<h2 class="cut">${escape(movement)}</h2>` : ""}</div>
${artists || record ? `<div class="foot">${artists ? `<p class="artists cut">${escape(artists)}</p>` : ""}${record ? `<p class="album cut">${escape(record)}</p>` : ""}</div>` : ""}`,
  );
}

/** One of several recordings to choose from. */
export function offerPicture({ number, title, about }: Offered, look: Look) {
  const tone = look.isDark ? white : ink;
  return draw(
    TILE,
    look,
    `h1{font-size:12.5px;font-weight:600;line-height:1.24;letter-spacing:-.01em;-webkit-line-clamp:4;flex:none}
b{margin-right:5px;font-size:10.5px;font-weight:600;color:${tone(0.6)}}
p{margin-top:3px;font-size:10.5px;line-height:1.3;color:${tone(look.isDark ? 0.76 : 0.68)};-webkit-line-clamp:3}`,
    `<h1 class="cut"><b>${number}</b>${escape(title)}</h1>${about ? `<p class="cut">${escape(about)}</p>` : ""}`,
  );
}
