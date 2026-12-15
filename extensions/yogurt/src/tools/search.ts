import { api } from "../lib/meetings";
type Input = {
  /** Words to find in meeting titles, notes, and transcripts. */ query: string;
  /** Maximum results, from 1 to 100. */ limit?: number;
};
export default async function search(input: Input) {
  return api.search(input.query, input.limit);
}
