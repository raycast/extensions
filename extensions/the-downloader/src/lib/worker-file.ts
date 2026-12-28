import path from "node:path";

// Downloads go on after the command that started them is closed, so a process of their own does them: Raycast's Node
// running one of the extension's built files. That file is the background command's (see src/check-follows.ts), so
// `ray build` makes it from the source like any other, and nothing built is kept in the repository.

/** Set for that process: the file then does downloads instead of being a command. */
const WORKER_ENV = "THE_DOWNLOADER_WORKER";

export const isWorker = () => process.env[WORKER_ENV] === "1";

export const workerEnv = (): NodeJS.ProcessEnv => ({ ...process.env, [WORKER_ENV]: "1" });

/** The file a worker runs. Raycast keeps the built commands next to the assets folder. */
export const workerFile = (assetsPath: string) => path.join(path.dirname(assetsPath), "check-follows.js");
