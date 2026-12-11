import { randomBytes as cryptoRandomBytes } from "node:crypto";
import { LOWERCASE, NUMBERS, UPPERCASE, poolAfterExclusions } from "./charset";
import { PasswordGenerationError, RandomSourceError } from "./generate";
import { randomBelow, type RandomBelow } from "./policy-sample";
import { log2 } from "./strength";
import { type RecoveryConfig } from "./types";

export const RECOVERY_GUIDANCE =
  "These are local candidate codes for an application you control. They are not registered with an account provider.";

export const RECOVERY_BATCH_GUIDANCE =
  "An account that accepts any one of these codes is not protected by the combined entropy of the batch. Its guessing resistance depends on the size of one code, how many codes are valid at once, and the verifier's rate limits and invalidation.";

export type RecoveryCode = {
  id: string;
  code: string;
  rank: bigint;
};

export type RecoveryBatch = {
  codes: RecoveryCode[];
  perCodeEntropyBits: number;
  batchEntropyBits: number;
  unique: boolean;
  space: bigint;
  alphabetSize: number;
  bodyLength: number;
};

export function recoveryAlphabet(
  config: Pick<RecoveryConfig, "uppercase" | "lowercase" | "digits" | "excludeAmbiguous">,
): string {
  const options = { excludeAmbiguous: config.excludeAmbiguous, excludedCharacters: "" };
  const parts = [
    config.uppercase ? poolAfterExclusions(UPPERCASE, options) : "",
    config.lowercase ? poolAfterExclusions(LOWERCASE, options) : "",
    config.digits ? poolAfterExclusions(NUMBERS, options) : "",
  ];
  const seen = new Set<string>();
  let alphabet = "";
  for (const character of parts.join("")) {
    if (seen.has(character)) {
      continue;
    }
    seen.add(character);
    alphabet += character;
  }
  return alphabet;
}

export function recoveryBodyLength(config: Pick<RecoveryConfig, "groups" | "groupLength">): number {
  return config.groups * config.groupLength;
}

export function recoverySpace(alphabetSize: number, bodyLength: number): bigint {
  if (alphabetSize < 1 || bodyLength < 1) {
    return 0n;
  }
  return BigInt(alphabetSize) ** BigInt(bodyLength);
}

export function recoveryCodeEntropyBits(alphabetSize: number, bodyLength: number): number {
  if (alphabetSize < 2 || bodyLength < 1) {
    return 0;
  }
  return bodyLength * Math.log2(alphabetSize);
}

export function recoveryBatchEntropyBits(space: bigint, count: number, unique: boolean, perCodeBits: number): number {
  if (count < 1 || space <= 0n) {
    return 0;
  }
  if (!unique) {
    return count * perCodeBits;
  }
  let bits = 0;
  for (let index = 0; index < count; index += 1) {
    const term = space - BigInt(index);
    if (term <= 0n) {
      return 0;
    }
    bits += log2(term);
  }
  return bits;
}

function compareBigint(left: bigint, right: bigint): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function rankFromIndex(index: bigint, sortedTaken: readonly bigint[]): bigint {
  let rank = index;
  for (const taken of sortedTaken) {
    if (taken > rank) {
      break;
    }
    rank += 1n;
  }
  return rank;
}

export function sampleUniqueRanks(
  space: bigint,
  count: number,
  excluded: readonly bigint[],
  drawBelow: RandomBelow,
): bigint[] {
  if (space <= 0n || count < 0) {
    throw new PasswordGenerationError(0);
  }
  const chosen = [...new Set(excluded)].sort(compareBigint);
  if (chosen.some((rank) => rank < 0n || rank >= space)) {
    throw new PasswordGenerationError(0);
  }
  const ranks: bigint[] = [];
  for (let index = 0; index < count; index += 1) {
    const available = space - BigInt(chosen.length);
    if (available <= 0n) {
      throw new PasswordGenerationError(0);
    }
    const draw = drawBelow(available);
    if (typeof draw !== "bigint" || draw < 0n || draw >= available) {
      throw new RandomSourceError();
    }
    const rank = rankFromIndex(draw, chosen);
    if (rank < 0n || rank >= space || chosen.includes(rank)) {
      throw new PasswordGenerationError(0);
    }
    chosen.push(rank);
    chosen.sort(compareBigint);
    ranks.push(rank);
  }
  return ranks;
}

