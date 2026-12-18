import { request } from "../nori";
type Input = {
  /** Exact ID from Read Player devices, including the empty string for this Mac. */
  id: string;
};
export const confirmation = async ({ id }: Input) => {
  const output = (await request("devices")).find((d) => d.id === id);
  if (!output) throw new Error("Output no longer available.");
  return { message: "Move playback to " + output.title + "?" };
};
export default async function pickOutput({ id }: Input) {
  return request("output", { id });
}
