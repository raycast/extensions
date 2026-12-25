import { execFile } from "child_process";
import { constants } from "fs";
import fs from "fs/promises";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export class PdfPasswordRequiredError extends Error {}

export async function isPdfEncrypted(inputPath: string, qpdfPath: string): Promise<boolean> {
  try {
    await execFileAsync(qpdfPath, ["--is-encrypted", inputPath], { windowsHide: true });
    return true;
  } catch (error) {
    const result = error as { code?: number; stdout?: string; stderr?: string };
    // qpdf uses exit code 2 with no diagnostic for an unencrypted PDF.
    // Actual read/parse failures also use code 2, but include a diagnostic.
    if (result.code === 2 && !result.stdout?.trim() && !result.stderr?.trim()) return false;
    throw new Error(
      `Could not inspect ${path.basename(inputPath)}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function tryDecryptWithPassword(
  qpdfPath: string,
  inputPath: string,
  outputPath: string,
  password?: string,
): Promise<Error | null> {
  const args =
    password === undefined
      ? ["--warning-exit-0", "--decrypt", inputPath, outputPath]
      : ["--warning-exit-0", "--password-file=-", "--decrypt", inputPath, outputPath];

  try {
    await new Promise<void>((resolve, reject) => {
      const child = execFile(
        qpdfPath,
        args,
        { maxBuffer: 10 * 1024 * 1024, windowsHide: true },
        (error, _stdout, stderr) => {
          if (error) {
            const diagnostic = stderr.trim();
            if (error.code === 2 && /: invalid password$/i.test(diagnostic)) {
              reject(new PdfPasswordRequiredError(`Could not unlock PDF: ${diagnostic}`));
            } else {
              reject(new Error(diagnostic || error.message));
            }
          } else {
            resolve();
          }
        },
      );

      // qpdf may exit before reading stdin (e.g. an unreadable input file).
      child.stdin?.on("error", () => undefined);
      if (password !== undefined) {
        child.stdin?.end(`${password}\n`);
      } else {
        child.stdin?.end();
      }
    });
    return null;
  } catch (error) {
    await fs.unlink(outputPath).catch(() => undefined);
    return error instanceof Error ? error : new Error(String(error));
  }
}

/** Returns the index of the saved password used, or undefined if the empty password worked. */
export async function unlockPdf(
  inputPath: string,
  outputPath: string,
  passwords: string[],
  qpdfPath: string,
): Promise<number | undefined> {
  const tempDirectory = await fs.mkdtemp(path.join(path.dirname(inputPath), ".unlock-pdf-"));
  const tempPath = path.join(tempDirectory, "unlocked.pdf");
  const attempts = [undefined, ...passwords];
  let lastError: Error | undefined;

  try {
    for (const [attempt, password] of attempts.entries()) {
      const error = await tryDecryptWithPassword(qpdfPath, inputPath, tempPath, password);
      if (!error) {
        const passwordIndex = attempt === 0 ? undefined : attempt - 1;
        if (path.resolve(inputPath) === path.resolve(outputPath)) {
          // A blank suffix opts into keeping the original filename. Replace it
          // only after successful decryption, on the same filesystem.
          const { mode } = await fs.stat(inputPath);
          await fs.chmod(tempPath, mode);
          await fs.rename(tempPath, outputPath);
          return passwordIndex;
        }
        if (process.platform !== "win32") await fs.chmod(tempPath, 0o600);
        try {
          await fs.copyFile(tempPath, outputPath, constants.COPYFILE_EXCL);
        } catch (copyError) {
          if ((copyError as NodeJS.ErrnoException).code === "EEXIST") {
            throw new Error(`${path.basename(outputPath)} already exists. Rename or remove it before trying again.`);
          }
          throw copyError;
        }
        return passwordIndex;
      }
      lastError = error;
    }
    if (lastError instanceof PdfPasswordRequiredError) throw lastError;
    throw new Error(lastError ? `Could not unlock PDF: ${lastError.message}` : "None of the saved passwords matched");
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true });
  }
}
