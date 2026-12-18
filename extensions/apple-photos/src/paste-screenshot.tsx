import { pasteLatest } from "./paste-latest";

/** The newest of Photos' Screenshots, as an iPhone or an iPad takes them: a Mac's own stay in its Screenshots folder. */
export default async function Command() {
  await pasteLatest("screenshots", "screenshot");
}
