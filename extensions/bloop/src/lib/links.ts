import type { ComposeMode } from "../components/ComposeForm";

/** What Compose Email can open with, when another command launches it: a reply to or forward of an email. */
export interface ComposeContext {
  mode: ComposeMode;
  id: string;
}
