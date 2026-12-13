import { newWindow } from "./orb";
import { act } from "./run";

export default async function Command() {
  await act(newWindow, "");
}
