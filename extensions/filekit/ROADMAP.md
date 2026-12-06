# FileKit Roadmap

**Vision:** a comprehensive, keyboard-first file toolkit for macOS and Raycast — everyday file operations, developer utilities, smart organization, automation and native macOS integration in one extension.

**Tagline:** Everything files. One keystroke away.

This roadmap is the product-level source of truth. Each release also gets its own implementation plan before work starts, and its status here is updated when it ships.

## Status

| Version | Release                  | Status    |
| ------- | ------------------------ | --------- |
| v1.0.0  | File Creation            | Completed |
| v1.1.0  | File Actions             | Completed |
| v1.2.0  | Advanced File Management | Completed |
| v1.3.0  | File Conversion          | Completed |
| v1.4.0  | Power User Toolkit       | Completed |
| v1.4.1  | Fixes and default apps   | Completed |
| v1.4.2  | FileKit name and icons   | Completed |
| v1.5.0  | Smart File Organization  | Completed |
| v1.6.0  | Developer Toolkit        | Completed |
| v1.7.0  | Advanced Automation      | Completed |
| v1.8.0  | Native macOS Integration | Completed |
| v1.9.0  | Product Maturity         | Completed |
| v2.0.0  | FileKit Next Generation  | Completed |
| v2.0.1  | Visible commands         | Completed |

### Delivered ahead of schedule

| Item                                         | Planned for | Shipped in |
| -------------------------------------------- | ----------- | ---------- |
| Open With application picker                 | v1.8.0      | v1.4.1     |
| Default apps (terminal, editors, git client) | —           | v1.4.1     |
| Improved icons and visual consistency        | v1.9.0      | v1.4.2     |
| Workflow duplication                         | v1.7.0      | v1.4.0     |
| Import/export of workflow definitions        | v1.7.0      | v1.4.0     |
| Diagnostics report (copy)                    | v1.9.0      | v1.0.0     |

## Completed releases

- **v1.0.0 File Creation** — New File, Quick New File, New File from Clipboard (and As…), New Folder, built-in templates, favorite and recent types, Finder context detection, preferences, filesystem safety, operation history and undo, Diagnostics.
- **v1.1.0 File Actions** — copy path, filename, parent and relative path, copy contents, cut and paste, copy and move to destinations, duplicate, open in terminal and editor, favorite and recent destinations, the unified File Actions command, conflict resolution and undo.
- **v1.2.0 Advanced File Management** — batch rename (find and replace, numbering, case, extensions) with preview, compress and safe extract, file info, checksums, operation history, batch undo.
- **v1.3.0 File Conversion** — image, document, Markdown/HTML, JSON/YAML/CSV, audio and video conversion; resize, optimize and metadata removal; batch conversion; optional tool detection; progress and cancellation.
- **v1.4.0 Power User Toolkit** — custom file templates, template variables, project scaffolding, reusable workflows, import and export of settings.

## v1.5.0 — Smart File Organization

Help people understand, organize and clean up their files through safe, rule-based operations.

| Feature                             | Priority |
| ----------------------------------- | -------- |
| Smart Organize with dry-run preview | P0       |
| Exact duplicate detection           | P0       |
| Recursive folder analysis           | P0       |
| Custom organization rules           | P0       |
| Rule management and presets         | P0       |
| Advanced file filtering             | P0       |
| Find large files                    | P1       |
| Find old files                      | P1       |
| Find empty folders                  | P1       |
| Quick Organize                      | P1       |
| Extension distribution              | P1       |
| Folder analysis export              | P2       |

Requirements: streaming scanning, bounded concurrency, progress, cancellation, symlink protection, hard-link awareness, conflict handling and undo. Removal always follows a preview: to the Trash, or to an undoable Review folder.

Out of scope: background monitoring, AI classification, automatic deletion.

## v1.6.0 — Developer Toolkit

| Feature                              | Priority |
| ------------------------------------ | -------- |
| JSON format, minify and validate     | P0       |
| YAML format and validate             | P0       |
| Compare two files with diff preview  | P0       |
| Generate directory tree              | P0       |
| Search content across selected files | P0       |
| Base64 encode/decode                 | P0       |
| File encoding detection              | P1       |
| Convert text encoding                | P1       |
| XML format and validate              | P1       |
| Normalize CRLF/LF line endings       | P1       |
| Remove BOM and trailing whitespace   | P1       |
| Count lines, words and characters    | P1       |
| Project structure inspector          | P1       |
| Inspect environment files            | P1       |
| Generate checksum manifests          | P1       |
| Split and merge text files           | P2       |
| Generate project snapshots           | P2       |
| Detect file types by content         | P2       |

