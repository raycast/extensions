/**
 * ElevenLabs Default voices that expire on December 31, 2026, and their replacements.
 * The voice preference keeps the old IDs, so saved choices stay valid and still work on free plans until they expire.
 * https://elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices
 *
 * Callum differs from that page: the ID listed there returns voice_not_found.
 */
export const REPLACEMENTS: Record<string, string> = {
  nPczCjzI2devNBz1zQrb: "8dEUmyPMdDdK91vboYih", // Brian to Sawyer
  Xb7hH8MSUJpSbSDYk0k2: "BFd5oBc2DDna33pSi4Gf", // Alice to Alicia
  pqHfZKP75CvOlQylNhV4: "FrS6cKLB1wg4WYgPa9GW", // Bill to Wyatt
  N2lVS1w4EtoT3dr4eOWO: "5OSluWlAJntR1KG2pWaB", // Callum to Callum
  IKne3meq5aSn9XLyUdCD: "jSuBIjxMKhqIfb0wCK1F", // Charlie to Baxter
  iP95p4xoKVk53GoZ742B: "AaOhDHYJ1XLZk74lXhdE", // Chris to Caleb
  onwK4e9ZLuTAKqWW03F9: "fnYMz3F5gMEDGMWcH1ex", // Daniel to Finley
  cjVigY5qzO86Huf0OWal: "l7kNoIfnJKPg7779LI2t", // Eric to Eddie
  JBFqnCBsd6RMkjVDRZzb: "6WwXjDDEMyNmFG95zycZ", // George to Eldrin
  cgSgspJ2msm6clMCkdW9: "g7LVvkPWALzPxOQbF6OE", // Jessica to Jade
  FGY2WhTYpPnrIDTdsKH5: "WQP7cQUF5aAS6Axh5yaa", // Laura to Elara
  TX3LPaxmHKxFdv7VOQHJ: "ktkP7Nsj67dw2zcplQYt", // Liam to Lawrence
  pFZP5JQG7iQjIQuC4Bku: "22N9cF8z0o7y23njdyaY", // Lily to Florence
  XrExE9yKIg1WjnnlVkGX: "QtY3JBOUKEB5xzrRfOKc", // Matilda to Maisie
  SAz9YHcvj6GT2YYXdXww: "dvbL7qkNGZY1IqPGZAjM", // River to Elowen
  CwhRBWXzGAHq8TQ4Fs17: "gOupLcAkjEnguROwi4oS", // Roger to Darian
  EXAVITQu4vr4xnSDxMaL: "OZ0L6eISlOejga3XjDFt", // Sarah to Talia
  bIHbv24MWmeRgasZH58o: "7QN34D2r3hCNwbOYIeK0", // Will to Warren
};

// ElevenLabs gives the day but no time, so switch when December 31 starts in UTC.
export const EXPIRY = Date.UTC(2026, 11, 31);

export function replaceExpiredVoice(voiceId: string, now = Date.now()): string {
  return now < EXPIRY ? voiceId : (REPLACEMENTS[voiceId] ?? voiceId);
}
