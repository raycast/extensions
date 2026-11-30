# Contributing

Thanks for considering a contribution to Offline Password Generator. The extension is a local Raycast command for macOS. It does not send passwords anywhere, and contributions should keep it that way.

## Prerequisites

- macOS
- [Raycast](https://www.raycast.com/)
- Node.js 22.22.2 or newer
- npm 10 or newer

The Raycast API package declares `node >= 22.22.2`. Use that version or a newer Node.js 22 release.

## Local installation

```bash
git clone https://github.com/nadrmandlawe/raycast-password-generato.git
cd raycast-password-generato
npm install
npm run dev
```

`npm run dev` imports the extension into Raycast in development mode. Open Raycast and run one of the seven commands. Development commands appear at the top of root search.

If you are working from a fork, clone that fork instead.

## Development commands

```bash
npm run format
npm run format:check
npm run lint
npm run fix-lint
npm run typecheck
npm run test
npm run build
```

`npm run build` creates a distribution build and validates the manifest. Run it before a pull request. `npm run test` compiles the unit tests to `dist-test` and runs them with `node --test`. That directory is gitignored.

Icons in `assets/` are original artwork produced by `scripts/render-icon.mjs`. Re-run that script only when an icon change is intentional, and review both the light and `@dark` files.

## Code style

TypeScript is strict: unused locals, unused parameters, implicit returns, and fall-through cases are errors. Format with Prettier (`printWidth` 120, double quotes, trailing commas). Lint with the shared Raycast ESLint config. Match the existing module style and keep command entry points in `src/` aligned with `package.json`.

Do not add a command, preference, or dependency for password history, a vault, cloud sync, online breach checks, clipboard expiration, analytics, or a generic Quick Password command.

## Testing

Add or update unit tests for generation, entropy, storage migration, clipboard behavior, and error text. Tests must not require the network. A test that needs a password example must use a disposable value and must assert that the value does not appear in errors, logs, or stored documents.

Before opening a pull request, run:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
```

Do not delete a meaningful test to make the suite pass, and do not weaken a lint or typecheck rule to hide a warning.

## Pull requests

Use a focused branch and a [Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/) subject:

- `feat:` a user-visible capability
- `fix:` a bug fix
- `docs:` documentation only
- `test:` tests only
- `ci:` GitHub Actions or Dependabot
- `chore:` tooling or release metadata

The subject is imperative, lowercase, and specific. Explain why in the body when the diff is not obvious. Do not add `Co-authored-by` trailers for an AI assistant.

The pull request should describe the behavior change, the commands it affects, and how you tested it. Link a related issue when one exists. Do not include generated passwords that you intend to use, screenshots of real credentials, or clipboard contents from a real account.

Keep the extension offline. New runtime dependencies need a reason, a compatible license, and a note in `THIRD_PARTY_NOTICES.md` when they add third-party content.

## Security requirements

- Sample passwords, passphrases, and PINs with Node.js `crypto`. Do not use `Math.random`.
- Keep sampling uniform over the accepted set. Reject an impossible policy instead of falling back to a biased password.
- Keep displayed entropy aligned with the algorithm that generated the password.
- Do not write generated or typed passwords to LocalStorage, logs, toasts, HUDs, or error messages.
- Copy with the concealed clipboard option. Do not read the clipboard automatically, and do not clear the clipboard on a timer.
- Render passwords as fenced Markdown so the preview cannot load a remote image or follow a link inside the password.
- Leave corrupt or unsupported profile storage on disk until the user confirms a reset.
- Report vulnerabilities through private GitHub vulnerability reporting, as described in `SECURITY.md`. Do not file them as public issues.

## Store screenshots

The Store gallery is the six PNGs in `metadata/`. Capture replacements from the running extension with Raycast's Capture Window command. Do not upscale, pad, or otherwise fabricate an image to change its size.

1. Run `npm run dev` and open the command in Raycast.
2. Use disposable passwords only. Do not capture a real credential, account identifier, corporate data, or personal clipboard contents.
3. In Raycast, run Capture Window, assign a hotkey if needed, and enable Save to Metadata.
4. Capture these six views, in this order, against one consistent wallpaper:
   - Random password generation — `metadata/01-random.png`
   - Memorable passphrase generation — `metadata/02-memorable.png`
   - PIN generation — `metadata/03-pin.png`
   - Password profile management — `metadata/04-profiles.png`
   - Bulk password generation — `metadata/05-bulk.png`
   - Offline password strength analysis, with the password hidden — `metadata/06-strength.png`
5. Confirm each file is a 2000×1250 PNG (16:10). `ray lint` rejects any other size. Raycast Store screenshots do not have a separate dark-mode file.
6. Leave only those six files in `metadata/`. Do not add a root-search screenshot or a seventh image.

Capture Window hides development-only chrome. Do not photograph another application beside the Raycast window. Capture on a display whose pixel resolution is twice its UI size. That scale is what produces a 2000×1250 file.

## Raycast Store

This extension is not in the Raycast Store. Submission is a separate step: `npm run build`, then `npm run publish`, which opens a pull request in `raycast/extensions`. Do not publish from a fork that is not the maintainer's Raycast account.

Before submission, confirm:

- `author` is the maintainer's Raycast handle (`nader_mandalawi` at the time of this release)
- `license` is `MIT` and `platforms` is `macOS`
- `@raycast/api` is current
- `package-lock.json` is committed
- `CHANGELOG.md` uses a `[Title] - {PR_MERGE_DATE}` heading
- The extension icon is a 512×512 PNG with a light and dark appearance
- `name` is `offline-password-generator`. The Store already has `password-generator`, so that id cannot be reused.
- `title` is `Offline Password Generator`. The generic title Password Generator is already used by another Store extension.

Store acceptance is not implied by a green local build.
