// Importing the Swift package is what makes `ray build` compile it. Streams start the compiled file directly, because the
// generated function only returns once the process has ended.
import { environment } from "@raycast/api";
import { join } from "path";
import { sampleOnce } from "swift:../../swift/StatglassHelper";

export { sampleOnce };
/** Named after the package folder. */
export const HELPER = join(environment.assetsPath, "compiled_raycast_swift", "StatglassHelper");