Requirements: respect `.gitignore`, exclude generated folders, stay local, redact environment values by default, limit large files. Out of scope: IDE features, AI code generation, language servers.

## v1.7.0 — Advanced Automation

| Feature                                 | Priority |
| --------------------------------------- | -------- |
| Advanced workflow builder               | P0       |
| Multi-step execution engine             | P0       |
| Conditional actions                     | P0       |
| Workflow variables                      | P0       |
| Dry-run workflow execution              | P0       |
| Workflow validation                     | P0       |
| Execution history                       | P0       |
| Failure recovery and rollback           | P0       |
| Workflow templates                      | P1       |
| User-defined workflow inputs            | P1       |
| Launch workflows via Raycast deep links | P1       |
| Retry and skip policies                 | P1       |
| Workflow execution reports              | P2       |
| Parallel independent actions            | P2       |

Built-in presets: Optimize Screenshots, Clean Downloads, Prepare Documents, Developer Backup, Prepare Images for Web, Export Project Structure, Process Data Files.

Requirements: declarative definitions, schema validation, deterministic execution, per-step logs, cancellation, explicit approval for destructive steps. Out of scope: arbitrary shell scripts, unattended background services.

## v1.8.0 — Native macOS Integration

| Feature                                    | Priority | Feasibility                                |
| ------------------------------------------ | -------- | ------------------------------------------ |
| Add and remove Finder tags                 | P0       | Likely (spike)                             |
| Batch tag management                       | P0       | Likely (spike)                             |
| Search by Finder tags                      | P0       | Known (Spotlight)                          |
| Spotlight metadata search                  | P0       | Known                                      |
| Quick Look integration                     | P0       | Known (Raycast API)                        |
| Enhanced Finder navigation                 | P0       | Known                                      |
| Extended attribute inspection              | P1       | Known                                      |
| File permission viewer                     | P1       | Known                                      |
| Create symbolic links and aliases          | P1       | Known                                      |
| Copy file metadata                         | P1       | Known                                      |
| Finder window destination management       | P1       | Known                                      |
| Mounted drive browser                      | P1       | Known                                      |
| AirDrop integration                        | P2       | Uncertain — ship only if it works reliably |
| Native sharing integration                 | P2       | Uncertain                                  |
| File creation/modification date management | P2       | Likely (spike)                             |
| Finder comments management                 | P2       | Known                                      |

## v1.9.0 — Product Maturity

Command startup, storage and memory optimization, large-filesystem performance, a full safety audit, a complete regression suite, consistent error handling, unified shortcuts, first-run onboarding, command visibility guidance, settings migration audit, dependency audit, enhanced diagnostics with export, accessibility review, complete documentation, store screenshots, localization readiness.

Targets, now measured (see docs/performance.md): command startup ≤ 500 ms (about 0.1 s), core logic coverage ≥ 90% (91.8%), 0 silent overwrites (enforced by a test), 0 mandatory external tools.

## v2.0.0 — FileKit Next Generation

Unified FileKit Home command, central action registry, context-aware action discovery, global favorites and recent actions, unified presets and workflows, centralized settings, backward compatibility, unified history, full backup and restore, public release documentation, Raycast Store submission, public GitHub release, shareable workflow and template collections, extensible action providers, localization.

Standalone commands stay: Home complements them, so every action can still have its own hotkey.

## FileKit 2.x — Advanced Capabilities

Focus: capabilities Finder doesn't offer, local-first, modular, and no paid service needed for core features. Few new commands: small operations live in File Actions and Home.

| Version | Release                                | Priority | Status    |
| ------- | -------------------------------------- | -------- | --------- |
| v2.1.0  | Document & PDF Toolkit                 | Critical | Completed |
| v2.2.0  | Advanced Media Toolkit                 | High     | Completed |
| v2.3.0  | File Discovery & Search                | High     | Completed |
| v2.4.0  | File Security & Privacy                | High     | Completed |
| v2.5.0  | Directory Comparison & Synchronization | High     | Completed |
| v2.6.0  | Intelligent File Management            | High     | Completed |
| v2.7.0  | Automation & External Integrations     | Medium   | Completed |
| v2.8.0  | Advanced Developer Toolkit             | Medium   | Completed |
| v2.9.0  | Performance & Platform Maturity        | Critical | Completed |
| v2.10.0 | Toolkits & Focus                       | High     | Completed |
| v2.11.0 | Document → PDF, quiet background       | Medium   | Completed |

