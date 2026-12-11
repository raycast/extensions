export const CLIPBOARD_EXPIRATION_SECONDS = [0, 15, 30, 60, 120, 300] as const;

export function concealedCopyOptions(): { concealed: true } {
  return { concealed: true };
}

export function clipboardExpirationCapability(): { supported: false; reason: string } {
  return {
    supported: false,
    reason:
      "Raycast does not identify a clipboard item or keep a command alive after it closes, so delayed clearing cannot be guaranteed.",
  };
}
