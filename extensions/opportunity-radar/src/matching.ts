import { Story, Source } from "./stories";

export type Feed = {
  description?: string;
  // Earlier releases saved structured filters. Keep them for unchanged legacy schedules.
  intent?: string;
  cron?: string;
  timezone?: string;
  id: string;
  name: string;
  products?: string[];
  terms?: string[];
  sources: Source[];
};

// Shared boilerplate or a product name alone doesn't imply the same problem.
const common = new Set(
  "about across after again also alternative alternatives anyone before better built code create different does every feature find from getting have into just looking make more need only other please request same should some support that their there these they this tired tool using want what when which will with would your".split(
    " ",
  ),
);

const vocabulary = new WeakMap<Story, Set<string>>();

function discussionTerms(post: Story) {
  const cached = vocabulary.get(post);
  if (cached) return cached;
  const words = (text: string) =>
    text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  const product = new Set(words(post.product ?? ""));
  const terms = new Set(
    words(post.headline).filter(
      (word) => !common.has(word) && !product.has(word),
    ),
  );
  vocabulary.set(post, terms);
  return terms;
}

export type RelatedPost = { post: Story; overlap: string[] };

export function related(seed: Story, pool: Story[]): RelatedPost[] {
  if (seed.channel === "repos" || seed.channel === "launches") return [];
  const terms = discussionTerms(seed);
  if (terms.size < 2) return [];
  return pool
    .flatMap((post) => {
      if (
        post.id === seed.id ||
        post.url === seed.url ||
        post.channel === "repos" ||
        post.channel === "launches"
      )
        return [];
      const overlap = [...discussionTerms(post)].filter(
        (word) =>
          terms.has(word) ||
          terms.has(word.endsWith("s") ? word.slice(0, -1) : word + "s"),
      );
      return overlap.length >= 2 ? [{ post, overlap }] : [];
    })
    .sort((a, b) => b.overlap.length - a.overlap.length);
}
