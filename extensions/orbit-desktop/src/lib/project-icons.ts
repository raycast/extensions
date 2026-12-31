const colours = [
  ["#fee2e2", "#991b1b", "#450a0a", "#fecaca"],
  ["#ffedd5", "#9a3412", "#431407", "#fed7aa"],
  ["#fef3c7", "#92400e", "#451a03", "#fde68a"],
  ["#d1fae5", "#065f46", "#022c22", "#a7f3d0"],
  ["#ccfbf1", "#115e59", "#042f2e", "#99f6e4"],
  ["#e0f2fe", "#075985", "#082f49", "#bae6fd"],
  ["#ede9fe", "#5b21b6", "#2e1065", "#ddd6fe"],
  ["#fce7f3", "#9d174d", "#500724", "#fbcfe8"],
];

export function projectInitials(name: string): { light: string; dark: string } {
  const trimmed = name.trim();
  const initial =
    Array.from(
      (trimmed.match(/[\p{L}\p{N}]/u)?.[0] ?? trimmed).toLocaleUpperCase(),
    )[0] ?? "?";
  const escaped = initial.replace(
    /[<>&"']/g,
    (character) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[character]!,
  );
  let seed = 0;
  for (const character of trimmed)
    seed = (Math.imul(seed, 31) + character.codePointAt(0)!) >>> 0;
  const [background, foreground, darkBackground, darkForeground] =
    colours[seed % colours.length];

  function image(background: string, foreground: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${background}"/><text x="32" y="43" text-anchor="middle" font-family="-apple-system,Helvetica,Arial,sans-serif" font-size="36" font-weight="500" fill="${foreground}">${escaped}</text></svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  }

  return {
    light: image(background, foreground),
    dark: image(darkBackground, darkForeground),
  };
}
