export const safeMarkdown = (text: string) =>
  text.replace(/[\\`*_{}[\]()<>#|!~$&]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\s*\n\s*/g, " ");
