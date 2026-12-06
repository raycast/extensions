import { describe, expect, it } from "vitest";
import { cutSpec } from "../../src/lib/actions/cut";
import { recentTagsSpec } from "../../src/lib/macos/tags";
import { destinationsSpec } from "../../src/lib/destinations";
import { journalSpec } from "../../src/lib/operations/journal";
import { lastRuleSpec, rulesSpec } from "../../src/lib/organize/rules";
import { userScaffoldsSpec } from "../../src/lib/scaffold/engine";
import { decodeDocument, type VersionedSpec } from "../../src/lib/storage/versioned";
import { userTemplatesSpec } from "../../src/lib/templates/custom";
import { typeUsageSpec } from "../../src/lib/templates/usage";
import { runsSpec } from "../../src/lib/workflows/history";
import { workflowsSpec } from "../../src/lib/workflows/engine";
import { homeSpec } from "../../src/lib/home/state";
import { mediaPresetsSpec } from "../../src/lib/media/presets";
import { savedSearchesSpec } from "../../src/lib/search/saved";
import { syncProfilesSpec } from "../../src/lib/sync/profiles";

/** Every stored document, as each released version wrote it. Loading must never throw or lose valid data. */
const FIXTURES: [string, VersionedSpec<unknown>, string, (v: unknown) => void][] = [
  [
    "type usage v1.0",
    typeUsageSpec as VersionedSpec<unknown>,
    '{"version":1,"data":{"favorites":["md"],"recents":["ts"],"defaultType":"json"}}',
    (v) => expect(v).toEqual({ favorites: ["md"], recents: ["ts"], defaultType: "json" }),
  ],
  [
    "journal v1.0",
    journalSpec as VersionedSpec<unknown>,
    '{"version":1,"data":[{"id":"a","type":"create-file","label":"x","timestamp":1,"status":"completed","undoable":true,"items":[{"path":"/x","fingerprint":{"size":1,"mtimeMs":1,"ino":1,"dev":1,"isDirectory":false}}]}]}',
    (v) => expect((v as unknown[]).length).toBe(1),
  ],
  [
    "destinations v1.1",
    destinationsSpec as VersionedSpec<unknown>,
    '{"version":1,"data":{"favorites":[{"path":"/a"}],"recents":["/b"]}}',
    (v) => expect(v).toEqual({ favorites: [{ path: "/a" }], recents: ["/b"] }),
  ],
  [
    "cut v1.1",
    cutSpec as VersionedSpec<unknown>,
    '{"version":1,"data":{"operation":"cut","createdAt":1,"items":[{"path":"/a","ino":1,"dev":1,"isDirectory":false}]}}',
    (v) => expect(v).not.toBeNull(),
  ],
  [
    "templates v1.4",
    userTemplatesSpec as VersionedSpec<unknown>,
    `{"version":1,"data":[{"id":"user-00000000-0000-0000-0000-000000000000","label":"T","category":"Custom","extension":"x","content":""}]}`,
    (v) => expect((v as unknown[]).length).toBe(1),
  ],
  [
    "scaffolds v1.4",
    userScaffoldsSpec as VersionedSpec<unknown>,
    `{"version":1,"data":[{"id":"scaffold-00000000-0000-0000-0000-000000000000","name":"S","description":"","files":[{"path":"a.txt","content":"x"}]}]}`,
    (v) => expect((v as unknown[]).length).toBe(1),
  ],
  [
    "workflows v1.4 → v2",
    workflowsSpec as VersionedSpec<unknown>,
    `{"version":1,"data":[{"id":"workflow-00000000-0000-0000-0000-000000000000","name":"W","steps":[{"type":"convert","conversionId":"image:png"}],"removeIntermediates":false}]}`,
    (v) => expect(v).toEqual([expect.objectContaining({ inputs: [], removeIntermediates: false })]),
  ],
  [
    "rules v1.5",
    rulesSpec as VersionedSpec<unknown>,
    `{"version":1,"data":[{"id":"rule-00000000-0000-0000-0000-000000000000","name":"R","filter":{},"destination":"{kind}"}]}`,
    (v) => expect((v as unknown[]).length).toBe(1),
  ],
  [
    "last rule v1.5",
    lastRuleSpec as VersionedSpec<unknown>,
    '{"version":1,"data":{"/a":"preset-by-type","rel":"x"}}',
    (v) => expect(v).toEqual({ "/a": "preset-by-type" }),
  ],
  [
    "runs v1.7",
    runsSpec as VersionedSpec<unknown>,
    '{"version":1,"data":[{"id":"r","workflowId":"w","workflowName":"W","startedAt":1,"finishedAt":2,"status":"success","steps":[],"operationIds":[]}]}',
    (v) => expect((v as unknown[]).length).toBe(1),
  ],
  [
    "home v2.0",
    homeSpec as VersionedSpec<unknown>,
    '{"version":1,"data":{"pinned":["cmd:new-file"],"recent":["action:copy-path"],"onboarded":true}}',
    (v) => expect(v).toEqual({ pinned: ["cmd:new-file"], recent: ["action:copy-path"], onboarded: true }),
  ],
  [
    "media presets v2.2",
    mediaPresetsSpec as VersionedSpec<unknown>,
    '{"version":1,"data":[{"id":"preset-1","name":"Square","op":"image-ratio","params":{"rw":1,"rh":1}},{"id":"bad","name":"x","op":"image-ratio","params":{}},{"id":"preset-2","name":"Nope","op":"rm-rf","params":{}}]}',
    (v) => expect(v).toEqual([{ id: "preset-1", name: "Square", op: "image-ratio", params: { rw: 1, rh: 1 } }]),
  ],
  [
    "saved searches v2.3",
    savedSearchesSpec as VersionedSpec<unknown>,
    '{"version":1,"data":[{"id":"search-1","name":"Old PDFs","query":{"folders":["/Users/x"],"match":"all","conditions":[{"field":"extension","values":["pdf"]}]}},{"id":"search-2","name":"Empty","query":{"folders":["/x"],"conditions":[]}}]}',
    (v) =>
      expect(v).toEqual([
        {
          id: "search-1",
          name: "Old PDFs",
          query: { folders: ["/Users/x"], match: "all", conditions: [{ field: "extension", values: ["pdf"] }] },
        },
      ]),
  ],
  [
    "sync profiles v2.5",
    syncProfilesSpec as VersionedSpec<unknown>,
    '{"version":1,"data":[{"id":"sync-1","name":"Backup","source":"/a","dest":"/b","mode":"mirror","method":"quick","conflicts":"skip","ignore":[]}]}',
    (v) => expect((v as { mode: string }[])[0].mode).toBe("mirror"),
  ],
  [
    "recent tags v1.8",
    recentTagsSpec as VersionedSpec<unknown>,
    '{"version":1,"data":["Red",3]}',
    (v) => expect(v).toEqual(["Red"]),
  ],
];

describe("stored data from every release still loads", () => {
  it.each(FIXTURES)("%s", (_, spec, raw, check) => {
    check(decodeDocument(raw, spec));
  });

  it.each(FIXTURES)("%s: falls back on damaged data instead of throwing", (_, spec) => {
    expect(() => decodeDocument("{broken", spec)).not.toThrow();
    expect(() => decodeDocument(JSON.stringify({ version: 99, data: {} }), spec)).not.toThrow();
  });
});
