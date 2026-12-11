# AGENTS.md: Stripe Raycast extension

Guidance for coding agents (and humans) working on this extension. Keep it short and true: update it in the same PR when a rule here changes.

## What this is

A Raycast extension for Stripe with multiple accounts ("profiles"), each with optional Test and Live keys:

- Read views: balance, balance transactions, charges, payment intents, events, connected accounts.
- Management: customers, subscriptions, customer payments (refunds and cancellations happen here).
- Creation: coupons (form and quick), payment links, and `*.new` quick links.
- Fill Checkout: types a Stripe test card into the focused checkout form.

It lives in the `raycast/extensions` monorepo at `extensions/stripe`. Only touch files in this folder.

## Commands

Run from `extensions/stripe`:

| Task                                              | Command            |
| ------------------------------------------------- | ------------------ |
| Install                                           | `npm ci`           |
| Dev (needs the Raycast app)                       | `npm run dev`      |
| Type check                                        | `npx tsc --noEmit` |
| Lint (also validates the `package.json` manifest) | `npm run lint`     |
| Lint autofix                                      | `npm run fix-lint` |
| Production build                                  | `npm run build`    |

Before handing work back, run type check, lint and build. Also run `npm test`. All must pass with no new warnings.

## Layout

```
src/
  <command>.tsx              one file per package.json "commands" entry (file name == command name)
  contexts/profile-context   ProfileProvider: loads profiles, active profile and environment from LocalStorage
  components/
    hoc/with-profile-context wrap every command's default export with this
    organisms/               ListContainer (env dropdown + missing-key empty state), ProfileSwitcherActions,
                             StripeGuide (first-run guide), ProfileStatusBanner
    actions/stripe-actions   shared actions (open in dashboard, copy id, ...)
    mutations/               useConfirmMutation, runMutation, RefundForm, useInFlightGuard: every Stripe write
  hooks/
    use-stripe-client        Stripe SDK client for the active profile + environment
    use-stripe-api           raw fetch + useCachedPromise for simple list/read endpoints
    use-stripe-dashboard     dashboard base URL (/test in Test; /acct_<id> in Live when the account id is known)
    use-profile-context      access ProfileContext
    use-stripe-scope         {profileId, environment, keyFingerprint}: key every cache with it
    use-scoped-push          push that keeps the caller's profile context (see below)
  widgets/                   one file per package.json "widgets" entry; read-only, no ProfileProvider
  components/widgets/        widget target resolution (profile + env from storage and widget prefs), scoped data
  lib/widgets/               pure widget logic: metrics, caps, period boundaries, currency ordering, stale marking.
                             Show only changing data Stripe returns: no estimates, no settings (e.g. payout schedule)
  lib/                       pure logic, no Raycast imports, tested: money, pagination, refunds, customers,
                             subscriptions, profiles, checkout, redact-secrets, mappers/, fixtures/
  utils/
    profile-storage          profile persistence (LocalStorage keys: stripe-profiles, stripe-active-profile-id,
                             stripe-active-environment) and migration of the legacy preference keys
    stripe-helpers, error-handling, toast-helpers, status-colors, type-guards, environment-helpers
  constants/                 keyboard shortcuts, formatting constants
  data/cards.ts              Stripe test card catalog
  enums/index.ts             STRIPE_API_VERSION, endpoints, quick links
```

Imports use the `@src/*` path alias. Raycast maps entry points by convention: commands to `src/<name>.tsx`, AI tools to `src/tools/<name>.ts`, widgets to `src/widgets/<name>.tsx`. Every entry point must also be declared in `package.json`.

## Rules that matter

### Money and safety

- **Live mode is real money.** Any action that mutates Stripe (refund, cancel, create, update, delete) must:
  - show a `confirmAlert` with `Alert.ActionStyle.Destructive` that states the exact amount and currency, the customer, the profile name and the environment;
  - compute the amount it shows from the object it acts on (the charge or invoice payment), never from a price's `unit_amount`;
  - pass an `idempotencyKey` on create calls;
  - never run from a widget's background refresh, and in an AI tool only behind an exported `confirmation`.
- **Amounts are integers in minor units.** Do not divide by 100: zero-decimal (JPY, KRW, ...) and three-decimal (KWD, BHD, ...) currencies exist. Format with `formatAmount` and parse input with `parseMajorAmount` from `src/lib/money`.
- **Never log, toast, copy or put API keys in error messages.** Keys come from the active profile only.
- **No key-shaped literals in source, tests or fixtures** (`sk_`/`rk_`/`pk_` + `test_`/`live_` + body, `whsec_...`). Secret scanners flag them even when fake. Build fake keys at runtime, e.g. `["sk", "test", "FAKE0"].join("_")`.
- Docs and examples recommend restricted keys (`rk_...`). Every read-only command must work with a read-only restricted key.

### Profiles and environment

