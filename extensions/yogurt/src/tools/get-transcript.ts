import { api } from "../lib/meetings";
type Input = {
  /** Meeting ID returned by search or list meetings. */ id: string;
};
export default async function getTranscript(input: Input) {
  return api.transcript(input.id);
}
