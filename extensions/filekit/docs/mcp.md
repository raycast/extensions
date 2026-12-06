# FileKit and MCP (design note)

Status: **not built**. This note records how FileKit could expose its operations to AI agents (Claude Code, Codex, Cursor and others) through the Model Context Protocol. It is planned for FileKit 3.0, after the processing engine is split from the Raycast code.

## What exists today (v2.7)

Raycast AI can already use FileKit through seven tools (`src/tools/`):

| Tool                                             | Changes files                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| `inspect-directory`                              | No                                                                   |
| `search-files`                                   | No                                                                   |
| `compare-directories`                            | No                                                                   |
| `preview-organization`                           | No                                                                   |
| `preview-batch-rename`                           | No                                                                   |
| `validate-workflow` (lists and checks workflows) | No                                                                   |
| `run-workflow`                                   | Yes, after Raycast's confirmation; undoable; Trash workflows refused |

## Why MCP waits for 3.0

An MCP server runs outside Raycast, so it can't use `@raycast/api` (LocalStorage, preferences, toasts, Trash). FileKit's engines in `src/lib` are mostly free of Raycast already, but storage, preferences and the journal are reached through Raycast. 3.0 moves those behind small interfaces (`KeyValueStore` already exists for storage) so the same engine can run in Raycast, a CLI and an MCP server.

## Proposed tools

`filekit.inspect_directory`, `filekit.search_files`, `filekit.compare_directories`, `filekit.preview_organization`, `filekit.preview_batch_rename`, `filekit.validate_workflow`, and `filekit.run_approved_workflow`.

## Rules the server must keep

- Read-only tools by default; one tool changes files, and only by running a workflow the user saved and approved for agents.
- Same validation as Ask FileKit: no deletion, no commands, only the home folder and connected drives.
- Every change goes into the same operation journal, so FileKit's Undo and History cover agent runs too.
- Agent runs are labeled in History ("Run by agent: …").
