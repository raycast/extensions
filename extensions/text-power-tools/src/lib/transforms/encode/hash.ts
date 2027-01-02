import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCount } from "../../params";
import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../../types";
import { mapEachLinePreserveEol } from "./shared";

export type HashAlgorithm = "md5" | "sha1" | "sha224" | "sha256" | "sha384" | "sha512";
export type HashMode = "whole" | "eachLine" | "random" | "file";
export type HashOutputFormat = "hexLower" | "hexUpper" | "base64";

const FILE_READ_CHUNK_BYTES = 64 * 1024;

function normalizeFilePath(raw: string): string {
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (trimmed.startsWith("file://")) {
    return fileURLToPath(trimmed);
  }
  return resolve(trimmed);
}

function hashSingleFile(rawPath: string, algorithm: HashAlgorithm, outputFormat: HashOutputFormat): string {
  const filePath = normalizeFilePath(rawPath);
  if (!existsSync(filePath)) {
    throw new Error(`File not found: "${filePath}"`);
  }
  const stat = statSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`Path is not a file: "${filePath}"`);
  }
  const hash = createHash(algorithm);
  const buffer = Buffer.allocUnsafe(FILE_READ_CHUNK_BYTES);
  const fd = openSync(filePath, "r");
  try {
    let bytesRead: number;
    while ((bytesRead = readSync(fd, buffer, 0, FILE_READ_CHUNK_BYTES, null)) > 0) {
      hash.update(bytesRead === FILE_READ_CHUNK_BYTES ? buffer : buffer.subarray(0, bytesRead));
    }
  } finally {
    closeSync(fd);
  }
  return formatDigest(hash, outputFormat);
}

function formatDigest(hash: ReturnType<typeof createHash>, outputFormat: HashOutputFormat): string {
  switch (outputFormat) {
    case "hexUpper":
      return hash.digest("hex").toUpperCase();
    case "base64":
      return hash.digest("base64");
    case "hexLower":
    default:
      return hash.digest("hex");
  }
}

export function hashText(
  input: string,
  algorithm: HashAlgorithm,
  mode: HashMode,
  rawCount?: string,
  outputFormat: HashOutputFormat = "hexLower",
): string {
  if (mode === "random") {
    const count = parseCount(rawCount, 5);
    const lines: string[] = [];
    for (let i = 0; i < count; i++) {
      lines.push(formatDigest(createHash(algorithm).update(randomBytes(32)), outputFormat));
    }
    return joinLines(lines);
  }
  if (mode === "file") {
    const paths = splitLinesPreserveEmpty(input.replace(/\r\n/g, "\n")).filter((line) => line.trim() !== "");
    if (paths.length === 0) {
      throw new Error("Please provide a local file path to hash.");
    }
    return joinLines(paths.map((p) => hashSingleFile(p, algorithm, outputFormat)));
  }
  if (mode === "eachLine") {
    return mapEachLinePreserveEol(input, (line) =>
      formatDigest(createHash(algorithm).update(line, "utf8"), outputFormat),
    );
  }
  return formatDigest(createHash(algorithm).update(input, "utf8"), outputFormat);
}

export function hashTextWithVerification(
  input: string,
  algorithm: HashAlgorithm,
  mode: HashMode,
  rawCount?: string,
  outputFormat: HashOutputFormat = "hexLower",
  expectedHash?: string,
): ExecutionResult {
  const output = hashText(input, algorithm, mode, rawCount, outputFormat);
  const expected = expectedHash?.trim().toLowerCase() ?? "";
  if (expected === "") {
    return { output };
  }
  if (mode === "random") {
    const detail = "Expected hash verification skipped for random hashes.";
    return { output, warning: detail, report: detail };
  }
  if (mode === "eachLine" || (mode === "file" && output.includes("\n"))) {
    const lines = splitLinesPreserveEmpty(output.replace(/\r\n/g, "\n"));
    const matches = lines
      .map((line, idx) => (line.trim().toLowerCase() === expected ? idx + 1 : -1))
      .filter((n) => n > 0);
    if (matches.length > 0) {
      const detail = `Hash MATCH on line${matches.length === 1 ? "" : "s"} ${matches.join(", ")} (${algorithm.toUpperCase()}).`;
      return { output, message: detail, report: detail };
    }
    const detail = `Hash MISMATCH: no line matched expected ${algorithm.toUpperCase()} digest.`;
    return { output, message: detail, warning: detail, report: detail };
  }
  const actual = output.trim().toLowerCase();
  if (actual === expected) {
    const detail = `Hash MATCH (${algorithm.toUpperCase()}).`;
    return { output, message: detail, report: detail };
  }
  const detail = `Hash MISMATCH: computed ${algorithm.toUpperCase()} digest does not match expected hash.`;
  return { output, message: detail, warning: detail, report: detail };
}
