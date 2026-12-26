import fs from "fs";
import { mkdir } from "fs/promises";
import os from "os";
import path from "path";
import { pipeline } from "stream/promises";

import yauzl from "yauzl";

export interface ParsedUrl {
  owner: string;
  repo: string;
  type: "tree" | "blob" | "root";
  ref?: string; // branch or commit
  path?: string;
}

export function parseGitHubUrl(urlStr: string, branches: string[] = []): ParsedUrl {
  const [owner, repo, type, first, ...rest] = new URL(urlStr).pathname.split("/").filter(Boolean);
  if (type !== "tree" && type !== "blob") return { owner, repo, type: "root" };
  if (!first) throw new Error("Missing branch or commit in GitHub URL");

  const tail = [first, ...rest].map(decodeURIComponent).join("/");
  const ref = branches.find((branch) => tail === branch || tail.startsWith(`${branch}/`)) ?? decodeURIComponent(first);
  const filePath = tail.slice(ref.length + 1);
  if (type === "blob" && !filePath) throw new Error("Missing file path in GitHub URL");
  // An encoded slash (%2F) decodes into an extra segment, so `..%2F..` would climb out of the contents API path.
  if (filePath && filePath.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error("Invalid path in GitHub URL");
  }
  return { owner, repo, type, ref, path: filePath || undefined };
}

async function writeResponseBodyToFile(
  responseBody: ReadableStream<Uint8Array>,
  filePath: string,
  onChunk?: (value: Uint8Array) => void,
) {
  await new Promise<void>((resolve, reject) => {
    const fileStream = fs.createWriteStream(filePath);
    fileStream.on("finish", resolve);
    fileStream.on("error", reject);

    const reader = responseBody.getReader();

    void (async () => {
      try {
        let isDone = false;
        while (!isDone) {
          const { done, value } = await reader.read();
          isDone = done;

          if (value) {
            onChunk?.(value);
            if (!fileStream.write(Buffer.from(value))) {
              await new Promise<void>((resolveDrain) => fileStream.once("drain", resolveDrain));
            }
          }
        }

        fileStream.end();
      } catch (error) {
        fileStream.destroy();
        reject(error);
      }
    })();
  });
}

