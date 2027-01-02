export interface Quote {
  id: string;
  text: string;
  author: string;
}

// Short excerpts from public-domain English works. Editions are listed in the README.
const entries: [id: string, text: string, author: string][] = [
  ["hamlet-readiness", "The readiness is all.", "William Shakespeare"],
  ["austen-past", "Think only of the past as its remembrance gives you pleasure.", "Jane Austen"],
  ["keats-joy", "A thing of beauty is a joy for ever.", "John Keats"],
  ["douglass-struggle", "If there is no struggle there is no progress.", "Frederick Douglass"],
  ["emerson-peace", "Nothing can bring you peace but yourself.", "Ralph Waldo Emerson"],
  ["bacon-power", "Knowledge itself is power.", "Francis Bacon"],
  ["songs-joy", "Joy and woe are woven fine.", "William Blake"],
  ["dickinson-hope", "Hope is the thing with feathers.", "Emily Dickinson"],
  ["mill-liberty", "Over himself, over his own body and mind, the individual is sovereign.", "John Stuart Mill"],
  ["tempest-dreams", "We are such stuff as dreams are made on.", "William Shakespeare"],
  ["franklin-time", "Lost time is never found again.", "Benjamin Franklin"],
  ["wilde-truth", "The truth is rarely pure and never simple.", "Oscar Wilde"],
  ["whitman-multitudes", "I am large, I contain multitudes.", "Walt Whitman"],
  ["austen-laugh", "I dearly love a laugh.", "Jane Austen"],
  ["carroll-beginning", "Begin at the beginning.", "Lewis Carroll"],
  ["shelley-winter", "If Winter comes, can Spring be far behind?", "Percy Bysshe Shelley"],
  ["thoreau-simplicity", "Simplicity, simplicity, simplicity!", "Henry David Thoreau"],
  ["dickinson-possibility", "I dwell in Possibility.", "Emily Dickinson"],
  ["bacon-reading", "Reading maketh a full man.", "Francis Bacon"],
  ["defoe-wise", "It is never too late to be wise.", "Daniel Defoe"],
  ["hamlet-wit", "Brevity is the soul of wit.", "William Shakespeare"],
  ["blake-grain", "To see a World in a Grain of Sand.", "William Blake"],
  ["swift-words", "Proper words in proper places, make the true definition of a style.", "Jonathan Swift"],
  ["epictetus-things", "Some things are in our control and others not.", "Epictetus"],
  ["dickinson-truth", "Tell all the truth but tell it slant.", "Emily Dickinson"],
  ["shakespeare-use", "How far that little candle throws his beams!", "William Shakespeare"],
  ["tennyson-ulysses", "To strive, to seek, to find, and not to yield.", "Alfred, Lord Tennyson"],
  ["emerson-inward", "Trust thyself: every heart vibrates to that iron string.", "Ralph Waldo Emerson"],
  ["dickens-wisdom", "It was the age of wisdom, it was the age of foolishness.", "Charles Dickens"],
  ["austen-pleasures", "One half of the world cannot understand the pleasures of the other.", "Jane Austen"],
  ["whitman-day", "Every hour of the light and dark is a miracle.", "Walt Whitman"],
  ["twain-moral", "When in doubt, tell the truth.", "Mark Twain"],
];

export const quotes: readonly Quote[] = entries.map(([id, text, author]) => ({ id, text, author }));

export function localDay(date = new Date()): number {
  // Convert the local calendar date to a day index without counting DST as a change in day length.
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

function dailyQuote(day: number): Quote {
  const index = ((day % quotes.length) + quotes.length) % quotes.length;
  return quotes[index];
}

export function currentQuote(day: number, storedSelection?: string): Quote {
  const prefix = `${day}:`;
  if (storedSelection?.startsWith(prefix)) {
    const selected = quotes.find((quote) => quote.id === storedSelection.slice(prefix.length));
    if (selected) return selected;
  }
  return dailyQuote(day);
}

export function anotherQuote(day: number, previous: Quote): Quote {
  // Exclude tomorrow's scheduled quote so tomorrow still starts with something different.
  const tomorrow = dailyQuote(day + 1);
  const alternatives = quotes.filter(({ id }) => id !== previous.id && id !== tomorrow.id);
  return alternatives[Math.floor(Math.random() * alternatives.length)];
}

export function copyText(quote: Quote): string {
  return `“${quote.text}”\n— ${quote.author}`;
}

export function quoteMarkdown(quote: Quote): string {
  return `> “${quote.text}”\n\n— ${quote.author}`;
}
