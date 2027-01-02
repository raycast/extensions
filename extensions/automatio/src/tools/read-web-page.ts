import { getClient } from "../lib/automatio";
import { toWebAddress } from "../lib/client";

/** Enough for a long article; more would push the rest of the conversation out. */
const MAX_CHARACTERS = 60_000;

type Input = {
  /** The full address of a public web page, for example "https://example.com/article". */
  url: string;
};

export default async function (input: Input) {
  const url = toWebAddress(input.url);
  if (!url) throw new Error("This needs the address of a public web page, without an email address or a login in it.");
  const { title, content } = await getClient().readPage(url);
  return { url, title, content: content.slice(0, MAX_CHARACTERS), truncated: content.length > MAX_CHARACTERS };
}