export async function downloadGitHubContent(
  url: string,
  destPath: string,
  token: string | null | undefined,
  onProgress: (message: string) => void,
): Promise<string> {
  let parsed = parseGitHubUrl(url);
  const { owner, repo, type } = parsed;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github.v3+json",
  };
  if (token) headers.Authorization = `token ${token}`;

  // 1. Check if Repository is accessible / private
  onProgress("Checking repository access...");
  const repoCheck = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (!repoCheck.ok) {
    if (repoCheck.status === 404) {
      throw new Error("Repository not found. Ensure you have the correct permissions.");
    }
    if (repoCheck.status === 403) {
      throw new Error("Access denied. Please check your GitHub token permissions.");
    }
    throw new Error(`GitHub API Error: ${repoCheck.statusText}`);
  }
  const repoData = (await repoCheck.json()) as { default_branch: string };
  // A GitHub URL has no delimiter between a branch such as feature/search and the directory path.
  if (parsed.ref && parsed.path && parsed.ref !== repoData.default_branch && !/^[a-f\d]{40}$/i.test(parsed.ref)) {
    const prefix = encodeURIComponent(parsed.ref);
    const matches = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/matching-refs/heads/${prefix}/`, {
      headers,
    });
    if (!matches.ok) throw new Error(`Failed to resolve branch: ${matches.statusText}`);
    const refs = (await matches.json()) as { ref: string }[];
    parsed = parseGitHubUrl(
      url,
      refs.map(({ ref }) => ref.slice("refs/heads/".length)),
    );
  }
  const ref = encodeURIComponent(parsed.ref ?? repoData.default_branch ?? "main");
  const targetPath = parsed.path;

  // 2. Handle Single File Download (Blob)
  if (type === "blob" && targetPath) {
    const fileName = path.basename(targetPath);
    const finalDest = path.join(destPath, fileName);

    onProgress(`Downloading file: ${fileName}...`);

    const encodedPath = targetPath.split("/").map(encodeURIComponent).join("/");
    const rawUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${ref}`;
    const fileHeaders = { ...headers, Accept: "application/vnd.github.v3.raw" };

    const response = await fetch(rawUrl, { headers: fileHeaders });

    if (!response.ok) {
      throw new Error(`Failed to download file: ${response.statusText}`);
    }

    if (!response.body) throw new Error("Empty response body");
    await writeResponseBodyToFile(response.body, finalDest);

    return finalDest;
  }

  // 3. Handle Directory/Root Download (Tree) via Zip
  onProgress("Downloading archive...");

  const zipUrl = `https://api.github.com/repos/${owner}/${repo}/zipball/${ref}`;
  const tempDir = os.tmpdir();
  const safeRepo = repo.replace(/[^a-zA-Z0-9._-]/g, "_");
  const tempFile = path.join(tempDir, `${safeRepo}-${Date.now()}.zip`);

  try {
    const response = await fetch(zipUrl, { headers });
    if (!response.ok) {
      throw new Error(`Failed to download archive: ${response.statusText}`);
    }

    if (!response.body) throw new Error("Empty response body");
    const responseBody = response.body;
    const archiveSizeBytes = Number(response.headers.get("content-length")) || undefined;
    const archiveSizeMB = archiveSizeBytes ? (archiveSizeBytes / (1024 * 1024)).toFixed(1) : undefined;

    let downloadedBytes = 0;
    await writeResponseBodyToFile(responseBody, tempFile, (value) => {
      downloadedBytes += value.length;
      const downloadedMB = (downloadedBytes / (1024 * 1024)).toFixed(1);

      let progressMsg = `Downloading... ${downloadedMB} MB`;
      if (archiveSizeBytes && archiveSizeMB) {
        const percent = Math.min(Math.round((downloadedBytes / archiveSizeBytes) * 100), 100);
        progressMsg += ` / ${archiveSizeMB} MB (${percent}%)`;
      }

      onProgress(progressMsg);
    });

    // 4. Extract
    onProgress("Extracting files...");

    const folderName = targetPath ? path.basename(targetPath) : repo;
    const finalDest = path.join(destPath, folderName);

    await mkdir(finalDest, { recursive: true });

    await new Promise<void>((resolve, reject) => {
      yauzl.open(tempFile, { lazyEntries: true }, (err, zipfile) => {
        if (err) return reject(err);

        let extractedCount = 0;
        let rootFolder = "";

        zipfile.readEntry();

        zipfile.on("entry", (entry) => {
          if (!rootFolder) {
            rootFolder = entry.fileName.split("/")[0] + "/";
          }

          const prefix = targetPath ? `${rootFolder}${targetPath}/` : rootFolder;

          if (entry.fileName.endsWith("/")) {
            zipfile.readEntry();
          } else {
            if (entry.fileName.startsWith(prefix)) {
              const relativePath = entry.fileName.substring(prefix.length);
              const entryDest = path.join(finalDest, relativePath);

              if (!entryDest.startsWith(finalDest + path.sep)) {
                zipfile.readEntry();
                return;
              }

              const entryDir = path.dirname(entryDest);

              mkdir(entryDir, { recursive: true })
                .then(() => {
                  zipfile.openReadStream(entry, (err, readStream) => {
                    if (err) return reject(err);
                    const writeStream = fs.createWriteStream(entryDest);
                    pipeline(readStream, writeStream)
                      .then(() => {
                        extractedCount++;
                        zipfile.readEntry();
                      })
                      .catch(reject);
                  });
                })
                .catch(reject);
            } else {
              zipfile.readEntry();
            }
          }
        });

        zipfile.on("end", () => {
          if (extractedCount === 0) {
            reject(new Error(`No files found in '${targetPath || "repository"}'`));
          } else {
            resolve();
          }
        });

        zipfile.on("error", reject);
      });
    });

    return finalDest;
  } finally {
    if (fs.existsSync(tempFile)) {
      fs.unlinkSync(tempFile);
    }
  }
}
