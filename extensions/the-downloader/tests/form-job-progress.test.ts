import { describe, expect, it } from "vitest";
import { DownloadSession, DownloadSnapshot } from "../src/lib/download-session";
import { jobToast } from "../src/lib/jobs/job-progress";

const snap = (o: Partial<DownloadSnapshot> & Pick<DownloadSnapshot, "kind">): DownloadSnapshot => ({
  ...new DownloadSession({ kind: o.kind, url: "https://e.com/p", folder: "/out" }, 1000).getSnapshot(),
  ...o,
});

describe("jobToast", () => {
  it("shows a gallery's file count", () =>
    expect(jobToast(snap({ kind: "gallery", items: 4 }))).toEqual({ message: "4 files" }));
  it("names the linked-files phase", () =>
    expect(jobToast(snap({ kind: "website", detail: "Linked file 2 of 4: paper.pdf" }))).toEqual({
      title: "Downloading Linked Files",
      message: "Linked file 2 of 4: paper.pdf",
    }));
  it("leaves the toast alone otherwise", () => expect(jobToast(snap({ kind: "transcript" }))).toEqual({}));
});
