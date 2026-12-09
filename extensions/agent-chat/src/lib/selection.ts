export type ApplicationIdentity = { path: string; bundleId?: string };
export type SelectionSnapshot = { text: string; app?: ApplicationIdentity };
type SelectionPort = {
  activeApplication(): Promise<ApplicationIdentity | undefined>;
  selectedText(): Promise<string | undefined>;
  paste(text: string): Promise<void>;
};

function sameApp(
  first: ApplicationIdentity | undefined,
  second: ApplicationIdentity | undefined,
): boolean {
  return Boolean(
    first &&
    second &&
    first.path === second.path &&
    first.bundleId === second.bundleId,
  );
}

// Capture and replacement use the same port. Tests exercise selection races without
// ever reading the user's clipboard or pasting into a real application.
export function createSelectionService(port: SelectionPort) {
  async function capture(): Promise<SelectionSnapshot | undefined> {
    const before = await port.activeApplication().catch(() => undefined);
    const text = await port.selectedText().catch(() => undefined);
    if (!text?.trim()) return undefined;
    const after = await port.activeApplication().catch(() => undefined);
    // If the app visibly changed during capture, do not use that selection at all.
    if (before && after && !sameApp(before, after)) return undefined;
    return { text, app: sameApp(before, after) ? before : undefined };
  }

  async function replace(
    snapshot: SelectionSnapshot,
    answer: string,
    isActive: () => boolean,
  ): Promise<void> {
    if (!snapshot.app)
      throw new Error(
        "Could not identify the original app. Use Paste Response manually.",
      );
    if (!answer.trim()) throw new Error("No replacement text was generated.");
    if (!isActive()) throw new Error("Replacement cancelled.");
    const current = await capture();
    if (
      !current ||
      !sameApp(snapshot.app, current.app) ||
      current.text !== snapshot.text
    )
      throw new Error(
        "The original app or selected text changed. No text was replaced.",
      );
    if (!isActive()) throw new Error("Replacement cancelled.");
    await port.paste(answer);
  }
  return { capture, replace };
}