- **v2.1.0:** merge, split, extract, delete, reorder and rotate pages; compress; images ↔ PDF; extract text; OCR of images and scanned PDFs; searchable PDFs; passwords; watermark, page numbers, metadata. Built on PDFKit and Vision, with optional Ghostscript.
- **v2.2.0:** image crop, rotate, borders, thumbnails, contact sheets, palettes, EXIF and GPS; video trim, compress, frames, audio extraction and codec info; audio trim, split and metadata; presets, size estimates and batch queues; rename by photo date, size, camera and music tags. Optional ffmpeg, ExifTool and ImageMagick.
- **v2.3.0:** an advanced query builder over several folders, saved searches, Finder Smart Folders, actions and workflows on results, search inside archives and PDFs, by checksum, similar names and images, broken links and identical folders.
- **v2.4.0:** encrypted disk images, checksum and folder verification, sensitive metadata inspection and removal, secret detection, redaction, permissions, signature inspection and a Secure Share flow. No password zips and no "secure delete" (see the release notes for why).
- **v2.5.0:** compare folders by size, date or checksum; one-way sync with a dry-run preview, ignore patterns and undo; incremental backup, profiles, verify and restore; two-way sync.
- **v2.6.0:** optional intelligence (rule-based by default; Raycast AI, Ollama or an OpenAI-compatible service if you choose): smart rename and classification, plain-English requests turned into reviewed plans, summaries. AI only proposes plans that are validated and previewed.
- **v2.7.0:** parameterized deep links, execution reports, Raycast AI tools, Shortcuts interoperability, scheduled and folder-watching workflows (polling on Raycast's interval, not a live watcher).
- **v2.8.0:** project context export for AI tools, project-wide search and replace, structure and configuration comparison, infrastructure file inspection, log analysis, GitHub links.
- **v2.9.0:** startup ≤ 300 ms, core coverage ≥ 95%, 100K-file stress tests, randomized safety tests, one operation queue, storage recovery, translation groundwork.
- **v2.10.0:** commands grouped into Organize, Finder, Developer and Workflows & Automation toolkits (18 commands visible by default), a drawn icon for every toolkit tool, Quick Look inside Raycast, and end-to-end ffmpeg tests with fixes for merging and AIFF tags.
- **v2.11.0:** documents to PDF with macOS (LibreOffice for exact Office layouts is deferred until people ask), and the background automation runner off until an automation exists.

### Deferred from 2.x

Everything in the 2.x table shipped. These planned pieces were left for later, on purpose:

- **v2.3:** a private search index. Spotlight already indexes most folders, and FileKit scans the rest on demand.
- **v2.4:** Secure Share as a workflow preset. Workflows have no encrypt or sanitize step yet; Secure Share is its own guided view.
- **v2.5:** snapshot manifests. Checksum Manifest and Verify by Contents cover it.
- **v2.6:** AI-ranked suggestions in Home. Home's suggestions stay rule-based.
- **v2.7:** the MCP server, designed in `docs/mcp.md`, needs the 3.0 core split.
- **v2.9:** one shared progress queue for every long task. PDF, media, security and encryption tasks share one; workflows and sync keep their own, since they record runs differently. Translations: the string table exists, English only.

**Raycast Store:** v2.0.1 and later are ready to submit; submission waits for a manual Raycast test pass and your go-ahead.

## FileKit 3.x — Ecosystem (future)

A shared core engine split from the Raycast UI, then a CLI, an MCP server for AI agents, an optional macOS companion for live folder watching, an SDK for action and converter providers, and community collections. Not committed.

## Principles

Local-first · Safety-first (no silent overwrites) · Keyboard-first · Preview-first for destructive or complex operations · Undo where safe · Modular, shared services · Minimal, optional dependencies · Privacy (no telemetry, no content logging) · Fast and cancellable · Native Raycast and macOS conventions · Backward compatible settings · Discoverability over command proliferation.

## Release lifecycle

Assess → plan (scope, acceptance criteria, non-goals) → branch `release/vX.Y.Z` → foundation with tests → features with tests → safety review → QA (automated gate plus manual Raycast/Finder pass) → docs (README, CHANGELOG, this file) → merge, tag → patch releases for regressions.

Release gate: `npm run format:check && npm run lint && npm run typecheck && npm run typecheck:tests && npm test && npm run build`.
