// Long kaomoji get a smaller font so they fit (combining marks don't take up width).
function getSvgWithKaomoji(kaomoji: string, dark = false) {
  const text = kaomoji.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fontSize = Math.min(18, 140 / [...kaomoji.replace(/\p{M}/gu, "")].length);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="50" dominant-baseline="middle" text-anchor="middle" font-size="${fontSize}" fill="${dark ? "#fff" : "#000"}">${text}</text></svg>`;
}

export function getBase64SvgUrl(kaomoji: string, dark = false) {
  return "data:image/svg+xml;base64," + Buffer.from(getSvgWithKaomoji(kaomoji, dark)).toString("base64");
}
