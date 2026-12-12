# Argo Changelog

## [Faster Conversations and Safer Delivery] - {PR_MERGE_DATE}

- Restore the recent draft while connecting. Read native replies full width with Command-Shift-F and jump to the latest reply with Command-J.
- Follow replies to your own message until you browse history. See when the Agent is working, needs input or is waiting for delivery verification.
- Keep edits and images safe across views, prevent duplicate submissions and share live updates between readers.
- Reduce repeated Markdown work and Herdr screen reads. Support incremental updates, paged approval history and exact delivery checks with Argo v0.1.5 while retaining older Bridge compatibility.
- Point setup instructions at v0.1.5. Upgrade the Bridge and Connector separately to enable native images.

## [Screenshot Comments and Attachment Controls] - 2026-11-15

- Protect reattached images and saved draft/uncertain/recovery references during cache cleanup; reclaim abandoned captures after seven days and preserve images when reference storage is unavailable.
- Add Screenshot and Comment: select a region, open the frozen recent session with an attachment, add text and explicitly send. Supports a user-configured Control-Command-Shift-H hotkey and safe capture recovery.
- Add remove, preview and change controls directly to the input's image dropdown; removing a restored attachment keeps its comment and respects uncertain-delivery locks.
- Keep screenshot comments in the existing conversation input with a compact image indicator, explicit preview/change/remove actions, and optional Command-N multiline editing. Hide filenames and private cache paths from normal attachment display.
- Add single PNG/JPEG/WebP attachments up to 4 MiB, private immutable drafts, preview/remove/replace, image-aware idempotency, capability checks and actual bytes delivered to native or Herdr Agent machines.
- Preserve text-only behavior on old runtimes, unknown-delivery safeguards, and bounded attachment retention. Native images require an updated source-built bridge and connector; no new runtime release is published by this change.

## [Initial Version] - 2026-11-13

- Parse Markdown block structure before escaping prose so list-contained code retains literal URLs and punctuation. Preserve nested lists, quoted code, table source cells and original copy text, with complete literal fallback for excessive nesting.

- Replace native message metadata panels with compact status icons and hover details. Keep failure and uncertainty labels visible, with exact timestamps and diagnostics available in Message Details. Preserve blank-separated nested Markdown lists instead of rendering them as standalone code.

- Render conversation replies as safe Markdown with tables and unchanged code blocks, while keeping original terminal and approval screens literal. Document optional personal command hotkeys.

- Preserve repeated answer endings during Herdr extraction and merge per-turn history writes across terminal views so returning to an earlier view cannot erase newer messages.

- Add local Herdr conversation rows for explicit Raycast messages and conservatively isolated per-turn output, with bounded history, streaming replacement and honest raw-screen fallbacks. Keep approvals tied to original-screen review and preserve no-replay delivery safeguards.

- Simplify Herdr output to content only, move routine diagnostics into inspection, and add live full-width reading with Command-Shift-F while retaining exceptional warnings and reviewed terminal controls.

- Confirm ordinary Herdr messages with a transient toast instead of a persistent banner above terminal output; retain error and uncertain-input warnings.

- Fix repeated Herdr messages after completed answers, recognize done as Ready, and honor HC's actual conditional-send schema.
- Align Herdr Send Message and Compose Message with existing Enter and Command-N workflows; keep working drafts without routing them into permission controls.
- Open the complete source list from Agent Sessions while preserving Recent Agent Session resume behavior.
- Keep confirmed pre-write status rejections retryable without a false uncertain-input lock; preserve unknown delivery safeguards.

- Add direct Herdr core support alongside existing Argo bridges, with source filtering and exact recent targets.
- View live terminal output, compose tasks, send explicit dialog keys, review text responses and interrupt inside Raycast.
- Preserve independent drafts and uncertain input markers without automatic replay or approval-completion claims.
- Keep first-run source selection visible instead of forcing bridge onboarding.
- Add a Raycast companion UI for separately installed, self-hosted Argo bridges.
- Add server setup prompts, bounded signed loopback discovery, and mandatory one-time Mac pairing.
- Browse sessions across paired servers, reopen recent conversations, and send messages with local drafts.
- Review supported approval requests with Enter to allow or Command-Shift-D to deny, without a second confirmation dialog.
- Document Claude cooperative-pull limits, experimental Codex shared-runtime requirements, and private credential and data storage.
