import { api } from "../lib/meetings";
type Input = {
  /** Question to answer from meetings, up to 4000 characters. */ question: string;
};
export default async function ask(input: Input) {
  return api.ask(input.question);
}
