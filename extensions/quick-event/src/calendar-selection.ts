export function extractCalendar(query: string) {
  const match = query.match(/\s+in\s+(['"‘“])(.+?)(['"’”])\s+calendar\s*$/i);
  if (!match || !["''", '""', '‘’', '“”'].includes(match[1] + match[3])) return { query };
  return { query: query.slice(0, match.index).trim(), calendarName: match[2].trim() };
}

export function calendarChoices(names: string[], requested?: string) {
  const choices = names.map((name, index) => ({ name: name.trim(), index })).filter((item) => item.name);
  if (requested === undefined) return choices;
  const matches = choices.filter(({ name }) => name.toLowerCase() === requested.toLowerCase());
  if (matches.length !== 1) return [];
  return [matches[0], ...choices.filter((item) => item !== matches[0])];
}
