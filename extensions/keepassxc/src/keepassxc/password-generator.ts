import { execKeepassxcCli } from "./cli";

/** The options of the password generator */
interface GeneratorOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  numbers: boolean;
  special: boolean;
  /** Whether to exclude the characters looking alike (e.g. `l` and `1`) */
  excludeSimilar: boolean;
  /** The characters to exclude */
  exclude: string;
}

/** The options of `keepassxc-cli generate` by default */
const DEFAULT_GENERATOR_OPTIONS: GeneratorOptions = {
  length: 32,
  lower: true,
  upper: true,
  numbers: true,
  special: false,
  excludeSimilar: false,
  exclude: "",
};

/**
 * Generates a password with KeePassXC's generator, with at least one character of each selected class
 *
 * @param options - The options of the generator
 * @returns The password. Rejects if no password can be generated with the options
 */
const generatePassword = (options: GeneratorOptions): Promise<string> =>
  execKeepassxcCli(
    [
      "generate",
      "-L",
      String(options.length),
      ...(options.lower ? ["-l"] : []),
      ...(options.upper ? ["-U"] : []),
      ...(options.numbers ? ["-n"] : []),
      ...(options.special ? ["-s"] : []),
      ...(options.excludeSimilar ? ["--exclude-similar"] : []),
      ...(options.exclude ? ["-x", options.exclude] : []),
      "--every-group",
    ],
    [],
  );

export type { GeneratorOptions };
export { DEFAULT_GENERATOR_OPTIONS, generatePassword };
