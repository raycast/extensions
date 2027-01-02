const DAY = 86400000;

export function countdowns(now = new Date()) {
  const y = now.getFullYear();
  let xmas = new Date(y, 11, 25);
  if (now.getMonth() === 11 && now.getDate() > 25) xmas = new Date(y + 1, 11, 25);
  const isXmas = now.getMonth() === 11 && now.getDate() === 25;
  const toXmas = Math.ceil((xmas.getTime() - now.getTime()) / DAY);
  const ny = new Date(y + 1, 0, 1);
  const toNyMs = ny.getTime() - now.getTime();
  return { isXmas, toXmas, toNy: Math.ceil(toNyMs / DAY), toNyMs };
}

export const JOKES = [
  "What do snowmen eat for breakfast? Frosted flakes!",
  "Why was the Christmas tree bad at knitting? It kept dropping its needles.",
  "What do you call a snowman in July? A puddle.",
  "What kind of music do elves like best? Wrap music!",
  "What do you get if you cross a bell with a skunk? Jingle smells.",
  'What did one snowman say to the other? "Do you smell carrots?"',
  "What kind of photos do elves take? Elfies!",
  "What falls in winter but never gets hurt? Snow.",
  "Why did the gingerbread cookie go to the doctor? It was feeling crummy.",
  "How do snowmen get around? They ride an icicle.",
  "What do you call an old snowman? Water.",
  "Why are Christmas trees so fond of the past? Because the present is beneath them.",
];

export const jokeOfTheDay = (d = new Date()) =>
  JOKES[(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) % JOKES.length];
