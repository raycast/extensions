// Run as its own process by folder.test.ts.
//   sync <root> <runs>   syncs the folder a few times, like the background command would
//   save <root> <name>   creates notes and edits them, like someone typing in Raycast
//   crash <root>         syncs once and dies the moment a file is to be moved to the Trash
import { exportChanges, exportPending, syncFolder } from "../../src/storage/folder";
import { transact } from "../../src/storage/store";
import { makeFolderEnv } from "./folder-env";

const [mode, root, argument] = process.argv.slice(2);

const main = async () => {
  if (mode === "crash") {
    const { env } = makeFolderEnv(root, {
      trash: async () => {
        process.exit(7);
      },
    });
    await syncFolder(env);
    return;
  }
  const { env } = makeFolderEnv(root);
  if (mode === "save") {
    for (let i = 0; i < 8; i++) {
      const id = `${argument}-${i}`;
      const now = new Date().toISOString();
      transact(env.paths, (draft) => {
        draft.notes.push({
          id,
          title: `${argument} note ${i}`,
          body: "first",
          tags: [],
          is_draft: false,
          createdAt: now,
          updatedAt: now,
        });
      });
      await exportChanges(env, { saved: new Map([[id, undefined]]) });
      for (const body of ["second", "third"]) {
        const before = transact(env.paths, (draft) => {
          const note = draft.notes.find((candidate) => candidate.id === id);
          if (!note) {
            throw new Error(`${id} is gone`);
          }
          const previous = { ...note };
          note.body = body;
          return previous;
        });
        await exportChanges(env, { saved: new Map([[id, before]]) });
      }
      // What a save leaves for afterwards
      await exportPending(env);
    }
    return;
  }
  for (let i = 0; i < Number(argument); i++) {
    await syncFolder(env);
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
