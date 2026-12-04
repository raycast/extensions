# After Effects Render

Render After Effects projects in the background with aerender, the command-line renderer that comes with After Effects. Close Raycast, open the next project and keep working.

## Before you start

- After Effects has to be installed. The extension looks for `aerender` in each Adobe After Effects folder in Applications, including the Beta.
- aerender reads the project as it was last saved, so save it first.

## Commands

**Render Comp** picks a project, then either:

- **one comp**: pick it from the list, read straight from the project file. It starts on the longest top-level comp. The comp renders with your default render settings and output module into the folder you pick, named after the comp, or
- **the render queue, as saved**: everything you queued in After Effects, going where you set it to. It's offered when the saved project has something queued.

The comp list shows top-level comps first (no other comp uses them, so they're usually the final renders), then precomps by bin. If the project was saved by a newer After Effects than the one you picked, you'll be told before anything starts.

**Check Renders** runs in the background every few seconds and tells you when a render finishes or fails, with a message at the bottom of the screen. Run it by hand to see how many are rendering. If you're not getting told when renders end, run Check Renders once: Raycast keeps background commands off until they've been run.

**Manage Renders** lists running and finished renders, newest first, with progress, time taken, and actions to stop a render, show the output in Finder, or open the log. The last 30 finished renders are kept.

## Good to know

- Sound is off while rendering (`-sound OFF`).
- The project is never saved: aerender opens it in its own After Effects, closes it without saving (`-close DO_NOT_SAVE_CHANGES`) and quits when the render ends.
- Stopping a render keeps the frames already written.
- If the Mac restarts mid-render, the render shows as **Interrupted**. aerender doesn't resume, so start it again.
- `.aepx` projects can't be read, so for those you type the comp name.

## How it's built

- [after-effects-versions](https://github.com/vigneshhhuuu/after-effects-versions) finds the installed versions.
- [aep-facts](https://github.com/vigsdev/aep-facts) reads comps, the render queue and the saving version from the `.aep`. It's WebAssembly built from open-source Rust. `scripts/copy-wasm.mjs` copies `aep_facts_bg.wasm` from the npm package into `assets/` before `dev` and `build`, because Raycast bundles JavaScript but not `.wasm` files.

```bash
npm install
npm run dev
npm test
npm run lint
npm run build
```

## License

MIT
