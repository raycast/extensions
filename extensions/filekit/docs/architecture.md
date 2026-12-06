# Architecture

FileKit keeps Raycast APIs at the edges. Everything under `src/lib/` except the adapters listed below is plain Node and is tested with Vitest against real temporary folders and the real macOS tools.

```
src/<command>.ts(x)        One entry point per command in package.json (35)
src/components/            Shared Raycast UI: forms, pickers, lists, File Actions registry
src/hooks/                 useTargetFolder, useTypeUsage, useUserTemplates
src/lib/
  filesystem/              create.ts   exclusive create/copy with conflict policies
                           transfer.ts no-replace rename, move/copy/duplicate, cross-volume verify, publishTemp
                           stat.ts     fingerprints (inode, size, mtime, SHA-256, folder tree digest)
  operations/              journal (versioned, capped) and undo for producing and relocating operations
  rename/                  plan.ts (pure batch-rename planner), relocate.ts (two-pass relocation)
  archive/                 zip central-directory parser, tar listing, entry checks, compress/extract
  convert/                 Converter interface, capability probe, sips/ImageIO/webp/textutil/markdown/data/avconvert/afconvert/ffmpeg
  scaffold/                built-in project templates, create/capture engine
  workflows/               step catalog, runner, validation
  settings/                export/import bundle
  templates/               file template registry, user templates, rendering, favorites/recents
  actions/                 Raycast-side flows (toasts, HUDs, journal) shared by commands and File Actions
  finder/                  context.ts (pure target resolution), target.ts + selection.ts (adapters)
  clipboard/               detect.ts (pure), read.ts (adapter), save.ts
  storage/                 versioned documents over any key-value store; kv.ts is the LocalStorage adapter
  shell/                   which (absolute paths, Homebrew aware), runFile/spawnFile with timeout and abort
```

## Presentation layer

- **Commands** (`src/<command>.tsx`) are thin: they resolve the selection or folder (`SelectionGate`, `FolderGate`) and render a view from `src/components/`.
- **Action registry** (`src/components/registry.tsx`): every action that works on a selection is a `FileAction` from an `ActionProvider` (`core`, `extended`). File Actions, FileKit Home and Select Files all read `allFileActions()`, so an action is defined once. Adding a provider is how a new group of actions plugs in.
- **FileKit Home** (`src/components/home/HomeView.tsx`): commands from `package.json` (categorised in `lib/home/catalog.ts`, checked by a test), the registry's actions for the current selection (ranked by `lib/home/suggest.ts`), workflows, pins and recents (`lib/home/state.ts`) and recent journal activity.

## Invariants

- **Never check-then-write.** Every new item goes through `createExclusive`, which claims the path with `open(..., "wx")`, `mkdir` or `COPYFILE_EXCL` and retries `name N` on `EEXIST`. Moves claim the target with a placeholder and rename onto it (`renameNoReplace`).
- **Never delete permanently what isn't ours.** Replace and undo use the Trash. Only FileKit's own temp files, placeholders and verified intermediates are removed with `rm`.
- **Never interpolate into a shell.** Subprocesses use `execFile`/`spawn` with absolute paths and argument arrays. AppleScript and JXA get values through `argv`. ffmpeg inputs are prefixed with `file:`.
- **Never journal contents.** Operation items hold paths and a `Fingerprint`.
- **Persisted data is versioned and validated.** `createVersionedStore` validates on read, migrates older versions, rejects prototype-polluting keys and serialises writes. Imports go through the same validators.
- **Outputs appear complete or not at all.** Archives, conversions and extractions are written to hidden `.filekit-*` paths and published at the end.

## Extending

- A new conversion: implement `Converter` in `src/lib/convert/` and add it to `CONVERTERS`. Earlier converters win for the same conversion id, so put built-in tools first.
- A new operation type: add it to `PRODUCING_TYPES` (undo trashes) or `RELOCATING_TYPES` (undo moves back) in `operations/types.ts`.
- A new File Actions entry: add a `FileAction` in `components/extra-actions.tsx`.
- A new workflow step: extend `WorkflowStep`, `validateStep`, `describeStep`, `runWorkflow` and `StepForm`.
