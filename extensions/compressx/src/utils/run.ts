import { execFile } from "child_process";

/** Runs a program without a shell, optionally writing `input` to its stdin, and resolves with stdout. */
export const run = (file: string, args: string[], input?: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = execFile(file, args, { maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(stdout);
    });
    if (input !== undefined) {
      child.stdin?.end(input);
    }
  });
