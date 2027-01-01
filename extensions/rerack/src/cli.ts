import { runRerack } from "swift:../swift";
import { createClient } from "./bridge";

// Xcode can instrument the bundled helper even in a distribution build.
// Keep LLVM from writing default.profraw in the host's working directory.
process.env.LLVM_PROFILE_FILE ??= "/dev/null";

export const { listLayouts, listApps, allowApp, saveLayout, restoreLayout, previewLayout, undoLayout, deleteLayout } =
  createClient(runRerack);
