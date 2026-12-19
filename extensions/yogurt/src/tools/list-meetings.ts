import { api } from "../lib/meetings";
type Input = {
  /** Return meetings before this ISO timestamp. */ before?: string;
  /** Maximum results, from 1 to 100. */ limit?: number;
};
export default async function listMeetings(input: Input) {
  return api.recent(input.before, input.limit);
}
