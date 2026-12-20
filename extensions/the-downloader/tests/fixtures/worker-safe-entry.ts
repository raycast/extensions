// Everything step 2 hands the worker, in one entry: tests/worker-bundle.test.ts bundles it to prove none of it
// reaches Raycast or React.
import * as transcriptCore from "../../src/lib/transcript-core";
import * as transcriptSave from "../../src/lib/transcript-save";
import * as videoTitle from "../../src/lib/video-title";
import * as jsRuntime from "../../src/lib/js-runtime";
import * as gallerydl from "../../src/lib/gallerydl";
import * as galleryPick from "../../src/lib/gallery-pick";
import * as monolith from "../../src/lib/monolith";
import * as pageMarkdown from "../../src/lib/page-markdown";
import * as linkedFiles from "../../src/lib/linked-files";

console.log(
  transcriptCore,
  transcriptSave,
  videoTitle,
  jsRuntime,
  gallerydl,
  galleryPick,
  monolith,
  pageMarkdown,
  linkedFiles,
);