export function encodeRank(rank: bigint, alphabet: string, length: number): string {
  const base = BigInt(alphabet.length);
  if (base < 2n || length < 1 || rank < 0n) {
    throw new PasswordGenerationError(0);
  }
  const characters: string[] = [];
  let value = rank;
  for (let index = 0; index < length; index += 1) {
    const digit = value % base;
    characters.push(alphabet[Number(digit)] ?? "");
    value /= base;
  }
  if (value !== 0n) {
    throw new PasswordGenerationError(0);
  }
  return characters.reverse().join("");
}

export function groupRecoveryBody(body: string, groupLength: number, separator: string): string {
  const parts: string[] = [];
  for (let index = 0; index < body.length; index += groupLength) {
    parts.push(body.slice(index, index + groupLength));
  }
  return parts.join(separator);
}

export function recoverySeparatorError(separator: string, alphabet: string): string | undefined {
  if (separator === "-" || separator === " " || separator === "") {
    return undefined;
  }
  const points = [...separator];
  if (points.length < 1 || points.length > 4) {
    return "Use a separator of 1 to 4 characters, or choose hyphen, space, or none.";
  }
  if (points.some((character) => /\p{Cc}|\p{Cf}|\p{Cs}|\p{Co}/u.test(character))) {
    return "The separator contains a character that cannot be used.";
  }
  if (points.some((character) => alphabet.includes(character))) {
    return "The separator uses a character from the code alphabet, so code boundaries would be ambiguous.";
  }
  return undefined;
}

function codeFromRank(rank: bigint, alphabet: string, config: RecoveryConfig): string {
  const body = encodeRank(rank, alphabet, recoveryBodyLength(config));
  return groupRecoveryBody(body, config.groupLength, config.separator);
}

export function createRecoveryBatch(
  config: RecoveryConfig,
  options: { randomBelow?: RandomBelow; nextId?: () => string } = {},
): RecoveryBatch {
  const alphabet = recoveryAlphabet(config);
  const bodyLength = recoveryBodyLength(config);
  const space = recoverySpace(alphabet.length, bodyLength);
  const perCodeEntropyBits = recoveryCodeEntropyBits(alphabet.length, bodyLength);
  if (alphabet.length < 2 || space <= 0n) {
    throw new PasswordGenerationError(0);
  }
  if (config.unique && BigInt(config.count) > space) {
    throw new PasswordGenerationError(0);
  }
  const drawBelow = options.randomBelow ?? ((limit: bigint) => randomBelow(limit, cryptoRandomBytes));
  const nextId = options.nextId ?? (() => crypto.randomUUID());
  const ranks = config.unique
    ? sampleUniqueRanks(space, config.count, [], drawBelow)
    : Array.from({ length: config.count }, () => {
        const rank = drawBelow(space);
        if (rank < 0n || rank >= space) {
          throw new RandomSourceError();
        }
        return rank;
      });
  return {
    codes: ranks.map((rank) => ({ id: nextId(), code: codeFromRank(rank, alphabet, config), rank })),
    perCodeEntropyBits,
    batchEntropyBits: recoveryBatchEntropyBits(space, config.count, config.unique, perCodeEntropyBits),
    unique: config.unique,
    space,
    alphabetSize: alphabet.length,
    bodyLength,
  };
}

export function regenerateRecoveryCodes(
  batch: RecoveryBatch,
  config: RecoveryConfig,
  ids: readonly string[],
  options: { randomBelow?: RandomBelow } = {},
): RecoveryBatch | null {
  const selected = new Set(ids);
  if ([...selected].some((id) => !batch.codes.some((code) => code.id === id))) {
    return null;
  }
  const alphabet = recoveryAlphabet(config);
  const space = recoverySpace(alphabet.length, recoveryBodyLength(config));
  if (alphabet.length < 2 || space !== batch.space) {
    return null;
  }
  const drawBelow = options.randomBelow ?? ((limit: bigint) => randomBelow(limit, cryptoRandomBytes));
  const retained = batch.codes.filter((code) => !selected.has(code.id));
  let replacement: bigint[];
  if (config.unique) {
    try {
      replacement = sampleUniqueRanks(
        space,
        selected.size,
        retained.map((code) => code.rank),
        drawBelow,
      );
    } catch {
      return null;
    }
  } else {
    replacement = Array.from({ length: selected.size }, () => drawBelow(space));
  }
  let cursor = 0;
  const codes = batch.codes.map((code) => {
    if (!selected.has(code.id)) {
      return code;
    }
    const rank = replacement[cursor] ?? 0n;
    cursor += 1;
    return { ...code, rank, code: codeFromRank(rank, alphabet, config) };
  });
  return { ...batch, codes };
}
