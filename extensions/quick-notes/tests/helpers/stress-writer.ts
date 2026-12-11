// Run as its own process by store.test.ts: adds notes one at a time, like a second command would.
import { storePaths, transact } from "../../src/storage/store";
import { sleepSync } from "../../src/storage/atomic";

const [dir, name, count] = process.argv.slice(2);
const paths = storePaths(dir);

for (let i = 0; i < Number(count); i++) {
  transact(paths, (draft) => {
    draft.notes.push({
      id: `${name}-${i}`,
      title: `${name} ${i}`,
      body: "x".repeat(200),
      tags: [],
      is_draft: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });
  sleepSync(Math.floor(Math.random() * 4));
}
