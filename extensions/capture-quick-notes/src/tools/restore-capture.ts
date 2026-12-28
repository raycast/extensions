import { restoreCapture } from "../capture-cli";

type Input = {
  /** The id of the capture, as returned by the get-captures tool. */
  id: string;
};

export default async function (input: Input) {
  return await restoreCapture(input.id);
}
