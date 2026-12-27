// What timeReport.js imports from Obsidian and Plainday, as it finds it here, outside Obsidian: only the
// vault's note mark. The rest is undefined, and the methods vault.ts calls read the text themselves instead.
let mark = "";

export const setNoteMark = (to: string) => {
  mark = to;
};

export const plainday = { Settings: { get: () => ({ marks: { note: mark } }) } };

export const app = undefined;
export const getFrontMatterInfo = undefined;
export const moment = undefined;
export const Notice = undefined;
export const parseYaml = undefined;
export const Platform = undefined;
