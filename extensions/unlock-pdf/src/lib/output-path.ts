import path from "path";

export const DEFAULT_OUTPUT_SUFFIX = "-unlocked";

export function getOutputPath(inputPath: string, suffix: string = DEFAULT_OUTPUT_SUFFIX): string {
  if ([...suffix].some((character) => character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character))) {
    throw new Error("Output Filename Suffix cannot contain path separators or invalid filename characters");
  }
  const parsedPath = path.parse(inputPath);
  return path.join(parsedPath.dir, `${parsedPath.name}${suffix}${parsedPath.ext}`);
}
