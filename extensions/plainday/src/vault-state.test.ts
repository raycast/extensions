// Run with: npx tsx src/vault-state.test.ts
// The check made before each script runs in Obsidian: which vaults are ready, still loading, or have
// Plainday off, and how long the extension waits for each. The app objects here have the shape
// Obsidian 1.16.2 gives them; the eval was also run in a real vault (RAY-80).
import assert from "node:assert/strict";
import { VAULT_STATE, VaultState, vaultStateIn, waitForVault } from "./vault-state";

const state = new Function("app", "window", `return ${VAULT_STATE}`);
const TEMPLATER = "templater-obsidian";
const SYSTEM = { Schedule: {}, CalendarSync: {} };

interface Setup {
  on?: string[];
  installed?: string[];
  loaded?: string[];
  community?: boolean;
  layoutReady?: boolean;
  system?: object;
}

/** The state of a vault with these plugins turned on (`on`), installed and loaded */
function stateOf({
  on = [],
  installed = on,
  loaded = on,
  community = true,
  layoutReady = true,
  system = loaded.includes("plainday") ? SYSTEM : undefined,
}: Setup = {}): VaultState {
  const byId = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, {}]));
  const plugins = {
    isEnabled: () => community,
    enabledPlugins: new Set(on),
    manifests: byId(installed),
    plugins: byId(loaded),
  };
  return state({ plugins, workspace: { layoutReady } }, { plainday: system });
}

/** A vault whose state is each of `states` in turn, the last one from then on, on a clock that only sleeping moves */
function host(states: VaultState[], running = true) {
  const seen = { opened: 0, waited: 0, asked: 0 };
  return {
    seen,
    running: async () => running,
    state: async () => states[Math.min(seen.asked++, states.length - 1)],
    open: async () => void seen.opened++,
    sleep: async (ms: number) => void (seen.waited += ms),
    now: () => seen.waited,
  };
}

const cases: [string, () => void | Promise<void>][] = [
  [
    "a vault with Plainday and Templater is ready once both have loaded",
    () => {
      const on = ["plainday", TEMPLATER];
      assert.equal(stateOf({ on }), "ready");
      assert.equal(stateOf({ on, loaded: ["plainday"] }), "loading");
      assert.equal(stateOf({ on, loaded: [TEMPLATER] }), "loading");
      assert.equal(stateOf({ on, loaded: [], layoutReady: false }), "loading");
    },
  ],
  [
    "Templater isn't waited for where it's missing, off, or turned on with its folder gone",
    () => {
      assert.equal(stateOf({ on: ["plainday"] }), "ready");
      assert.equal(stateOf({ on: ["plainday"], installed: ["plainday", TEMPLATER] }), "ready");
      assert.equal(stateOf({ on: ["plainday", TEMPLATER], installed: ["plainday"], loaded: ["plainday"] }), "ready");
    },
  ],
  [
    "Plainday is off when it's missing, turned off, on with its folder gone, or community plugins are off",
    () => {
      assert.equal(stateOf(), "off");
      assert.equal(stateOf({ on: [TEMPLATER], installed: ["plainday", TEMPLATER] }), "off");
      assert.equal(stateOf({ on: ["plainday"], installed: [], loaded: [] }), "off");
      assert.equal(stateOf({ on: ["plainday"], loaded: [], community: false }), "off");
    },
  ],
  [
    "a vault whose layout hasn't loaded isn't called off, and nor is a Plainday that's still starting",
    () => {
      assert.equal(stateOf({ layoutReady: false }), "loading");
      assert.equal(stateOf({ on: ["plainday"], loaded: [] }), "loading");
      assert.equal(stateOf({ on: ["plainday"], system: {} }), "loading");
    },
  ],
  [
    "the check has no line break or tab, which the CLI would rewrite",
    () => {
      assert.doesNotMatch(VAULT_STATE, /[\n\t\\]/);
    },
  ],
  [
    "what the CLI prints is read as a state, and anything else as still loading",
    () => {
      assert.equal(vaultStateIn("=> ready\n"), "ready");
      assert.equal(vaultStateIn("=> off\n"), "off");
      for (const out of ["=> loading\n", "", "Error: the vault isn't ready", "Vault not found."])
        assert.equal(vaultStateIn(out), "loading");
    },
  ],
  [
    "a ready vault is used at once, without opening it",
    async () => {
      const h = host(["ready"]);
      await waitForVault("Demo", 30000, h);
      assert.deepEqual([h.seen.opened, h.seen.waited], [0, 0]);
    },
  ],
  [
    "a closed vault is opened, and waited for until it's ready",
    async () => {
      const h = host(["loading", "loading", "ready"], false);
      await waitForVault("Demo", 30000, h);
      assert.deepEqual([h.seen.opened, h.seen.asked], [1, 3]);
    },
  ],
  [
    "Plainday off stops the wait at once, in an open vault and in one that had to open",
    async () => {
      const open = host(["off"]);
      await assert.rejects(waitForVault("Demo", 30000, open), { message: "Plainday isn't on in this vault" });
      assert.deepEqual([open.seen.opened, open.seen.waited], [0, 0]);
      const closed = host(["loading", "off"], false);
      await assert.rejects(waitForVault("Demo", 30000, closed), { message: "Plainday isn't on in this vault" });
      assert.ok(closed.seen.waited < 3000);
    },
  ],
  [
    "a vault that never loads is given up on when the time is up, by name",
    async () => {
      const h = host(["loading"]);
      await assert.rejects(waitForVault("Demo", 20000, h), /didn't finish loading "Demo" within 20 seconds/);
      assert.ok(h.seen.waited >= 20000 && h.seen.waited < 21000);
    },
  ],
];

(async () => {
  let failed = 0;
  for (const [name, check] of cases) {
    try {
      await check();
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "\n     ", (e as Error).message.split("\n").join("\n      "));
    }
  }
  process.exit(failed ? 1 : 0);
})();
