import { cp, mkdir, rm } from "node:fs/promises";

const source = new URL("../node_modules/exiftool-vendored.pl/", import.meta.url);
const target = new URL("../assets/exiftool/", import.meta.url);
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
for (const name of ["exiftool", "lib", "README"]) {
  await cp(new URL("bin/" + name, source), new URL(name, target), { recursive: true });
}
await cp(new URL("LICENSE", source), new URL("LICENSE", target));
