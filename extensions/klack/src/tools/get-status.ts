import { getState } from "../lib/klack";
import type { KlackState } from "../lib/types";

export default function tool(): Promise<KlackState> {
  return getState();
}