- Every command's default export is wrapped in `withProfileContext` (pass `{ skipGuide: true }` for no-view commands). Use `useProfileContext`, `useStripeClient` and `useStripeDashboard`; do not read `getPreferenceValues()` for keys or create `Stripe` clients at module scope.
- Profile and environment are global and persisted: switching in one command switches all commands. Any surface that shows or changes Stripe data must show which profile and environment it is using, except widgets, whose preferences choose them.
- Cached data must be keyed by `useStripeScope()` (profile id, environment and key fingerprint) so one account's data never appears under another, and responses that arrive after a scope change are dropped.
- Read-only accounts (`profile.readOnly`, `isReadOnly` in context): hide mutating actions and pass `readOnly` to `runMutation`; `useConfirmMutation` refuses writes as a backstop. Validate keys with `src/lib/key-validation`.
- List views get `<ProfileSwitcherActions />` in every item and empty-view action panel: when a view passes a `filter` to `ListContainer`, these actions are the only way to switch account, and the view shows the account and environment in its first section's subtitle (`useAccountScopeLabel`).
- No `navigationTitle` on a command's root view (Raycast shows the command title there): at the root, the account and environment show in `ListContainer`'s Account · Environment dropdown (or, in forms, a `Form.Description`). Pushed views (opened with `useScopedPush`, `isPinned` in the context) get `<title> · <Account> · Live|Test` from `buildNavigationTitle`; `ListContainer` sets it only when pinned, falling back to the command title from `COMMAND_TITLES` in `src/lib/account-switch` (keyed by `environment.entryPointName`; must match package.json, a test enforces it).
- Space is tight: in views with a detail panel, lead rows with the amount and put the rest in the detail; status as a colored icon with a tooltip. `buildNavigationTitle` caps pushed views' titles at 40 characters and never drops the environment.
- Never make a destructive action the first or second action of a panel: Raycast binds them to ↵ and ⌘↵.
- Widgets never write to Stripe, never show raw error text, cap pages per refresh (`src/lib/widgets/constants`, per period for Volume and All Accounts) and mark capped numbers with "+". They drop cached data whose scope differs from the current one or that another widget wrote: the widget name is in the cache key and the cached envelope, and a widget with a `period` preference appends it to the scope. Load widget data through `useWidgetData`, which gives each widget its own `Cache` namespace: widgets run as separate processes, and a shared cache directory (as `useCachedPromise` creates for identical loader functions) races and crashes cards.
- Periods (`startOfPeriod` in `src/lib/widgets/time`) are calendar periods to date in local time: today from midnight, this week from Monday, this month from the 1st. Numbers from an earlier period are labeled ("Yesterday", "Last Week", "Earlier") and marked stale.
- Widget cards don't repeat the account or environment chosen in the widget's preferences: titles (about 14 characters) say what the number is, leading with the currency or date (`USD Gross`, `Payout Dec 11`), and the first title names the period (`CHF · Today`). The account and environment appear only in tooltips and problem states; All Accounts names its accounts. Values stay under about 9 characters (`formatStatAmount`), and secondary facts go in the tooltip. EmptyState titles are short and fixed; the account goes first in the subtitle. A narrow card shows only the first 4 stats.
- Raycast mounts pushed views at the navigation root, outside the command's providers. Push with `useScopedPush()` (never bare `useNavigation().push`), which re-provides the caller's profile context and pins the pushed view to its account and environment.

### Stripe API

- One API version. `STRIPE_API_VERSION` in `src/enums` must be used by both the SDK client and the raw `fetch` in `use-stripe-api` (`Stripe-Version` header). Do not hardcode another version anywhere.
- Use cursor pagination (`starting_after`) for lists and wire it to Raycast's `pagination` prop. Page size is `PAGE_SIZE` (25) from `src/lib/pagination`; one page is never "everything".
- Upgrading the `stripe` SDK changes the pinned API version. Read Stripe's API changelog for every version crossed. Known breaking points for this code: `Invoice.charge` was removed in favor of invoice payments, and `Subscription.current_period_end` moved to subscription items.

### Raycast conventions

- Use `@raycast/utils` hooks (`useCachedPromise`, `useFetch`, `usePromise`) with `keepPreviousData` and `pagination`.
- Errors: `showFailureToast(error, { title })` or the helpers in `utils/error-handling`. No success toasts for plain data loads.
- Every list has a `List.EmptyView`; the missing-key case is handled by `ListContainer`.
- Keyboard shortcuts come from `src/constants/keyboard-shortcuts.ts`; prefer `Keyboard.Shortcut.Common.*` where one fits.
- Titles are Title Case; action titles start with a verb. Icons use `Icon.*`, not emoji.
- Fill Checkout drives the keyboard with AppleScript, which only works on macOS. Gate it by platform rather than shipping a broken action on Windows.

### Changelog and Store

- Every user-facing change adds an entry at the top of `CHANGELOG.md`: `## [Short Title] - {PR_MERGE_DATE}` and one or two lines. Raycast fills in the date on merge.
- New commands, widgets or tools need a `title` and a `description` of at least 12 characters in `package.json`, and Store screenshots in `metadata/` when the UI changes noticeably.
- Do not add dependencies for what the platform gives you (`Intl` for formatting, `@raycast/utils` for data).

## Testing

Vitest, with `*.test.ts` next to the code (`npm test`). The `@src/*` alias works in tests.

- Keep pure logic (amount formatting, parsing, mappers, query building, profile migration, expiry dates) in `src/lib/` free of Raycast imports, and test it there. Typed Stripe fixtures live in `src/lib/fixtures/`.
- Where a test needs `@raycast/api`, mock it with `vi.mock` (in-memory LocalStorage, `getPreferenceValues`).
- Offline previews: `npm run preview -- command:<name>|widget:<name>|all` renders with mocked Raycast APIs and fixture data into `preview/out/` (HTML plus PNG; `--help` lists flags such as `--item`, `--actions`, `--run`, `--env`, `--profile`). It approximates Raycast's look; it is a regression check, not a substitute for the real app. `preview/` is not bundled.
- Verify UI changes in `npm run dev` against a Stripe **test mode** key or a sandbox. Never test mutations with live keys.

## Definition of done

1. `npx tsc --noEmit`, `npm run lint` and `npm run build` pass.
2. Mutating actions follow "Money and safety".
3. `CHANGELOG.md` has an entry for user-facing changes.
4. `package.json` declares every new command, widget, tool or preference.
5. This file still describes the code.
